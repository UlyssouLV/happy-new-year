import type { PausePlacee, VideoPlacee } from "./lettres";
import type { Mot } from "./mots";

/** Les durées permises pour une pause, en secondes. */
export const DUREE_MINIMALE = 0.5;
export const DUREE_MAXIMALE = 300;
export const PAS_DUREE = 0.5;

/** « 0,5 s » */
export const ecrireDuree = (duree: number) => `${duree.toLocaleString("fr-FR")} s`;

/**
 * Un arrêt de la voix, à l'instant `voix` du son, une fois `rang` mots dits : le temps d'un silence ou d'une vidéo.
 * `duree` est en secondes. Celle d'une vidéo sert à prévoir : seule la lecture dit quand elle finit.
 */
export type Arret = { voix: number; rang: number; duree: number; video?: string };

/** La suite voix, pause ou vidéo, voix… : l'heure de chaque mot dans le son, et chaque arrêt dans l'ordre. */
export type Chronologie = { mots: Mot[]; arrets: Arret[] };

/** Place les arrêts entre les mots. Sur un même mot, la pause vient après la vidéo. */
export function etablirChronologie(mots: Mot[], pauses: PausePlacee[], videos: VideoPlacee[]): Chronologie {
  const arrets = mots.flatMap(({ position, fin }, index): Arret[] => {
    const ici = { voix: fin, rang: index + 1 };
    const surCeMot = (ancre: { position: number }) => ancre.position === position;
    return [
      ...videos.filter(surCeMot).map(({ fichier, duree }) => ({ ...ici, duree, video: fichier })),
      ...pauses.filter(surCeMot).map(({ duree }) => ({ ...ici, duree })),
    ];
  });
  return { mots, arrets };
}
