import { type Etat, exigerAmi } from "./amis";
import { suivreMots } from "./ancres";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { config } from "./config";
import { effacerFichiersInutiles, tailleRecue } from "./fichiers";
import { maintenant } from "./horloge";
import { type Mot, motsDuTexte } from "./mots";

export const estOuverte = () => maintenant() >= config().ouverture;

export function exigerRevision(actuelle: number, vue: unknown) {
  if (vue !== actuelle) {
    throw new Refus(
      409,
      "conflit",
      "Cette lettre a été modifiée ailleurs. Copie ton texte, recharge la page, puis reprends tes changements.",
    );
  }
}

/** Une image de la lettre de travail. Sans `position`, son mot a disparu : `mot` dit lequel c'était. */
export type ImageAncree = { fichier: string; position: number | null; mot: string };

export const lireImages = (id: number) =>
  base()
    .prepare("SELECT fichier, position, mot FROM images WHERE ami_id = ? ORDER BY position, fichier")
    .all(id) as ImageAncree[];

const imagesPlacees = (id: number): ImagePlacee[] =>
  lireImages(id).flatMap(({ fichier, position }) => (position === null ? [] : [{ fichier, position }]));

/** Une pause de la lettre de travail, de `duree` secondes après son mot. Sans `position`, ce mot a disparu. */
export type PauseAncree = { id: number; position: number | null; mot: string; duree: number };

export const lirePauses = (id: number) =>
  base()
    .prepare("SELECT id, position, mot, duree FROM pauses WHERE ami_id = ? ORDER BY position, id")
    .all(id) as PauseAncree[];

const pausesPlacees = (id: number): PausePlacee[] =>
  lirePauses(id).flatMap(({ position, duree }) => (position === null ? [] : [{ position, duree }]));

/** En envoi, en conversion, prête à être lue, ou refusée par la conversion : `raison` dit alors pourquoi. */
export type EtatVideo = "envoi" | "conversion" | "prete" | "echec";

/** Une vidéo de la lettre de travail. `nom`, `taille` et `modifieLe` décrivent le fichier choisi, dont `recu` octets sont arrivés. */
export type VideoAncree = {
  fichier: string;
  position: number | null;
  mot: string;
  etat: EtatVideo;
  nom: string;
  taille: number;
  modifieLe: number;
  recu: number;
  raison: string | null;
};

export const lireVideos = (id: number): VideoAncree[] =>
  (
    base()
      .prepare(
        `SELECT fichier, position, mot, etat, nom, taille, modifie_le AS modifieLe, raison
         FROM videos WHERE ami_id = ? ORDER BY position, fichier`,
      )
      .all(id) as Omit<VideoAncree, "recu">[]
  ).map((video) => ({ ...video, recu: video.etat === "envoi" ? tailleRecue(video.fichier) : video.taille }));

const videosPlacees = (id: number): VideoPlacee[] =>
  base()
    .prepare(
      `SELECT fichier, position, taille_convertie AS taille, duree FROM videos
       WHERE ami_id = ? AND position IS NOT NULL AND etat = 'prete' ORDER BY position, fichier`,
    )
    .all(id) as VideoPlacee[];

export const resume = (id: number) => {
  const { revision, etat, etatVoix, fichierVoix } = exigerAmi(id);
  return { revision, etat, etatVoix, fichierVoix, images: lireImages(id), pauses: lirePauses(id), videos: lireVideos(id) };
};

/** Garde chaque image, pause et vidéo sur son mot quand le texte change. Sans mot, elle attend l'administrateur. */
function suivreAncres(id: number, ancien: string, nouveau: string) {
  const suivre = suivreMots(ancien, nouveau);
  for (const table of ["images", "pauses", "videos"]) {
    const ancres = base()
      .prepare(`SELECT rowid AS cle, position FROM ${table} WHERE ami_id = ? AND position IS NOT NULL`)
      .all(id) as { cle: number; position: number }[];
    for (const { cle, position } of ancres) {
      const mot = suivre(position);
      if (mot) {
        base().prepare(`UPDATE ${table} SET position = ?, mot = ? WHERE rowid = ?`).run(mot.position, mot.texte, cle);
      } else {
        base().prepare(`UPDATE ${table} SET position = NULL WHERE rowid = ?`).run(cle);
      }
    }
  }
}

/** Après l'ouverture, toucher à une lettre validée est un geste volontaire. */
export function exigerConfirmation(etat: Etat, confirmer: unknown) {
  if (estOuverte() && etat === "validee" && confirmer !== true) {
    throw new Refus(
      409,
      "confirmation",
      "Cette lettre est déjà ouverte. Si tu la corriges, ton ami garde la version actuelle jusqu’à ta prochaine validation.",
    );
  }
}

/** Le texte, la voix, une image, une pause ou une vidéo a changé : avant l'ouverture, la validation tombe. Après, l'ami garde sa copie. */
export function noterModification(id: number) {
  if (!estOuverte()) base().prepare("DELETE FROM copies_validees WHERE ami_id = ?").run(id);
  base().prepare("UPDATE lettres SET revision = revision + 1 WHERE ami_id = ?").run(id);
}

/** Tout geste sur une image, une pause ou une vidéo est une modification de la lettre : mêmes refus, même retour en brouillon. */
export function modifierAncres(id: number, { revision, confirmer }: Corps, changer: (texte: string) => void) {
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

/** Le mot à cette position. `ancre` nomme ce qu'on y place : « Une image ». */
export function exigerMot(texte: string, position: unknown, ancre: string) {
  const mot = motsDuTexte(texte).find((mot) => mot.position === position);
  if (!mot) throw new Refus(422, "mot", `${ancre} se place sur un mot de la lettre.`);
  return mot;
}

/** Un mot porte une pause au plus, et une image ou une vidéo : elles occupent le même écran. */
export function exigerMotLibre(ancres: { position: number | null }[], position: number, deja: "image" | "vidéo" | "pause") {
  if (ancres.some((ancre) => ancre.position === position)) {
    throw new Refus(422, "mot", `Ce mot a déjà une ${deja}. Retire-la d’abord, ou choisis un autre mot.`);
  }
}

/** Enregistre le texte de travail. `revision` est celle que l'administrateur avait sous les yeux. */
export function enregistrerLettre(id: number, { texte, revision, confirmer }: Corps) {
  if (typeof texte !== "string") throw new Refus(400, "format", "Il manque le texte de la lettre.");
  return base()
    .transaction(() => {
      const ami = exigerAmi(id);
      if (texte === ami.texte) return resume(id);
      exigerRevision(ami.revision, revision);
      exigerConfirmation(ami.etat, confirmer);
      base().prepare("UPDATE lettres SET texte = ? WHERE ami_id = ?").run(texte, id);
      suivreAncres(id, ami.texte, texte);
      noterModification(id);
      return resume(id);
    })
    .immediate();
}

/** Refuse la première ancre dont le mot a disparu. `nommer` la désigne : « L’image de « Sète » ». */
function exigerMotsGardes(
  ancres: { position: number | null; mot: string }[],
  code: string,
  nommer: (mot: string) => string,
) {
  const perdue = ancres.find(({ position }) => position === null);
  if (perdue) {
    throw new Refus(422, code, `${nommer(perdue.mot)} a perdu son mot : replace-la ou retire-la avant de valider.`);
  }
}

function exigerVideosPretes(id: number) {
  const videos = lireVideos(id);
  exigerMotsGardes(videos, "video", (mot) => `La vidéo de « ${mot} »`);
  for (const { mot, etat } of videos) {
    const refuser = (raison: string) => {
      throw new Refus(422, "video", `La vidéo de « ${mot} » ${raison}`);
    };
    if (etat === "envoi") refuser("n’est pas encore arrivée : termine son envoi ou retire-la avant de valider.");
    if (etat === "conversion") refuser("est en conversion : attends qu’elle soit prête avant de valider.");
    if (etat === "echec") refuser("n’a pas pu être convertie : renvoie-la ou retire-la avant de valider.");
  }
}

/** Fige la copie que l'ami pourra lire. */
export function validerLettre(id: number, { revision }: Corps) {
  const resultat = base()
    .transaction(() => {
      const ami = exigerAmi(id);
      exigerRevision(ami.revision, revision);
      if (!ami.texte.trim()) throw new Refus(422, "vide", "La lettre est vide : écris-la avant de la valider.");
      if (ami.etatVoix === "absente") {
        throw new Refus(422, "voix", "La lettre n’a pas encore de voix : génère-la et écoute-la avant de valider.");
      }
      if (ami.etatVoix === "perimee") {
        throw new Refus(422, "voix", "La voix est périmée : le texte a changé depuis. Régénère-la avant de valider.");
      }
      exigerMotsGardes(lireImages(id), "image", (mot) => `L’image de « ${mot} »`);
      exigerMotsGardes(lirePauses(id), "pause", (mot) => `La pause après « ${mot} »`);
      exigerVideosPretes(id);
      base()
        .prepare(
          `INSERT OR REPLACE INTO copies_validees (ami_id, texte, fichier_voix, mots, images, pauses, videos, revision, validee_le)
           SELECT ami_id, texte, fichier, mots, ?, ?, ?, ?, ? FROM voix WHERE ami_id = ?`,
        )
        .run(
          JSON.stringify(imagesPlacees(id)),
          JSON.stringify(pausesPlacees(id)),
          JSON.stringify(videosPlacees(id)),
          ami.revision,
          maintenant().toISOString(),
          id,
        );
      return resume(id);
    })
    .immediate();
  effacerFichiersInutiles(); // ceux de la copie précédente
  return resultat;
}

/** Retire la validation sans rien changer à la lettre : mêmes règles qu'une modification, donc après l'ouverture l'ami garde sa copie. */
export const repasserEnBrouillon = (id: number, corps: Corps) => modifierAncres(id, corps, () => {});

type ImagePlacee = { fichier: string; position: number };
/** `taille`, en octets, et `duree`, en secondes, disent à la page si la vidéo arrivera à temps. */
export type VideoPlacee = { fichier: string; position: number; taille: number; duree: number };
export type PausePlacee = { position: number; duree: number };

/** Ce qu'il faut pour écouter une lettre : son texte, le son, l'heure de chaque mot, les images, les pauses et les vidéos dans l'ordre du texte. */
export type LettreLue = {
  texte: string;
  fichierVoix: string;
  mots: Mot[];
  images: ImagePlacee[];
  pauses: PausePlacee[];
  videos: VideoPlacee[];
};

const presenterLue = (ligne: unknown): LettreLue | undefined => {
  const lue = ligne as { [champ in keyof LettreLue]: string } | undefined;
  return (
    lue && {
      ...lue,
      mots: JSON.parse(lue.mots),
      images: JSON.parse(lue.images),
      pauses: JSON.parse(lue.pauses),
      videos: JSON.parse(lue.videos),
    }
  );
};

/** La lettre de travail, telle que l'ami la recevrait si elle était validée. Rien si sa voix manque ou est périmée. */
export function apercevoirLettre(id: number): LettreLue | undefined {
  return presenterLue(
    base()
      .prepare(
        `SELECT voix.texte, voix.fichier AS fichierVoix, voix.mots, ? AS images, ? AS pauses, ? AS videos
         FROM voix JOIN lettres USING (ami_id) WHERE ami_id = ? AND voix.texte = lettres.texte`,
      )
      .get(
        JSON.stringify(imagesPlacees(id)),
        JSON.stringify(pausesPlacees(id)),
        JSON.stringify(videosPlacees(id)),
        id,
      ),
  );
}

export type LettreRecue =
  | { etat: "inconnue" }
  | { etat: "attente"; ouverture: Date }
  | { etat: "en-preparation" }
  | ({ etat: "ouverte" } & LettreLue);

/** Tout ce que le lien personnel peut révéler, maintenant. Ni le texte, ni la voix, ni les images, ni les vidéos ne sont lus avant l'heure. */
export function recevoirLettre(jeton: string): LettreRecue {
  const ami = base().prepare("SELECT id FROM amis WHERE jeton = ?").get(jeton) as { id: number } | undefined;
  if (!ami) return { etat: "inconnue" };
  if (!estOuverte()) return { etat: "attente", ouverture: config().ouverture };
  const copie = presenterLue(
    base()
      .prepare(
        "SELECT texte, fichier_voix AS fichierVoix, mots, images, pauses, videos FROM copies_validees WHERE ami_id = ?",
      )
      .get(ami.id),
  );
  return copie ? { etat: "ouverte", ...copie } : { etat: "en-preparation" };
}

/** L'ami a touché « Ouvrir ma lettre ». Seule la première fois est notée. Faux si ce lien n'ouvre rien. */
export function noterOuverture(jeton: string): boolean {
  if (recevoirLettre(jeton).etat !== "ouverte") return false;
  base()
    .prepare(
      "UPDATE envois SET ouverte_le = ? WHERE ouverte_le IS NULL AND ami_id = (SELECT id FROM amis WHERE jeton = ?)",
    )
    .run(maintenant().toISOString(), jeton);
  return true;
}
