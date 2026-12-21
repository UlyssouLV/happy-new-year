import type { PausePlacee } from "./lettres";
import type { Mot } from "./mots";

/** Les durées permises pour une pause, en secondes. */
export const DUREE_MINIMALE = 0.5;
export const DUREE_MAXIMALE = 300;
export const PAS_DUREE = 0.5;

/** Un silence : l'instant de la voix où elle se tait, et sa place dans la chronologie. Tout est en secondes. */
export type Silence = { voix: number; debut: number; fin: number };

/** La suite voix, pause, voix… : l'heure de chaque mot et de chaque silence depuis le début de la lettre. */
export type Chronologie = { mots: { position: number; debut: number }[]; silences: Silence[] };

/** Place les pauses entre les mots. Le mot qui suit une pause n'arrive qu'après elle, même si la voix les enchaîne. */
export function etablirChronologie(mots: Mot[], pauses: PausePlacee[]): Chronologie {
  const durees = new Map(pauses.map(({ position, duree }) => [position, duree]));
  const silences: Silence[] = [];
  let retard = 0;
  const places = mots.map(({ position, debut, fin }) => {
    const place = { position, debut: debut + retard };
    const duree = durees.get(position);
    if (duree) {
      silences.push({ voix: fin, debut: fin + retard, fin: fin + retard + duree });
      retard += duree;
    }
    return place;
  });
  return { mots: places, silences };
}
