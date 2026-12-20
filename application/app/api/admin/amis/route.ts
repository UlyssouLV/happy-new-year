import { ajouterAmi } from "@/lib/amis";
import { requeteAdministrateur } from "@/lib/api";

export const POST = requeteAdministrateur(ajouterAmi);
