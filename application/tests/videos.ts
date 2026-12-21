import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Là où ffmpeg s'installe, sur un Mac puis sur Linux. */
const DOSSIERS = ["/opt/homebrew/opt/ffmpeg-full/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];
const trouver = (outil: string) => {
  const chemin = DOSSIERS.map((dossier) => path.join(dossier, outil)).find((fichier) => existsSync(fichier));
  if (!chemin) throw new Error(`${outil} est introuvable dans ${DOSSIERS.join(", ")}.`);
  return chemin;
};
const FFMPEG = trouver("ffmpeg");
const FFPROBE = trouver("ffprobe");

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
    execFileSync(FFMPEG, [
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
    const sortie = execFileSync(FFPROBE, ["-v", "error", "-show_format", "-show_streams", "-of", "json", fichier]);
    const { streams, format } = JSON.parse(`${sortie}`);
    const [image, son] = ["video", "audio"].map((genre) => streams.find((flux: any) => flux.codec_type === genre));
    return { image, son, duree: Number(format.duration) };
  });

/** Un ffmpeg qui attend, tant que la barrière est baissée, avant de convertir pour de vrai. */
export function barriere() {
  const dossier = mkdtempSync(path.join(tmpdir(), "barriere-"));
  const baissee = path.join(dossier, "baissee");
  writeFileSync(
    path.join(dossier, "ffmpeg"),
    `#!/bin/sh\nwhile [ -e "${baissee}" ]; do sleep 0.05; done\nexec "${FFMPEG}" "$@"\n`,
  );
  chmodSync(path.join(dossier, "ffmpeg"), 0o755);
  return {
    PATH: `${dossier}:${process.env.PATH}`,
    baisser: () => writeFileSync(baissee, ""),
    lever: () => rmSync(baissee, { force: true }),
    nettoyer: () => rmSync(dossier, { recursive: true, force: true }),
  };
}

type Couleur = [number, number, number];
const BANDE = 64;

/** Les courbes HDR, d'après la recommandation BT.2100 : des nits affichés au signal, entre 0 et 1. */
const SIGNAUX: Record<string, (nits: Couleur) => number[]> = {
  "arib-std-b67": (nits) => {
    const luminance = (0.2627 * nits[0] + 0.678 * nits[1] + 0.0593 * nits[2]) / 1000;
    return nits.map((n) => {
      const scene = luminance && (n / 1000) * luminance ** (1 / 1.2 - 1);
      return scene <= 1 / 12 ? Math.sqrt(3 * scene) : 0.17883277 * Math.log(12 * scene - 0.28466892) + 0.55991073;
    });
  },
  smpte2084: (nits) =>
    nits.map((n) => {
      const p = (n / 10_000) ** 0.1593017578125;
      return ((0.8359375 + 18.8515625 * p) / (1 + 18.6875 * p)) ** 78.84375;
    }),
};

/**
 * Une vidéo HDR faite de bandes unies, dont le signal est calculé ici, sans les filtres de l'application.
 * Chaque bande : sa couleur sur un écran ordinaire dont le blanc est à 203 nits, puis combien de fois elle est plus lumineuse.
 */
export const videoHdr = (transfert: string, bandes: [Couleur, number][]) =>
  temporaire<Buffer>((dossier) => {
    const pixels = bandes.map(([couleur, eclat]) => {
      const [r, v, b] = couleur.map((c) => 203 * eclat * (c / 255) ** 2.4);
      const [rouge, vert, bleu] = SIGNAUX[transfert]([
        0.6274 * r + 0.3293 * v + 0.0433 * b,
        0.0691 * r + 0.9195 * v + 0.0114 * b,
        0.0164 * r + 0.088 * v + 0.8956 * b,
      ]);
      const y = 0.2627 * rouge + 0.678 * vert + 0.0593 * bleu;
      return [64 + 876 * y, 512 + (896 * (bleu - y)) / 1.8814, 512 + (896 * (rouge - y)) / 1.4746].map(Math.round);
    });
    /** Un plan de l'image : la luminance, ou une chrominance, deux fois plus petite. */
    const plan = (composante: number, pas: number) => {
      const ligne = pixels.flatMap((pixel) => Array<number>(BANDE / pas).fill(pixel[composante]));
      return Buffer.from(Uint16Array.from(Array(BANDE / pas).fill(ligne).flat()).buffer);
    };
    const image = Buffer.concat([plan(0, 1), plan(1, 2), plan(2, 2)]);
    const fichier = path.join(dossier, "hdr.mov");
    const hdr = `colorprim=bt2020:transfer=${transfert}:colormatrix=bt2020nc:range=limited:log-level=error`;
    execFileSync(
      FFMPEG,
      [
        ...["-v", "error", "-f", "rawvideo", "-pix_fmt", "yuv420p10le", "-s", `${BANDE * bandes.length}x${BANDE}`, "-i", "-"],
        // Étiquetée avant l'encodage : sinon ffmpeg 8 la croit en couleurs ordinaires et la convertit.
        ...["-vf", `setparams=color_primaries=bt2020:color_trc=${transfert}:colorspace=bt2020nc:range=tv`],
        ...["-color_primaries", "bt2020", "-color_trc", transfert, "-colorspace", "bt2020nc", "-color_range", "tv"],
        ...["-c:v", "libx265", "-preset", "ultrafast", "-crf", "8", "-x265-params", hdr, "-tag:v", "hvc1", fichier],
      ],
      { input: Buffer.concat(Array(5).fill(image)) },
    );
    return readFileSync(fichier);
  });

/** La couleur au milieu de chaque bande d'une vidéo ordinaire, telle qu'un écran la montre. */
export const lireBandes = (contenu: Buffer, nombre: number) =>
  temporaire((dossier) => {
    const fichier = path.join(dossier, "convertie");
    writeFileSync(fichier, contenu);
    const lecture = ["-v", "error", "-i", fichier, "-frames:v", "1", "-pix_fmt", "yuv420p", "-f", "rawvideo", "-"];
    const image = execFileSync(FFMPEG, lecture);
    const luminances = nombre * BANDE * BANDE;
    return Array.from({ length: nombre }, (_, i) => {
      const milieu = (pas: number) => ((BANDE / 2) * nombre * BANDE) / pas ** 2 + (i * BANDE + BANDE / 2) / pas;
      const y = (image[milieu(1)] - 16) / 219;
      const u = (image[luminances + milieu(2)] - 128) / 224;
      const v = (image[luminances * 1.25 + milieu(2)] - 128) / 224;
      const canaux = [y + 1.5748 * v, y - 0.1873 * u - 0.4681 * v, y + 1.8556 * u];
      return canaux.map((canal) => Math.round(255 * Math.min(1, Math.max(0, canal))));
    });
  });
