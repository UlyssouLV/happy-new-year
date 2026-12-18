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
