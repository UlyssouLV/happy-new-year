import { requeteAdministrateur } from "@/lib/api";
import { demanderLiaison } from "@/lib/whatsapp";

export const POST = requeteAdministrateur(demanderLiaison);
