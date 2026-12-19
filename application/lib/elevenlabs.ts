// Sans import local : scripts/verifier-voix.ts s'en sert hors de l'application.
import type { Prononce } from "./mots";

export const MODELE_PAR_DEFAUT = "eleven_multilingual_v2";
const ATTENTE_MAX_MS = 280_000;
const REESSAYER = "ElevenLabs est indisponible ou trop sollicité. Réessaie dans quelques minutes.";

export type Reglages = { cle: string; voix: string; modele: string };

/** Une génération ratée, avec sa cause en clair. */
export class EchecVoix extends Error {}

/** Fait lire tout le texte en un appel. Rend l'audio (MP3) et l'heure de chaque caractère. */
export async function prononcer(texte: string, { cle, voix, modele }: Reglages) {
  if (!cle) throw new EchecVoix("Il manque ELEVENLABS_CLE dans la configuration du serveur.");
  if (!voix) throw new EchecVoix("Il manque ELEVENLABS_VOIX dans la configuration du serveur.");

  // Les tests remplacent ElevenLabs par cette adresse ; ELEVENLABS_URL reste absent en production.
  const serveur = process.env.ELEVENLABS_URL || "https://api.elevenlabs.io";
  const adresse = `${serveur}/v1/text-to-speech/${encodeURIComponent(voix)}/with-timestamps?output_format=mp3_44100_128`;
  let statut: number;
  let recu: string;
  try {
    const reponse = await fetch(adresse, {
      method: "POST",
      headers: { "xi-api-key": cle, "content-type": "application/json" },
      body: JSON.stringify({
        text: texte,
        model_id: modele,
        // Ce modèle reconnaît la langue seul et n'accepte pas qu'on la lui impose.
        ...(modele !== "eleven_multilingual_v2" && { language_code: "fr" }),
      }),
      signal: AbortSignal.timeout(ATTENTE_MAX_MS),
    });
    statut = reponse.status;
    recu = await reponse.text();
  } catch {
    throw new EchecVoix("ElevenLabs ne répond pas. Réessaie dans quelques minutes.");
  }

  const corps = lireJson(recu);
  if (statut !== 200) throw new EchecVoix(cause(statut, corps));

  const { audio_base64, alignment } = corps;
  const { characters, character_start_times_seconds: debuts, character_end_times_seconds: fins } = alignment ?? {};
  const complete =
    audio_base64 && characters?.length && debuts?.length === characters.length && fins?.length === characters.length;
  if (!complete) throw new EchecVoix("La réponse d’ElevenLabs est incomplète : il manque le son ou l’heure des mots.");
  return {
    audio: Buffer.from(audio_base64, "base64"),
    prononces: characters.map((caractere: string, i: number) => ({
      caractere,
      debut: debuts[i],
      fin: fins[i],
    })) as Prononce[],
  };
}

// La forme de la réponse est vérifiée par l'appelant.
function lireJson(texte: string): any {
  try {
    return JSON.parse(texte) ?? {};
  } catch {
    return {};
  }
}

function cause(statut: number, corps: { detail?: unknown }): string {
  const detail = (Array.isArray(corps.detail) ? { message: corps.detail[0]?.msg } : corps.detail) as
    | { code?: string; status?: string; message?: string }
    | undefined;
  switch (detail?.code || detail?.status) {
    case "invalid_api_key":
      return "ElevenLabs refuse la clé. Vérifie ELEVENLABS_CLE dans la configuration du serveur.";
    case "insufficient_credits":
    case "quota_exceeded":
      return "Il ne reste pas assez de crédits sur le compte ElevenLabs pour lire cette lettre.";
    case "voice_not_found":
      return "ElevenLabs ne trouve pas la voix. Vérifie ELEVENLABS_VOIX dans la configuration du serveur.";
    case "text_too_long":
      return "La lettre est trop longue pour le modèle de voix choisi.";
    case "unsupported_model":
    case "model_access_denied":
      return "Ce modèle de voix n’est pas utilisable. Vérifie ELEVENLABS_MODELE dans la configuration du serveur.";
  }
  if (statut === 429 || statut >= 500) return REESSAYER;
  return `ElevenLabs a refusé la demande (${statut})${detail?.message ? ` : ${detail.message}` : "."}`;
}
