import { servirVideo } from "@/lib/fichiers";
import { recevoirLettre } from "@/lib/lettres";

/** Une vidéo de la copie validée. Avant l'heure, la réponse est celle d'un lien faux. */
export async function GET(requete: Request, { params }: RouteContext<"/l/[jeton]/videos/[fichier]">) {
  const { jeton, fichier } = await params;
  const lettre = recevoirLettre(jeton);
  if (lettre.etat !== "ouverte" || !lettre.videos.some((video) => video.fichier === fichier)) {
    return new Response(null, { status: 404 });
  }
  return servirVideo(requete, fichier);
}
