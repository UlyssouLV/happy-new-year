import { exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { ecrireFichier, effacerFichiersInutiles } from "./fichiers";
import { exigerConfirmation, exigerRevision, lireImages, noterModification, resume } from "./lettres";
import { motsDuTexte } from "./mots";
import { preparerPhoto } from "./photos";

/** Tout geste sur une image est une modification de la lettre : mêmes refus, même retour en brouillon. */
function modifierImages(id: number, { revision, confirmer }: Corps, changer: (texte: string) => void) {
  const resultat = base()
    .transaction(() => {
      const ami = exigerAmi(id);
      exigerRevision(ami.revision, revision);
      exigerConfirmation(ami.etat, confirmer);
      changer(ami.texte);
      noterModification(id);
      return resume(id);
    })
    .immediate();
  effacerFichiersInutiles();
  return resultat;
}

function exigerMot(texte: string, position: unknown) {
  const mot = motsDuTexte(texte).find((mot) => mot.position === position);
  if (!mot) throw new Refus(422, "mot", "Une image se place sur un mot de la lettre.");
  return mot;
}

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
  exigerMot(ami.texte, corps.position);
  const image = await preparerPhoto(photo);
  return modifierImages(id, corps, (texte) => {
    const { position, texte: mot } = exigerMot(texte, corps.position);
    base().prepare("DELETE FROM images WHERE ami_id = ? AND position = ?").run(id, position);
    base()
      .prepare("INSERT INTO images (fichier, ami_id, position, mot) VALUES (?, ?, ?, ?)")
      .run(ecrireFichier("images", image), id, position, mot);
  });
}

export function deplacerImage(id: number, fichier: string, corps: Corps) {
  return modifierImages(id, corps, (texte) => {
    exigerImage(id, fichier);
    const { position, texte: mot } = exigerMot(texte, corps.position);
    if (lireImages(id).some((image) => image.position === position && image.fichier !== fichier)) {
      throw new Refus(422, "mot", "Ce mot a déjà une image. Retire-la d’abord, ou choisis un autre mot.");
    }
    base().prepare("UPDATE images SET position = ?, mot = ? WHERE fichier = ?").run(position, mot, fichier);
  });
}

export function retirerImage(id: number, fichier: string, corps: Corps) {
  return modifierImages(id, corps, () => {
    exigerImage(id, fichier);
    base().prepare("DELETE FROM images WHERE fichier = ?").run(fichier);
  });
}
