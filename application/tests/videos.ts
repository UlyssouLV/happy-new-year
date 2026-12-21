import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Ce que les métadonnées des vidéos inventées contiennent, et que personne ne doit recevoir. */
export const LIEU = "+43.4028+003.6928/";

const temporaire = <T>(faire: (dossier: string) => T): T => {
  const dossier = mkdtempSync(path.join(tmpdir(), "video-"));
  try {
    return faire(dossier);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
};

/** Une vidéo inventée, d'une seconde par défaut, avec un son et un lieu de tournage. `codec` : les options de ffmpeg pour l'image. */
export const video = (
  extension = "mov",
  { largeur = 320, hauteur = 240, codec = ["-c:v", "mpeg4"], son = ["-c:a", "aac"], images = 15, duree = 1 } = {},
) =>
  temporaire<Buffer>((dossier) => {
    const fichier = path.join(dossier, `video.${extension}`);
    execFileSync("ffmpeg", [
      ...["-v", "error", "-f", "lavfi", "-i", `testsrc2=size=${largeur}x${hauteur}:rate=${images}:duration=${duree}`],
      ...["-f", "lavfi", "-i", `sine=duration=${duree}`, ...codec, ...son],
      ...["-metadata", `location=${LIEU}`, "-metadata", `comment=${LIEU}`, fichier],
    ]);
    return readFileSync(fichier);
  });

/** Assez lourde pour trois morceaux : ses images ne sont pas compressées. */
export const lourde = () => video("mov", { largeur: 640, hauteur: 480, codec: ["-c:v", "rawvideo", "-pix_fmt", "uyvy422"] });

/** Ce que ffprobe dit d'une vidéo reçue. */
export const examiner = (contenu: Buffer) =>
  temporaire((dossier) => {
    const fichier = path.join(dossier, "recue");
    writeFileSync(fichier, contenu);
    const sortie = execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", fichier]);
    const { streams, format } = JSON.parse(`${sortie}`);
    const [image, son] = ["video", "audio"].map((genre) => streams.find((flux: any) => flux.codec_type === genre));
    return { image, son, duree: Number(format.duration) };
  });

/** Un ffmpeg qui attend, tant que la barrière est baissée, avant de convertir pour de vrai. */
export function barriere() {
  const dossier = mkdtempSync(path.join(tmpdir(), "barriere-"));
  const baissee = path.join(dossier, "baissee");
  const vrai = `${execFileSync("which", ["ffmpeg"])}`.trim();
  writeFileSync(
    path.join(dossier, "ffmpeg"),
    `#!/bin/sh\nwhile [ -e "${baissee}" ]; do sleep 0.05; done\nexec "${vrai}" "$@"\n`,
  );
  chmodSync(path.join(dossier, "ffmpeg"), 0o755);
  return {
    PATH: `${dossier}:${process.env.PATH}`,
    baisser: () => writeFileSync(baissee, ""),
    lever: () => rmSync(baissee, { force: true }),
    nettoyer: () => rmSync(dossier, { recursive: true, force: true }),
  };
}
