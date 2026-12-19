import { notFound } from "next/navigation";
import { EditeurLettre } from "@/composants/editeur-lettre";
import { FicheAmi, RetraitAmi } from "@/composants/fiche-ami";
import { trouverAmi } from "@/lib/amis";
import { resume } from "@/lib/lettres";
import { exigerAdministrateur } from "@/lib/session";

export default async function PageFiche({ params }: PageProps<"/admin/amis/[id]">) {
  await exigerAdministrateur();
  const ami = trouverAmi(Number((await params).id));
  if (!ami) notFound();
  return (
    <>
      <p>
        <a href="/admin">← Les lettres</a>
      </p>
      <h1>{ami.prenom}</h1>
      <p>
        Lien personnel : <code>{ami.lien}</code>
      </p>
      <EditeurLettre ami={{ ...ami, ...resume(ami.id) }} />
      <h2>La fiche</h2>
      <FicheAmi ami={ami} />
      <RetraitAmi id={ami.id} prenom={ami.prenom} />
    </>
  );
}
