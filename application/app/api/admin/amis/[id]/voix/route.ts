import { exigerAmi } from "@/lib/amis";
import { fichierAdministrateur, Refus, requeteAdministrateur } from "@/lib/api";
import { servirVoix } from "@/lib/fichiers-voix";
import { genererVoix } from "@/lib/voix";

export const POST = requeteAdministrateur((corps, id) => genererVoix(id, corps));

export const GET = fichierAdministrateur((requete, id) => {
  const { fichierVoix } = exigerAmi(id);
  if (!fichierVoix) throw new Refus(404, "voix", "Cette lettre n’a pas encore de voix.");
  return servirVoix(requete, fichierVoix);
});
