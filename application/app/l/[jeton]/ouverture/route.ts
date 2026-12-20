import { noterOuverture } from "@/lib/lettres";

/** Le toucher de « Ouvrir ma lettre ». Un POST : l'aperçu que WhatsApp fait du lien ne sait que lire. */
export async function POST(_: Request, { params }: RouteContext<"/l/[jeton]/ouverture">) {
  return new Response(null, { status: noterOuverture((await params).jeton) ? 204 : 404 });
}
