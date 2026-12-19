import { motsDuTexte } from "./mots";

/** Au-delà, comparer les deux textes prendrait trop de mémoire : seuls les mots uniques sont alors suivis. */
const COMPARAISONS_MAXIMUM = 20_000_000;

/** Un mot reste le même si seules sa ponctuation ou ses majuscules changent. */
const cleDuMot = (mot: string) => mot.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase() || mot;

/**
 * Suit les mots d'un texte dans sa nouvelle version : rend, pour un mot donné par sa position, le même mot
 * dans le nouveau texte, ou rien s'il a disparu.
 */
export function suivreMots(ancien: string, nouveau: string) {
  const avant = motsDuTexte(ancien);
  const apres = motsDuTexte(nouveau);
  const clesAvant = avant.map(({ texte }) => cleDuMot(texte));
  const clesApres = apres.map(({ texte }) => cleDuMot(texte));
  const rangs = motsCommuns(clesAvant, clesApres);

  return (position: number) => {
    const rang = avant.findIndex((mot) => mot.position === position);
    if (rang < 0) return undefined;
    const suivi = rangs.get(rang);
    if (suivi !== undefined) return apres[suivi];
    // Une phrase déplacée : le mot n'est plus dans l'ordre, mais on le reconnaît s'il est unique des deux côtés.
    const cle = clesAvant[rang];
    const unique = (cles: string[]) => cles.indexOf(cle) >= 0 && cles.indexOf(cle) === cles.lastIndexOf(cle);
    return unique(clesAvant) && unique(clesApres) ? apres[clesApres.indexOf(cle)] : undefined;
  };
}

/** La plus longue suite de mots communs aux deux textes, dans l'ordre : rang d'avant → rang d'après. */
function motsCommuns(avant: string[], apres: string[]) {
  const rangs = new Map<number, number>();
  let debut = 0;
  while (debut < avant.length && debut < apres.length && avant[debut] === apres[debut]) rangs.set(debut, debut++);
  let fin = 0;
  while (fin < Math.min(avant.length, apres.length) - debut && avant.at(-1 - fin) === apres.at(-1 - fin)) {
    fin++;
    rangs.set(avant.length - fin, apres.length - fin);
  }

  const a = avant.slice(debut, avant.length - fin);
  const b = apres.slice(debut, apres.length - fin);
  if (a.length * b.length > COMPARAISONS_MAXIMUM) return rangs;
  // longueurs[i, j] : la plus longue suite commune à a[i…] et b[j…].
  const largeur = b.length + 1;
  const longueurs = new Uint32Array((a.length + 1) * largeur);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      longueurs[i * largeur + j] =
        a[i] === b[j]
          ? longueurs[(i + 1) * largeur + j + 1] + 1
          : Math.max(longueurs[(i + 1) * largeur + j], longueurs[i * largeur + j + 1]);
    }
  }
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) rangs.set(debut + i++, debut + j++);
    else if (longueurs[(i + 1) * largeur + j] >= longueurs[i * largeur + j + 1]) i++;
    else j++;
  }
  return rangs;
}
