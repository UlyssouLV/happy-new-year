import { servirVoix } from "@/lib/fichiers-voix";
import { recevoirLettre } from "@/lib/lettres";

/** La voix de la copie validée. Avant l'heure, la réponse est celle d'un lien faux. */
export async function GET(requete: Request, { params }: RouteContext<"/l/[jeton]/voix">) {
  const lettre = recevoirLettre((await params).jeton);
  if (lettre.etat !== "ouverte") return new Response(null, { status: 404 });
  return servirVoix(requete, lettre.fichierVoix);
}
