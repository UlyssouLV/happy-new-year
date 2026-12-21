import { exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { ecrireFichier } from "./fichiers";
import { exigerConfirmation, exigerMot, exigerRevision, lireImages, modifierAncres } from "./lettres";
import { preparerPhoto } from "./photos";

export function exigerImage(id: number, fichier: string) {
  const image = lireImages(id).find((image) => image.fichier === fichier);
  if (!image) throw new Refus(404, "image", "Cette image n’est plus dans la lettre. Recharge la page.");
  return image;
}

/** Ancre une photo sur un mot. Elle remplace celle qui s'y trouvait. */
export async function ancrerImage(id: number, photo: Buffer, corps: Corps) {
  // Avant le travail de conversion ; revérifié ensuite, car la lettre a pu changer pendant ce temps.
  const ami = exigerAmi(id);
  exigerRevision(ami.revision, corps.revision);
  exigerConfirmation(ami.etat, corps.confirmer);
  exigerMot(ami.texte, corps.position, "Une image");
  const image = await preparerPhoto(photo);
  return modifierAncres(id, corps, (texte) => {
    const { position, texte: mot } = exigerMot(texte, corps.position, "Une image");
    base().prepare("DELETE FROM images WHERE ami_id = ? AND position = ?").run(id, position);
    base()
      .prepare("INSERT INTO images (fichier, ami_id, position, mot) VALUES (?, ?, ?, ?)")
      .run(ecrireFichier("images", image), id, position, mot);
  });
}

export function deplacerImage(id: number, fichier: string, corps: Corps) {
  return modifierAncres(id, corps, (texte) => {
    exigerImage(id, fichier);
    const { position, texte: mot } = exigerMot(texte, corps.position, "Une image");
    if (lireImages(id).some((image) => image.position === position && image.fichier !== fichier)) {
      throw new Refus(422, "mot", "Ce mot a déjà une image. Retire-la d’abord, ou choisis un autre mot.");
    }
    base().prepare("UPDATE images SET position = ?, mot = ? WHERE fichier = ?").run(position, mot, fichier);
  });
}

export function retirerImage(id: number, fichier: string, corps: Corps) {
  return modifierAncres(id, corps, () => {
    exigerImage(id, fichier);
    base().prepare("DELETE FROM images WHERE fichier = ?").run(fichier);
  });
}
