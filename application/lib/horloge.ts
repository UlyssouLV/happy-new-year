import { readFileSync } from "node:fs";

/** L'heure qu'il est. Les tests la règlent par un fichier ; HORLOGE_FICHIER reste absent en production. */
export function maintenant(): Date {
  const fichier = process.env.HORLOGE_FICHIER;
  return fichier ? new Date(readFileSync(fichier, "utf8").trim()) : new Date();
}

/** « vendredi 25 décembre 2026 à 11 h », toujours à l'heure de Paris. */
export function dateDeParis(date: Date): string {
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "full" })
    .format(date)
    .replace(" 1 ", " 1er ");
  const [heure, minute] = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    hour: "numeric",
    minute: "2-digit",
  })
    .format(date)
    .split(":");
  return `${jour} à ${Number(heure)} h${minute === "00" ? "" : ` ${minute}`}`;
}

/** « 25 déc. 2026, 11:00 », à l'heure de Paris. */
export const heureCourte = (date: Date) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "medium", timeStyle: "short" }).format(date);

/** « 2026-12-25T11:00 », l'heure de Paris telle que l'attend un champ de saisie. */
export const heureSaisissable = (date: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })
    .format(date)
    .replace(" ", "T");

/** L'instant d'une heure de Paris saisie. Rien si elle est illisible ou n'existe pas (30 février, passage à l'été). */
export function depuisParis(saisie: string): Date | undefined {
  const commeUtc = Date.parse(`${saisie}Z`);
  if (Number.isNaN(commeUtc)) return undefined;
  return [1, 2]
    .map((decalage) => new Date(commeUtc - decalage * 3600 * 1000))
    .find((instant) => heureSaisissable(instant) === saisie);
}
