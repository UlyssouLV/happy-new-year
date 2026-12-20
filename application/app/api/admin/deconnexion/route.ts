import { requeteAdministrateur } from "@/lib/api";
import { fermerSession } from "@/lib/session";

export const POST = requeteAdministrateur(fermerSession);
