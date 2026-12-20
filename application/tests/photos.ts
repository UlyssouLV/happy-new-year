import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

/** Une photo d'iPhone inventée : 320 × 240, rouge en haut, bleue en bas, avec un lieu de prise de vue. */
export const HEIC = readFileSync(path.join(import.meta.dirname, "fixtures/photo.heic"));

/** Ce que les métadonnées des photos inventées contiennent, et que personne ne doit recevoir. */
export const SECRET = "LIEU-SECRET";

/** Une photo inventée, rouge en haut et bleue en bas sauf `couleur` unie. `orientation` est celle de l'appareil. */
export async function photo(
  format: "jpeg" | "png" | "webp" | "gif",
  { largeur = 320, hauteur = 240, couleur = "", orientation = 1 } = {},
) {
  const fond = (background: string, height: number) => ({
    create: { width: largeur, height, channels: 3 as const, background },
  });
  return sharp(fond(couleur || "#0000ff", hauteur))
    .composite([{ input: fond(couleur || "#ff0000", hauteur / 2), top: 0, left: 0 }])
    .withExif({ IFD0: { ImageDescription: SECRET }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "43/1 24/1 0/1" } })
    .withMetadata({ orientation })
    .toFormat(format)
    .toBuffer();
}

/** La couleur dominante (« rouge », « vert » ou « bleu ») en un point, donné en fractions de la largeur et de la hauteur. */
export async function couleurEn(image: Buffer, x: number, y: number) {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const debut = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * info.channels;
  const [r, v, b] = data.subarray(debut, debut + 3);
  return r > 200 && b < 60 ? "rouge" : b > 200 && r < 60 ? "bleu" : v > 100 && r < 60 ? "vert" : `${r},${v},${b}`;
}
