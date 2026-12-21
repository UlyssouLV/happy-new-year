import { type Corps, Refus } from "./api";
import { base } from "./base";
import { DUREE_MAXIMALE, DUREE_MINIMALE, ecrireDuree, PAS_DUREE } from "./chronologie";
import { exigerMot, exigerMotLibre, lirePauses, modifierAncres } from "./lettres";

function exigerDuree(duree: unknown) {
  if (
    typeof duree !== "number" ||
    duree < DUREE_MINIMALE ||
    duree > DUREE_MAXIMALE ||
    !Number.isInteger(duree / PAS_DUREE)
  ) {
    const [minimum, maximum, pas] = [DUREE_MINIMALE, DUREE_MAXIMALE, PAS_DUREE].map(ecrireDuree);
    throw new Refus(422, "duree", `Une pause dure de ${minimum} à ${maximum}, par pas de ${pas}.`);
  }
  return duree;
}

function exigerPause(id: number, pause: string) {
  const trouvee = lirePauses(id).find((candidate) => `${candidate.id}` === pause);
  if (!trouvee) throw new Refus(404, "pause", "Cette pause n’est plus dans la lettre. Recharge la page.");
  return trouvee;
}

/** Pose une pause après un mot. Elle remplace celle qui s'y trouvait. */
export function poserPause(id: number, corps: Corps) {
  return modifierAncres(id, corps, (texte) => {
    const { position, texte: mot } = exigerMot(texte, corps.position, "Une pause");
    const duree = exigerDuree(corps.duree);
    base().prepare("DELETE FROM pauses WHERE ami_id = ? AND position = ?").run(id, position);
    base().prepare("INSERT INTO pauses (ami_id, position, mot, duree) VALUES (?, ?, ?, ?)").run(id, position, mot, duree);
  });
}

export function deplacerPause(id: number, pause: string, corps: Corps) {
  return modifierAncres(id, corps, (texte) => {
    const deplacee = exigerPause(id, pause);
    const { position, texte: mot } = exigerMot(texte, corps.position, "Une pause");
    exigerMotLibre(lirePauses(id).filter((autre) => autre.id !== deplacee.id), position, "pause");
    base().prepare("UPDATE pauses SET position = ?, mot = ? WHERE id = ?").run(position, mot, deplacee.id);
  });
}

export function retirerPause(id: number, pause: string, corps: Corps) {
  return modifierAncres(id, corps, () => {
    base().prepare("DELETE FROM pauses WHERE id = ?").run(exigerPause(id, pause).id);
  });
}
