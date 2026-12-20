import { redirect } from "next/navigation";
import { Connexion } from "@/composants/connexion";
import { estAdministrateur } from "@/lib/session";

export default async function PageConnexion() {
  if (await estAdministrateur()) redirect("/admin");
  return (
    <>
      <h1>Administration des lettres</h1>
      <Connexion />
    </>
  );
}
