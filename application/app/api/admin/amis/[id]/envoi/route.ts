import { requeteAdministrateur } from "@/lib/api";
import { modifierEnvoi } from "@/lib/envois";

export const PATCH = requeteAdministrateur((corps, id) => modifierEnvoi(id, corps));
