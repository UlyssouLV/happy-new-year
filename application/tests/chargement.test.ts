import { expect, test } from "vitest";
import { resteAvantOuverture } from "../lib/chargement";
import { etablirChronologie } from "../lib/chronologie";

const Mo = 1_000_000;

const TAILLES: Record<string, number> = { A: 24, B: 30 };
const tout = (fichier: string) => TAILLES[fichier] * Mo;

// Trois mots d'une seconde. À la lecture : le mot « un », 10 s de silence, « deux », la vidéo A (20 s), « trois », la vidéo B.
// A se joue donc à 12 s, et B à 33 s.
const chronologie = etablirChronologie(
  ["un", "deux", "trois"].map((texte, i) => ({ texte, position: i * 5, debut: i, fin: i + 1 })),
  [{ position: 0, duree: 10 }],
  [
    { fichier: "A", position: 5, taille: tout("A"), duree: 20 },
    { fichier: "B", position: 10, taille: tout("B"), duree: 5 },
  ],
);
/** Le reste à charger avant l'ouverture, en Mo, sans marge. */
const reste = (debit: number, recus: Record<string, number> = {}) =>
  resteAvantOuverture(
    chronologie,
    (fichier) => (TAILLES[fichier] - (recus[fichier] ?? 0)) * Mo,
    debit * Mo,
    1,
  ) / Mo;

test("avec un débit rapide, la lettre s'ouvre alors que les vidéos sont encore en route", () => {
  expect(reste(2)).toBe(0); // A : 24 Mo en 12 s ; B : 54 Mo en 27 s, avant 33 s
  expect(reste(10)).toBe(0);
});

test("avec un débit lent, il faut attendre que la vidéo la plus en retard puisse arriver à temps", () => {
  expect(reste(1)).toBe(21); // A manque de 12 Mo, B de 54 − 33
  expect(reste(1, { A: 20 })).toBe(1);
  expect(reste(1, { A: 21 })).toBe(0);
  expect(reste(1, { A: 11, B: 10 })).toBe(1); // cette fois, c'est A qui retarde
});

test("sans débit mesuré, rien n'est promis ; tout arrivé, le débit ne compte plus", () => {
  expect(reste(0)).toBe(54);
  expect(reste(0, { A: 24, B: 30 })).toBe(0);
});

test("une marge couvre un débit qui baisse un peu", () => {
  const manque = resteAvantOuverture(chronologie, tout, 2 * Mo);
  expect(manque).toBeGreaterThan(0);
  expect(resteAvantOuverture(chronologie, tout, 4 * Mo)).toBe(0);
});
