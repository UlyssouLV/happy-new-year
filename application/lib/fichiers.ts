import { randomUUID } from "node:crypto";
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import path from "node:path";
import { ReadableStream } from "node:stream/web";
import { base } from "./base";
import { config } from "./config";

/** Les sortes de fichiers d'une lettre : leur dossier et leur extension. */
const EXTENSIONS = { voix: "mp3", images: "webp", videos: "mp4" };
type Genre = keyof typeof EXTENSIONS;

/** Les vidéos en envoi ou en conversion, sous leur nom définitif. Les sauvegardes laissent ce dossier de côté. */
const ORIGINAUX = "videos-en-cours";

// Le dossier des données n'est connu qu'au démarrage : la construction n'a pas à le chercher dans le projet.
const chemin = (genre: Genre | typeof ORIGINAUX, nom = "") =>
  path.join(/*turbopackIgnore: true*/ config().dossierDonnees, genre, nom);

/** Un nom neuf : ce qui est déjà validé n'est jamais remplacé sur place. */
export const nommerFichier = (genre: Genre) => `${randomUUID()}.${EXTENSIONS[genre]}`;

export function ecrireFichier(genre: Genre, contenu: Buffer): string {
  const nom = nommerFichier(genre);
  mkdirSync(chemin(genre), { recursive: true, mode: 0o700 });
  writeFileSync(chemin(genre, nom), contenu, { mode: 0o600 });
  return nom;
}

/** Ce qui distingue, à côté de l'original, la vidéo que la conversion est en train d'écrire. */
const CONVERTI = ".converti";

const CITES: Record<Genre | typeof ORIGINAUX, string> = {
  voix: "SELECT fichier FROM voix UNION SELECT fichier_voix FROM copies_validees",
  images: `SELECT fichier FROM images
    UNION SELECT json_extract(value, '$.fichier') FROM copies_validees, json_each(copies_validees.images)`,
  videos: `SELECT fichier FROM videos
    UNION SELECT json_extract(value, '$.fichier') FROM copies_validees, json_each(copies_validees.videos)`,
  [ORIGINAUX]: `SELECT fichier FROM videos WHERE etat IN ('envoi', 'conversion')
    UNION SELECT fichier || '${CONVERTI}' FROM videos WHERE etat = 'conversion'`,
};

/** Supprime les fichiers que plus aucune lettre ni copie validée ne cite. */
export function effacerFichiersInutiles() {
  for (const genre of ["voix", "images", "videos", ORIGINAUX] as const) {
    const cites = base().prepare(CITES[genre]).pluck().all();
    mkdirSync(chemin(genre), { recursive: true, mode: 0o700 });
    for (const nom of readdirSync(chemin(genre))) {
      if (!cites.includes(nom)) rmSync(chemin(genre, nom), { force: true });
    }
  }
}

/** Combien d'octets d'une vidéo sont arrivés. Le fichier seul le dit : rien ne peut le contredire après une panne. */
export const tailleRecue = (fichier: string) =>
  statSync(chemin(ORIGINAUX, fichier), { throwIfNoEntry: false })?.size ?? 0;

/** Ajoute un morceau à la suite de ce qui est arrivé. */
export function ajouterMorceau(fichier: string, morceau: Buffer) {
  mkdirSync(chemin(ORIGINAUX), { recursive: true, mode: 0o700 });
  const sortie = openSync(chemin(ORIGINAUX, fichier), "a", 0o600);
  try {
    for (let ecrit = 0; ecrit < morceau.length; ) ecrit += writeSync(sortie, morceau, ecrit);
  } finally {
    closeSync(sortie);
  }
}

/** Où la conversion lit l'original et écrit son résultat. */
export const cheminsConversion = (fichier: string) => ({
  original: chemin(ORIGINAUX, fichier),
  converti: chemin(ORIGINAUX, fichier + CONVERTI),
});

/** Donne sa place définitive à une vidéo entièrement convertie. */
export function rangerVideo(fichier: string) {
  mkdirSync(chemin("videos"), { recursive: true, mode: 0o700 });
  renameSync(cheminsConversion(fichier).converti, chemin("videos", fichier));
}

/** Le nom d'une image ou d'une vidéo change avec elle : le navigateur la garde. */
const A_GARDER = "private, max-age=31536000, immutable";

/** Sert une image dont l'appelant a vérifié qu'elle est bien citée. */
export function servirImage(fichier: string): Response {
  return new Response(readFileSync(chemin("images", fichier)), {
    headers: { "content-type": "image/webp", "cache-control": A_GARDER },
  });
}

/** Sert une vidéo dont l'appelant a vérifié qu'elle est bien citée. */
export function servirVideo(requete: Request, fichier: string): Response {
  if (!existsSync(chemin("videos", fichier))) return new Response(null, { status: 404 }); // pas encore convertie
  return servirPlages(requete, chemin("videos", fichier), { "content-type": "video/mp4", "cache-control": A_GARDER });
}

/** Sert un son. Une page qui demande un `fichier` remplacé depuis ne reçoit rien : son texte ne suivrait plus la voix. */
export function servirVoix(requete: Request, fichier: string): Response {
  const voulu = new URL(requete.url).searchParams.get("fichier");
  if (voulu && voulu !== fichier) return new Response(null, { status: 404 });
  return servirPlages(requete, chemin("voix", fichier), {
    "content-type": "audio/mpeg",
    "cache-control": "private, no-store",
  });
}

/** Lit au rythme du navigateur, sans garder le fichier en mémoire. Rien n'est ouvert tant que rien n'est demandé. */
async function* lireFlux(fichier: string, start: number, end: number) {
  yield* createReadStream(fichier, { start, end });
}

/** Sert un fichier, entier ou par plages : Safari refuse de lire un son ou une vidéo qui ne se demande pas par plages. */
function servirPlages(requete: Request, fichier: string, entetesPropres: Record<string, string>): Response {
  const { size } = statSync(fichier);
  const entetes = { ...entetesPropres, "accept-ranges": "bytes" };
  const servir = (debut: number, fin: number, status: number, plage = {}) =>
    new Response(ReadableStream.from(lireFlux(fichier, debut, fin)) as BodyInit, {
      status,
      headers: { ...entetes, ...plage }, // Next retire « content-length » : la plage dit la taille
    });

  const demande = /^bytes=(\d*)-(\d*)$/.exec(requete.headers.get("range") ?? "");
  if (!demande || (!demande[1] && !demande[2])) return servir(0, size - 1, 200);

  const debut = demande[1] ? Number(demande[1]) : Math.max(0, size - Number(demande[2]));
  const fin = demande[1] && demande[2] ? Math.min(Number(demande[2]), size - 1) : size - 1;
  if (debut > fin) {
    return new Response(null, { status: 416, headers: { ...entetes, "content-range": `bytes */${size}` } });
  }
  return servir(debut, fin, 206, { "content-range": `bytes ${debut}-${fin}/${size}` });
}
