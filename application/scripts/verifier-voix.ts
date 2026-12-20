// Vérifie, avec la vraie clé et la vraie voix, quels modèles savent lire une lettre. Consomme des crédits.
// Usage : node --env-file=.env scripts/verifier-voix.ts <dossier des sons> [modèle…]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MODELE_PAR_DEFAUT, prononcer } from "../lib/elevenlabs.ts";
import { heuresDesMots } from "../lib/mots.ts";

const TEXTE = "Bonjour toi,\n\nC’était l’été 2026 : « où ça ? » À Sète, évidemment… 🎄👩‍👩‍👧 J'ai gardé 3 photos !\n\nJoyeux Noël 💛";

const [dossier, ...modeles] = process.argv.slice(2);
if (!dossier) throw new Error("Usage : node --env-file=.env scripts/verifier-voix.ts <dossier des sons> [modèle…]");
mkdirSync(dossier, { recursive: true });

for (const modele of modeles.length ? modeles : [process.env.ELEVENLABS_MODELE || MODELE_PAR_DEFAUT]) {
  try {
    const reglages = { cle: process.env.ELEVENLABS_CLE ?? "", voix: process.env.ELEVENLABS_VOIX ?? "", modele };
    const { audio, prononces } = await prononcer(TEXTE, reglages);
    writeFileSync(path.join(dossier, `${modele}.mp3`), audio);
    const identique = prononces.map(({ caractere }) => caractere).join("") === TEXTE;
    const mots = heuresDesMots(TEXTE, prononces);
    console.log(`${modele} : caractères ${identique ? "identiques au texte" : "différents du texte"}`);
    if (mots) console.table(mots);
    else console.log("  Les heures ne correspondent pas au texte.");
  } catch (erreur) {
    console.log(`${modele} : ${(erreur as Error).message}`);
    process.exitCode = 1;
  }
}
