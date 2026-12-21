import type { Metadata } from "next";
import { AlerteEnvois } from "@/composants/alerte-envois";
import { AlerteMiseAJour } from "@/composants/alerte-mise-a-jour";
import { miseAJourRatee } from "@/lib/mises-a-jour";
import { estAdministrateur } from "@/lib/session";
import { lireAlertes } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Administration des lettres" };

export default async function Administration({ children }: { children: React.ReactNode }) {
  const connecte = await estAdministrateur();
  const ratee = connecte && miseAJourRatee();
  return (
    <main className="admin">
      {/* La page de connexion a le même cadre : elle ne dit rien des envois ni du serveur. */}
      {connecte && <AlerteEnvois initiales={lireAlertes()} />}
      {ratee && <AlerteMiseAJour version={ratee.version} />}
      {children}
    </main>
  );
}
