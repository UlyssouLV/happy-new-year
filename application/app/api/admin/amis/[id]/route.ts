import { modifierAmi, retirerAmi } from "@/lib/amis";
import { requeteAdministrateur } from "@/lib/api";

export const PATCH = requeteAdministrateur((corps, id) => modifierAmi(id, corps));
export const DELETE = requeteAdministrateur((_, id) => retirerAmi(id));
