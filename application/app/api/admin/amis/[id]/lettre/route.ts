import { requeteAdministrateur } from "@/lib/api";
import { enregistrerLettre } from "@/lib/lettres";

export const PUT = requeteAdministrateur((corps, id) => enregistrerLettre(id, corps));
