import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { base } from "./base";
import { cheminsConversion, effacerFichiersInutiles, rangerVideo } from "./fichiers";

/** Une conversion qui n'aboutira pas. Le message s'affiche tel quel dans l'administration. */
class EchecConversion extends Error {}

/** L'outil a tourné et refusé le fichier. */
class RefusOutil extends Error {}


/** Les seuls formats lus : ni photo, ni liste de lecture qui ferait ouvrir d'autres fichiers. */
const FORMATS = ["-format_whitelist", "mov,matroska,avi,mpegts,mpeg,asf,flv,ogg"];

/** 1080p au plus, debout ou couchée, sans jamais agrandir. ffmpeg a déjà redressé l'image. */
const REDUIRE =
  "scale=w='min(iw,if(gte(iw,ih),1920,1080))':h='min(ih,if(gte(iw,ih),1080,1920))'" +
  ":force_original_aspect_ratio=decrease:force_divisible_by=2";

/**
 * Les iPhone filment en HDR : sans cette conversion, les couleurs seraient délavées. Le blanc de référence (203 nits)
 * devient le blanc ; au-delà, `clip` borne la lumière sans changer la teinte. Sans `agamma=false`, plus rapide mais
 * approché, les couleurs vives du HLG virent.
 */
const HDR = ["arib-std-b67", "smpte2084"];
const VERS_SDR =
  "zscale=t=linear:npl=203:agamma=false,format=gbrpf32le,zscale=p=bt709,tonemap=clip:desat=0,zscale=t=bt709:m=bt709:r=tv";

const partage = globalThis as typeof globalThis & { conversionsEnCours?: boolean };

/** Convertit, une par une, les vidéos qui attendent. Rend la main aussitôt ; sans effet si c'est déjà en cours. */
export function lancerConversions() {
  if (partage.conversionsEnCours) return;
  partage.conversionsEnCours = true;
  void (async () => {
    try {
      for (let fichier = suivante(); fichier; fichier = suivante()) await traiter(fichier);
    } catch (erreur) {
      console.error("Les conversions s'arrêtent jusqu'au prochain envoi ou redémarrage :", erreur);
    } finally {
      partage.conversionsEnCours = false;
    }
  })();
}

const suivante = () =>
  base().prepare("SELECT fichier FROM videos WHERE etat = 'conversion' ORDER BY rowid LIMIT 1").pluck().get() as
    | string
    | undefined;

const attendue = (fichier: string) =>
  base().prepare("SELECT 1 FROM videos WHERE fichier = ?").get(fichier) !== undefined;

async function traiter(fichier: string) {
  let raison: string | null = null;
  let mesures = { taille: 0, duree: 0 };
  // Retirée ou remplacée entre-temps : inutile de faire attendre les suivantes.
  const abandon = new AbortController();
  const veille = setInterval(() => attendue(fichier) || abandon.abort(), 1000);
  try {
    mesures = await convertir(fichier, abandon.signal);
    if (attendue(fichier)) rangerVideo(fichier);
  } catch (erreur) {
    if (!(erreur instanceof EchecConversion) && attendue(fichier)) console.error("Conversion :", erreur);
    raison =
      erreur instanceof EchecConversion ? erreur.message : "La conversion a échoué. Renvoie la vidéo, si possible exportée en MP4.";
  } finally {
    clearInterval(veille);
  }
  base()
    .prepare("UPDATE videos SET etat = ?, raison = ?, taille_convertie = ?, duree = ? WHERE fichier = ?")
    .run(raison === null ? "prete" : "echec", raison, mesures.taille, mesures.duree, fichier);
  effacerFichiersInutiles(); // l'original
}

/** Écrit un MP4 lisible partout, dont la lecture commence avant la fin du téléchargement, et le mesure. */
async function convertir(fichier: string, signal: AbortSignal) {
  const { original, converti } = cheminsConversion(fichier);
  if (!existsSync(original)) throw new EchecConversion("L’original manque sur le serveur. Renvoie la vidéo.");
  const couleurs = await lancer(
    "ffprobe",
    // « V » : sans la pochette d'un fichier son.
    [...FORMATS, "-select_streams", "V:0", "-show_entries", "stream=index,color_transfer", "-of", "json", original],
    signal,
  ).catch((erreur) => {
    if (erreur instanceof RefusOutil) return "{}";
    throw erreur;
  });
  const [image] = (JSON.parse(couleurs).streams ?? []) as { color_transfer?: string }[];
  if (!image) throw new EchecConversion("Ce fichier n’est pas une vidéo lisible. Essaie de l’exporter en MP4.");
  const filtres = HDR.includes(image.color_transfer ?? "") ? `${REDUIRE},${VERS_SDR}` : REDUIRE;
  await lancer(
    "ffmpeg",
    [
      ...["-nostdin", "-y", ...FORMATS, "-i", original],
      ...["-map", "0:V:0", "-map", "0:a:0?"],
      // Ni date, ni lieu de tournage.
      ...["-map_metadata", "-1", "-map_metadata:s", "-1", "-map_chapters", "-1"],
      ...["-vf", `${filtres},format=yuv420p`, "-fpsmax", "60"],
      // Le débit est borné : la vidéo doit se lire en 4G.
      ...["-c:v", "libx264", "-preset", "medium", "-crf", "22", "-maxrate", "6M", "-bufsize", "12M"],
      ...["-c:a", "aac", "-b:a", "160k", "-ac", "2"],
      ...["-movflags", "+faststart", "-f", "mp4", converti],
    ],
    signal,
  );
  const mesures = await lancer("ffprobe", ["-show_entries", "format=size,duration", "-of", "json", converti], signal);
  const { size, duration } = JSON.parse(mesures).format;
  return { taille: Number(size), duree: Number(duration) };
}

/** Lance un des outils de ffmpeg et rend ce qu'il écrit. Il passe après l'application, et s'arrête avec elle. */
function lancer(outil: "ffmpeg" | "ffprobe", options: string[], signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const processus = spawn(outil, ["-v", "error", ...options], {
      stdio: ["ignore", "pipe", "pipe"],
      signal,
      detached: true, // un Ctrl-C l'arrêterait avant l'application, qui croirait à un échec
    });
    const arreter = () => processus.kill("SIGKILL");
    process.on("exit", arreter);
    let sortie = "";
    let erreurs = "";
    processus.stdout.on("data", (morceau) => (sortie += morceau));
    processus.stderr.on("data", (morceau) => (erreurs = (erreurs + morceau).slice(-2000)));
    processus.on("spawn", () => {
      try {
        setPriority(processus.pid!, constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // déjà fini, ou interdit ici : la conversion se fait quand même
      }
    });
    processus.on("error", reject);
    processus.on("close", (code) => {
      process.off("exit", arreter);
      if (code === 0) resolve(sortie);
      else reject(new RefusOutil(`${outil} (${code}) : ${erreurs}`));
    });
  });
}
