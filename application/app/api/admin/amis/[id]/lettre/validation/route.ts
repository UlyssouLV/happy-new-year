import { requeteAdministrateur } from "@/lib/api";
import { repasserEnBrouillon, validerLettre } from "@/lib/lettres";

export const POST = requeteAdministrateur((corps, id) => validerLettre(id, corps));

export const DELETE = requeteAdministrateur((corps, id) => repasserEnBrouillon(id, corps));
