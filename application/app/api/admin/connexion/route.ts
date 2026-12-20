import { lireCorps, Refus } from "@/lib/api";
import { essayerConnexion, ouvrirSession } from "@/lib/session";

export async function POST(requete: Request) {
  try {
    const { motDePasse } = await lireCorps(requete);
    // La dernière adresse est celle qu'ajoute notre propre entrée web ; les précédentes peuvent être inventées.
    const adresse = requete.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "inconnue";
    const resultat = essayerConnexion(String(motDePasse ?? ""), adresse);
    if (resultat === "limitee") throw new Refus(429, "limite", "Trop d’essais. Réessaie dans 15 minutes.");
    if (resultat === "refusee") throw new Refus(401, "mot-de-passe", "Ce n’est pas le bon mot de passe.");
    await ouvrirSession();
    return Response.json({});
  } catch (erreur) {
    if (erreur instanceof Refus) return erreur.reponse;
    throw erreur;
  }
}
