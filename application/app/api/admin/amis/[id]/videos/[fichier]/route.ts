import { lectureAdministrateur, requeteAdministrateur } from "@/lib/api";
import { servirVideo } from "@/lib/fichiers";
import { deplacerVideo, exigerVideo, retirerVideo } from "@/lib/videos";

export const PATCH = requeteAdministrateur((corps, id, fichier) => deplacerVideo(id, fichier, corps));
export const DELETE = requeteAdministrateur((corps, id, fichier) => retirerVideo(id, fichier, corps));
export const GET = lectureAdministrateur((requete, id, fichier) =>
  servirVideo(requete, exigerVideo(id, fichier).fichier),
);
