import type { Ordre } from "./ecrivain-disque";

/** Entre deux essais, et le temps sans rien recevoir après lequel une connexion est tenue pour morte. */
const REPRISE = 1_000;
const SILENCE_RESEAU = 15_000;

type Options = {
  abandon: AbortSignal;
  /** Combien de temps insister sans que rien n'arrive, en millisecondes. */
  patience: number;
  /** Attend le retour du réseau aussi longtemps qu'il le faut : seuls les refus du serveur usent la patience. */
  attendreReseau?: boolean;
  /** Le serveur sait reprendre au milieu du fichier : c'est vrai du son et des vidéos. */
  parPlages: boolean;
  cache?: RequestCache;
  /** Reçoit chaque morceau à son arrivée. À `debut` 0, tout recommence. */
  accueillir: (morceau: Uint8Array<ArrayBuffer>, debut: number, total?: number) => void | Promise<void>;
};

/** Le serveur a répondu que ce fichier n'existe pas, ou plus : insister ne sert à rien. */
class Absent extends Error {}
/** Le serveur a répondu, mais n'a pas pu donner le fichier. */
class Panne extends Error {}

/** Lit un fichier morceau par morceau et reprend après une coupure. Rend son type. */
export async function telecharger(adresse: string, options: Options): Promise<string> {
  const { abandon, patience, attendreReseau, parPlages, cache, accueillir } = options;
  let recu = 0;
  let dernierSigne = performance.now();
  for (;;) {
    const essai = new AbortController();
    const couper = () => essai.abort();
    abandon.addEventListener("abort", couper);
    let garde = setTimeout(couper, SILENCE_RESEAU);
    try {
      abandon.throwIfAborted();
      const headers: HeadersInit = parPlages ? { range: `bytes=${recu}-` } : {};
      const reponse = await fetch(adresse, { signal: essai.signal, headers, cache });
      if (reponse.status >= 400 && reponse.status < 500) throw new Absent(`${adresse} : ${reponse.status}`);
      if (!reponse.ok) throw new Panne(`${adresse} : ${reponse.status}`);
      if (reponse.status !== 206) recu = 0;
      const total = Number(reponse.headers.get("content-range")?.split("/")[1]) || undefined;
      const lecture = reponse.body!.getReader();
      for (let { done, value } = await lecture.read(); !done; { done, value } = await lecture.read()) {
        clearTimeout(garde);
        await accueillir(value!, recu, total);
        recu += value!.length;
        dernierSigne = performance.now();
        garde = setTimeout(couper, SILENCE_RESEAU);
      }
      if (total !== undefined && recu < total) throw new Error(`${adresse} : coupé à ${recu} sur ${total}`);
      return reponse.headers.get("content-type") ?? "";
    } catch (erreur) {
      if (attendreReseau && !(erreur instanceof Panne)) dernierSigne = performance.now();
      if (abandon.aborted || erreur instanceof Absent || performance.now() - dernierSigne > patience) throw erreur;
    } finally {
      clearTimeout(garde);
      abandon.removeEventListener("abort", couper);
    }
    await new Promise((resolve) => setTimeout(resolve, REPRISE));
  }
}

/** Télécharge un petit fichier en mémoire et rend son adresse locale : le réseau ne sert plus ensuite. */
export async function garderEnMemoire(
  adresse: string,
  options: Omit<Options, "accueillir"> & { avancer?: (part: number) => void },
): Promise<string> {
  let morceaux: Uint8Array<ArrayBuffer>[] = [];
  const type = await telecharger(adresse, {
    ...options,
    accueillir: (morceau, debut, total) => {
      if (debut === 0) morceaux = [];
      morceaux.push(morceau);
      if (total) options.avancer?.((debut + morceau.length) / total);
    },
  });
  return URL.createObjectURL(new Blob(morceaux, { type }));
}

/** Le dossier que le navigateur réserve au site sur le disque du téléphone. Absent en navigation privée, parfois. */
const ouvrirDisque = async () => navigator.storage?.getDirectory?.().catch(() => undefined);

/** Le fichier de ce nom, créé vide s'il n'existe pas. Rien si le disque se refuse. */
const lireDisque = async (nom: string) => {
  const disque = await ouvrirDisque();
  const fichier = await disque?.getFileHandle(nom, { create: true }).catch(() => undefined);
  return fichier?.getFile().catch(() => undefined);
};

/** Retire du disque les vidéos qui ne sont plus dans la lettre. */
export async function nettoyerDisque(aGarder: string[]) {
  const disque = await ouvrirDisque();
  if (!disque) return;
  for await (const nom of disque.keys()) {
    if (!aGarder.includes(nom)) await disque.removeEntry(nom).catch(() => {}); // une autre page l'écrit
  }
}

/**
 * Range une vidéo sur le disque, jamais en mémoire : Safari sur iPhone fermerait la page. Rend l'adresse où la lire. Si le
 * disque se refuse, la vidéo est lue quand même jusqu'au bout : le débit se mesure et le navigateur en garde ce qu'il
 * veut. Elle se jouera alors depuis le serveur.
 */
export async function garderSurDisque(
  adresse: string,
  { fichier, taille }: { fichier: string; taille: number },
  { avancer, ...options }: Pick<Options, "abandon" | "patience" | "attendreReseau"> & { avancer: (recu: number, reseau: number) => void },
): Promise<string> {
  const deja = await lireDisque(fichier);
  if (deja && taille && deja.size === taille) {
    avancer(taille, 0);
    return URL.createObjectURL(deja);
  }
  const ecrivain = deja && new Worker(new URL("./ecrivain-disque.ts", import.meta.url), { type: "module" });
  const demander = (ordre: Ordre) =>
    new Promise<void>((resolve, reject) => {
      ecrivain!.onmessage = ({ data }) => (data ? reject(new Error(data)) : resolve());
      ecrivain!.onerror = () => reject(new Error("Le disque ne répond pas."));
      ecrivain!.postMessage(ordre);
    });
  const reussir = (ordre: Ordre) =>
    demander(ordre).then(
      () => true,
      () => false,
    );
  try {
    let surDisque = ecrivain !== undefined && (await reussir({ faire: "ouvrir", fichier }));
    await telecharger(adresse, {
      ...options,
      parPlages: true,
      cache: surDisque ? "no-store" : "default",
      accueillir: async (morceau, debut) => {
        surDisque &&= await reussir({ faire: "ecrire", morceau, debut });
        avancer(debut + morceau.length, morceau.length);
      },
    });
    surDisque &&= await reussir({ faire: "fermer" });
    const entiere = surDisque && (await lireDisque(fichier));
    return entiere ? URL.createObjectURL(entiere) : adresse;
  } finally {
    ecrivain?.terminate(); // rend le fichier, même à moitié écrit : sa taille dira qu'il n'est pas entier
  }
}
