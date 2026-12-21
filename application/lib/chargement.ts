import type { Chronologie } from "./chronologie";

/** Le débit d'un téléphone varie : on compte qu'il peut tomber à 80 % de ce qui est mesuré. */
const MARGE = 1.25;

/**
 * Combien d'octets de vidéo doivent encore arriver avant d'ouvrir la lettre, pour que le reste arrive pendant la lecture,
 * chaque vidéo entière avant l'instant où elle se joue. Les vidéos se chargent dans leur ordre. `resteDe` dit ce qui
 * manque à chacune, `debit` est en octets par seconde.
 */
export function resteAvantOuverture(
  { arrets }: Chronologie,
  resteDe: (video: string) => number,
  debit: number,
  marge = MARGE,
): number {
  let arretee = 0; // le temps des silences et des vidéos d'avant
  let aCharger = 0;
  let manque = 0;
  for (const { voix, duree, video } of arrets) {
    if (video) {
      aCharger += resteDe(video);
      manque = Math.max(manque, aCharger - ((voix + arretee) * debit) / marge);
    }
    arretee += duree;
  }
  return manque;
}
