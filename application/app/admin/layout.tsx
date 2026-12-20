import type { Metadata } from "next";
import { AlerteEnvois } from "@/composants/alerte-envois";
import { estAdministrateur } from "@/lib/session";
import { lireAlertes } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Administration des lettres" };

export default async function Administration({ children }: { children: React.ReactNode }) {
  return (
    <main className="admin">
      {/* La page de connexion a le même cadre : elle ne dit rien des envois. */}
      {(await estAdministrateur()) && <AlerteEnvois initiales={lireAlertes()} />}
      {children}
    </main>
  );
}
