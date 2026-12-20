import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { base } from "./base";
import { config } from "./config";

/** Les deux sortes de fichiers d'une lettre : leur dossier et leur extension. */
const EXTENSIONS = { voix: "mp3", images: "webp" };
type Genre = keyof typeof EXTENSIONS;

// Le dossier des données n'est connu qu'au démarrage : la construction n'a pas à le chercher dans le projet.
const chemin = (genre: Genre, nom = "") => path.join(/*turbopackIgnore: true*/ config().dossierDonnees, genre, nom);

/** Enregistre un fichier sous un nom neuf : ce qui est déjà validé n'est jamais remplacé sur place. */
export function ecrireFichier(genre: Genre, contenu: Buffer): string {
  const nom = `${randomUUID()}.${EXTENSIONS[genre]}`;
  mkdirSync(chemin(genre), { recursive: true, mode: 0o700 });
  writeFileSync(chemin(genre, nom), contenu, { mode: 0o600 });
  return nom;
}

const CITES: Record<Genre, string> = {
  voix: "SELECT fichier FROM voix UNION SELECT fichier_voix FROM copies_validees",
  images: `SELECT fichier FROM images
    UNION SELECT json_extract(value, '$.fichier') FROM copies_validees, json_each(copies_validees.images)`,
};

/** Supprime les sons et les images que plus aucune lettre ni copie validée ne cite. */
export function effacerFichiersInutiles() {
  for (const genre of ["voix", "images"] as const) {
    const cites = base().prepare(CITES[genre]).pluck().all();
    mkdirSync(chemin(genre), { recursive: true, mode: 0o700 });
    for (const nom of readdirSync(chemin(genre))) {
      if (!cites.includes(nom)) rmSync(chemin(genre, nom), { force: true });
    }
  }
}

/** Sert une image dont l'appelant a vérifié qu'elle est bien citée. Son nom change avec elle : le navigateur la garde. */
export function servirImage(fichier: string): Response {
  return new Response(readFileSync(chemin("images", fichier)), {
    headers: { "content-type": "image/webp", "cache-control": "private, max-age=31536000, immutable" },
  });
}

/**
 * Sert un son, entier ou par morceaux : Safari refuse de lire un son qui ne se demande pas par morceaux.
 * Une page qui demande un `fichier` remplacé depuis ne reçoit rien : son texte ne suivrait plus la voix.
 */
export function servirVoix(requete: Request, fichier: string): Response {
  const voulu = new URL(requete.url).searchParams.get("fichier");
  if (voulu && voulu !== fichier) return new Response(null, { status: 404 });

  const son = readFileSync(chemin("voix", fichier));
  const entetes = { "content-type": "audio/mpeg", "accept-ranges": "bytes", "cache-control": "private, no-store" };

  const demande = /^bytes=(\d*)-(\d*)$/.exec(requete.headers.get("range") ?? "");
  if (!demande || (!demande[1] && !demande[2])) return new Response(son, { headers: entetes });

  const debut = demande[1] ? Number(demande[1]) : Math.max(0, son.length - Number(demande[2]));
  const fin = demande[1] && demande[2] ? Math.min(Number(demande[2]), son.length - 1) : son.length - 1;
  if (debut > fin) {
    return new Response(null, { status: 416, headers: { ...entetes, "content-range": `bytes */${son.length}` } });
  }
  return new Response(son.subarray(debut, fin + 1), {
    status: 206,
    headers: { ...entetes, "content-range": `bytes ${debut}-${fin}/${son.length}` },
  });
}
