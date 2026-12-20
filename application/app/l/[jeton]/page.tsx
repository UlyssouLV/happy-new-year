import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LettreLue } from "@/composants/lettre-lue";
import { PageAmi, TITRE } from "@/composants/page-ami";
import { dateDeParis } from "@/lib/horloge";
import { recevoirLettre } from "@/lib/lettres";

export const dynamic = "force-dynamic";

// WhatsApp affiche ce titre sur un écran verrouillé : il ne dévoile rien, pas même le prénom.
export const metadata: Metadata = { title: TITRE, openGraph: { title: TITRE } };

export default async function PageLien({ params }: PageProps<"/l/[jeton]">) {
  const { jeton } = await params;
  const lettre = recevoirLettre(jeton);
  if (lettre.etat === "inconnue") notFound();
  if (lettre.etat === "ouverte") return <LettreLue lettre={lettre} adresse={`/l/${jeton}`} ouverture={`/l/${jeton}/ouverture`} />;

  return (
    <PageAmi>
      <h1>{TITRE}</h1>
      {lettre.etat === "attente" ? (
        <p>Elle s’ouvrira le {dateDeParis(lettre.ouverture)} (heure de Paris).</p>
      ) : (
        <p>Elle n’est pas encore prête. Reviens un peu plus tard.</p>
      )}
    </PageAmi>
  );
}
