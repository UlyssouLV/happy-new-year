import decodeurHeic from "heic-decode";
import sharp, { type Sharp } from "sharp";
import { Refus } from "./api";

/** Assez pour un téléphone récent ou un ordinateur, sans ralentir une connexion lente. */
const COTE_MAXIMAL = 1600;
/** Au-delà, la décoder prendrait trop de mémoire au serveur. Une photo d'iPhone va jusqu'à 48 millions de points. */
const POINTS_MAXIMUM = 60_000_000;

type Format = "heic" | "autre";

/** Le vrai format, lu dans le fichier : ni son nom ni le type annoncé ne comptent. */
function reconnaitre(fichier: Buffer): Format | undefined {
  const lettres = (debut: number, fin: number) => fichier.toString("latin1", debut, fin);
  if (lettres(4, 8) === "ftyp" && ["heic", "heix", "hevc", "mif1", "msf1"].includes(lettres(8, 12))) return "heic";
  const connu =
    lettres(0, 3) === "\xff\xd8\xff" || lettres(0, 8) === "\x89PNG\r\n\x1a\n" || /^RIFF....WEBP/s.test(lettres(0, 12));
  return connu ? "autre" : undefined;
}

/** sharp ne lit pas le HEIC des iPhone. Ce décodeur rend des points déjà dans le bon sens. */
async function lireHeic(fichier: Buffer): Promise<Sharp> {
  const photos = await decodeurHeic.all({ buffer: fichier });
  try {
    const [{ width, height, decode }] = photos;
    if (width * height > POINTS_MAXIMUM) throw new Error("Photo trop grande");
    const { data } = await decode();
    return sharp(data, { raw: { width, height, channels: 4 } });
  } finally {
    photos.dispose();
  }
}

/** Redresse, réduit et convertit une photo en WebP. Ses métadonnées, dont le lieu de prise de vue, disparaissent. */
export async function preparerPhoto(fichier: Buffer): Promise<Buffer> {
  const format = reconnaitre(fichier);
  if (!format) throw new Refus(422, "photo", "Ce fichier n’est pas une photo JPEG, PNG, WebP ou HEIC.");
  try {
    const photo =
      format === "heic" ? await lireHeic(fichier) : sharp(fichier, { limitInputPixels: POINTS_MAXIMUM }).autoOrient();
    return await photo
      .resize({ width: COTE_MAXIMAL, height: COTE_MAXIMAL, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new Refus(422, "photo", "Cette photo est illisible ou trop grande. Essaie de l’exporter en JPEG.");
  }
}
