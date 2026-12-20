import { servirImage } from "@/lib/fichiers";
import { recevoirLettre } from "@/lib/lettres";

/** Une image de la copie validée. Avant l'heure, la réponse est celle d'un lien faux. */
export async function GET(_: Request, { params }: RouteContext<"/l/[jeton]/images/[fichier]">) {
  const { jeton, fichier } = await params;
  const lettre = recevoirLettre(jeton);
  if (lettre.etat !== "ouverte" || !lettre.images.some((image) => image.fichier === fichier)) {
    return new Response(null, { status: 404 });
  }
  return servirImage(fichier);
}
