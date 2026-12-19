import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { base } from "./base";
import { config } from "./config";

const dossier = () => path.join(config().dossierDonnees, "voix");

/** Enregistre un son sous un nom neuf : une voix déjà validée n'est jamais remplacée sur place. */
export function ecrireVoix(audio: Buffer): string {
  const nom = `${randomUUID()}.mp3`;
  mkdirSync(dossier(), { recursive: true, mode: 0o700 });
  writeFileSync(path.join(dossier(), nom), audio, { mode: 0o600 });
  return nom;
}

/** Supprime les sons que plus aucune lettre ni copie validée ne cite. */
export function effacerVoixInutiles() {
  const cites = base().prepare("SELECT fichier FROM voix UNION SELECT fichier_voix FROM copies_validees").pluck().all();
  mkdirSync(dossier(), { recursive: true, mode: 0o700 });
  for (const nom of readdirSync(dossier())) {
    if (!cites.includes(nom)) rmSync(path.join(dossier(), nom), { force: true });
  }
}

/**
 * Sert un son, entier ou par morceaux : Safari refuse de lire un son qui ne se demande pas par morceaux.
 * Une page qui demande un `fichier` remplacé depuis ne reçoit rien : son texte ne suivrait plus la voix.
 */
export function servirVoix(requete: Request, fichier: string): Response {
  const voulu = new URL(requete.url).searchParams.get("fichier");
  if (voulu && voulu !== fichier) return new Response(null, { status: 404 });

  const son = readFileSync(path.join(dossier(), fichier));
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
