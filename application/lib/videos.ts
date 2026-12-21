import { type Corps, Refus } from "./api";
import { base } from "./base";
import { lancerConversions } from "./conversion";
import { ajouterMorceau, nommerFichier } from "./fichiers";
import { exigerMot, exigerMotLibre, lireImages, lireVideos, modifierAncres } from "./lettres";
import { TAILLE_MORCEAU } from "./morceaux";

const TAILLE_MAXIMALE = 5 * 1024 ** 3;

export function exigerVideo(id: number, fichier: string) {
  const video = lireVideos(id).find((video) => video.fichier === fichier);
  if (!video) throw new Refus(404, "video", "Cette vidéo n’est plus dans la lettre. Recharge la page.");
  return video;
}

/** Ancre une vidéo sur un mot, avant qu'elle n'arrive par morceaux. Elle remplace celle qui s'y trouvait. */
export function ancrerVideo(id: number, corps: Corps) {
  return modifierAncres(id, corps, (texte) => {
    const { position, texte: mot } = exigerMot(texte, corps.position, "Une vidéo");
    exigerMotLibre(lireImages(id), position, "image");
    const { nom, taille, modifieLe } = corps;
    if (typeof nom !== "string" || !Number.isSafeInteger(taille) || !Number.isSafeInteger(modifieLe)) {
      throw new Refus(400, "format", "Il manque le nom, la taille ou la date du fichier.");
    }
    if ((taille as number) <= 0) throw new Refus(422, "poids", "Ce fichier est vide.");
    if ((taille as number) > TAILLE_MAXIMALE) {
      throw new Refus(413, "poids", "Cette vidéo est trop lourde : 5 Go au plus.");
    }
    base().prepare("DELETE FROM videos WHERE ami_id = ? AND position = ?").run(id, position);
    base()
      .prepare("INSERT INTO videos (fichier, ami_id, position, mot, nom, taille, modifie_le) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(nommerFichier("videos"), id, position, mot, nom.slice(0, 255), taille, modifieLe);
  });
}

/**
 * Reçoit le morceau qui commence à l'octet `debut`. Il n'est gardé que s'il est entier et suit ce qui est arrivé :
 * une coupure ou un envoi en double ne peut donc pas abîmer la vidéo. Le dernier lance la conversion.
 */
export function recevoirMorceau(id: number, fichier: string, debut: number, morceau: Buffer) {
  const { etat, taille, recu } = exigerVideo(id, fichier);
  if (etat !== "envoi" || debut !== recu || morceau.length !== Math.min(TAILLE_MORCEAU, taille - recu)) {
    throw new Refus(409, "morceau", "Ce morceau n’est pas celui attendu : l’envoi reprend là où il en était.");
  }
  ajouterMorceau(fichier, morceau);
  if (recu + morceau.length === taille) {
    base().prepare("UPDATE videos SET etat = 'conversion' WHERE fichier = ?").run(fichier);
    lancerConversions();
  }
  return exigerVideo(id, fichier);
}

export function deplacerVideo(id: number, fichier: string, corps: Corps) {
  return modifierAncres(id, corps, (texte) => {
    exigerVideo(id, fichier);
    const { position, texte: mot } = exigerMot(texte, corps.position, "Une vidéo");
    exigerMotLibre(lireVideos(id).filter((video) => video.fichier !== fichier), position, "vidéo");
    exigerMotLibre(lireImages(id), position, "image");
    base().prepare("UPDATE videos SET position = ?, mot = ? WHERE fichier = ?").run(position, mot, fichier);
  });
}

export function retirerVideo(id: number, fichier: string, corps: Corps) {
  return modifierAncres(id, corps, () => {
    exigerVideo(id, fichier);
    base().prepare("DELETE FROM videos WHERE fichier = ?").run(fichier);
  });
}
