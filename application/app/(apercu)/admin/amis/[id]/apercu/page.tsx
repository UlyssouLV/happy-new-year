import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LettreLue } from "@/composants/lettre-lue";
import { PageAmi } from "@/composants/page-ami";
import { trouverAmi } from "@/lib/amis";
import { apercevoirLettre } from "@/lib/lettres";
import { exigerAdministrateur } from "@/lib/session";

// Hors du dossier `admin` : le cadre de l'administration entourerait la page, qui ne serait plus celle de l'ami.
export const metadata: Metadata = { title: "Aperçu de la lettre" };

export default async function PageApercu({ params }: PageProps<"/admin/amis/[id]/apercu">) {
  await exigerAdministrateur();
  const id = Number((await params).id);
  if (!trouverAmi(id)) notFound();
  const lettre = apercevoirLettre(id);
  if (!lettre) {
    return (
      <PageAmi>
        <h1>Pas encore d’aperçu</h1>
        <p>La voix manque ou ne lit plus ce texte. Génère la voix, puis reviens ici.</p>
      </PageAmi>
    );
  }
  return <LettreLue lettre={lettre} voix={`/api/admin/amis/${id}/voix`} />;
}
