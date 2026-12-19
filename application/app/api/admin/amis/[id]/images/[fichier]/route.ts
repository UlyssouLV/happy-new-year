import { fichierAdministrateur, requeteAdministrateur } from "@/lib/api";
import { servirImage } from "@/lib/fichiers";
import { deplacerImage, exigerImage, retirerImage } from "@/lib/images";

export const PATCH = requeteAdministrateur((corps, id, fichier) => deplacerImage(id, fichier, corps));
export const DELETE = requeteAdministrateur((corps, id, fichier) => retirerImage(id, fichier, corps));
export const GET = fichierAdministrateur((_, id, fichier) => servirImage(exigerImage(id, fichier).fichier));
