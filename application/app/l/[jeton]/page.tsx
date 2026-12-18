import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dateDeParis } from "@/lib/horloge";
import { recevoirLettre } from "@/lib/lettres";

export const dynamic = "force-dynamic";

// WhatsApp affiche ce titre sur un écran verrouillé : il ne dévoile rien, pas même le prénom.
const titre = "Une lettre pour toi";
export const metadata: Metadata = { title: titre, openGraph: { title: titre } };

export default async function PageAmi({ params }: PageProps<"/l/[jeton]">) {
  const lettre = recevoirLettre((await params).jeton);
  if (lettre.etat === "inconnue") notFound();

  return (
    <main className="page-ami">
      {lettre.etat === "ouverte" ? (
        <article className="lettre">{lettre.texte}</article>
      ) : (
        <>
          <h1>{titre}</h1>
          {lettre.etat === "attente" ? (
            <p>Elle s’ouvrira le {dateDeParis(lettre.ouverture)} (heure de Paris).</p>
          ) : (
            <p>Elle n’est pas encore prête. Reviens un peu plus tard.</p>
          )}
        </>
      )}
    </main>
  );
}
