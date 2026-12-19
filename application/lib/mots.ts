/** Un mot du texte, entre deux blancs, et le moment où la voix le dit (en secondes). `position` est son rang dans le texte. */
export type Mot = { texte: string; position: number; debut: number; fin: number };

/** Les mots d'un texte : ce que deux blancs séparent, ponctuation comprise. */
export const motsDuTexte = (texte: string) =>
  [...texte.matchAll(/\S+/g)].map((mot) => ({ texte: mot[0], position: mot.index }));

/** Un caractère prononcé. */
export type Prononce = { caractere: string; debut: number; fin: number };

/** Écart toléré entre le texte écrit et le texte prononcé : de quoi sauter une suite d'emojis. */
const ECART = 60;
const PART_RECONNUE = 0.8;

/** Les caractères visibles, avec leur position. Les blancs n'ont pas d'heure utile. */
function visibles(texte: string) {
  const resultat: { caractere: string; position: number }[] = [];
  let position = 0;
  for (const caractere of texte) {
    if (/\S/.test(caractere)) resultat.push({ caractere, position });
    position += caractere.length;
  }
  return resultat;
}

/**
 * Déduit l'heure de chaque mot de celle des caractères. Un caractère omis ou ajouté par la voix est sauté ;
 * un mot sans aucun son apparaît avec la fin du précédent. Rend `null` si la voix dit un autre texte.
 */
export function heuresDesMots(texte: string, prononces: Prononce[]): Mot[] | null {
  const ecrits = visibles(texte);
  const dits = prononces.flatMap(({ caractere, debut, fin }) =>
    visibles(caractere).map((visible) => ({ caractere: visible.caractere, debut, fin })),
  );

  const heures = new Map<number, { debut: number; fin: number }>();
  let e = 0;
  let d = 0;
  while (e < ecrits.length && d < dits.length) {
    const saut = plusPetitSaut(ecrits, e, dits, d);
    if (!saut) {
      e++;
      d++;
      continue;
    }
    e += saut.ecrits;
    d += saut.dits;
    heures.set(ecrits[e++].position, dits[d++]);
  }
  // Les emojis et la ponctuation peuvent être muets : seuls les lettres et les chiffres comptent.
  const lettres = ecrits.filter(({ caractere }) => /[\p{L}\p{N}]/u.test(caractere));
  const reconnues = lettres.filter(({ position }) => heures.has(position));
  if (heures.size === 0 || reconnues.length < lettres.length * PART_RECONNUE) return null;

  let precedent = 0;
  return motsDuTexte(texte).map(({ texte: mot, position }) => {
    let debut: number | undefined;
    let fin = precedent;
    for (let i = position; i < position + mot.length; i++) {
      const heure = heures.get(i);
      if (!heure) continue;
      debut ??= Math.max(heure.debut, precedent);
      fin = Math.max(fin, heure.fin);
    }
    precedent = fin;
    return { texte: mot, position, debut: debut ?? fin, fin };
  });
}

/** Ce qu'il faut sauter de chaque côté, au plus court, pour retomber sur le même caractère. */
function plusPetitSaut(ecrits: { caractere: string }[], e: number, dits: { caractere: string }[], d: number) {
  for (let total = 0; total <= ECART; total++) {
    for (let sautes = total; sautes >= 0; sautes--) {
      const ecrit = ecrits[e + sautes];
      const dit = dits[d + total - sautes];
      if (ecrit && dit && ecrit.caractere === dit.caractere) return { ecrits: sautes, dits: total - sautes };
    }
  }
}
