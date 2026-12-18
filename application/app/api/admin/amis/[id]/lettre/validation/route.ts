import { requeteAdministrateur } from "@/lib/api";
import { validerLettre } from "@/lib/lettres";

export const POST = requeteAdministrateur((corps, id) => validerLettre(id, corps));
