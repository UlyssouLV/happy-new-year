import { depotAdministrateur } from "@/lib/api";
import { ancrerImage } from "@/lib/images";

export const POST = depotAdministrateur((photo, parametres, id) =>
  ancrerImage(id, photo, {
    position: Number(parametres.get("position") ?? NaN),
    revision: Number(parametres.get("revision") ?? NaN),
    confirmer: parametres.get("confirmer") === "true",
  }),
);
