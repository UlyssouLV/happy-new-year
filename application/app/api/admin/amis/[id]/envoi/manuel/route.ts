import { requeteAdministrateur } from "@/lib/api";
import { envoyerSoiMeme } from "@/lib/envois";

export const POST = requeteAdministrateur((_, id) => envoyerSoiMeme(id));
