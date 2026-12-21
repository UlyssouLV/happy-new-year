import { depotAdministrateur } from "@/lib/api";
import { recevoirMorceau } from "@/lib/videos";

export const POST = depotAdministrateur((morceau, parametres, id, fichier) =>
  recevoirMorceau(id, fichier, Number(parametres.get("debut") ?? NaN), morceau),
);
