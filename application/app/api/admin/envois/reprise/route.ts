import { requeteAdministrateur } from "@/lib/api";
import { reprendreFile } from "@/lib/file-envois";
import { lireAlertes } from "@/lib/whatsapp";

export const POST = requeteAdministrateur(() => {
  reprendreFile();
  return lireAlertes();
});
