import { lectureAdministrateur } from "@/lib/api";
import { lireAlertes } from "@/lib/whatsapp";

export const GET = lectureAdministrateur(() => Response.json(lireAlertes()));
