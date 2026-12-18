import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { base } from "./base";
import { config } from "./config";
import { maintenant } from "./horloge";

const COOKIE = "session";
const DUREE_SESSION_S = 60 * 24 * 3600;
const FENETRE_ESSAIS_MS = 15 * 60 * 1000;
const ESSAIS_PAR_ADRESSE = 5;
/** Limite commune, au cas où un attaquant disposerait de beaucoup d'adresses. */
const ESSAIS_EN_TOUT = 100;

const hacher = (texte: string) => createHash("sha256").update(texte).digest();

/** Le mot de passe entre dans l'empreinte : le changer ferme toutes les sessions. */
const empreinte = (jeton: string) => hacher(`${jeton}\n${config().motDePasse}`).toString("hex");

export function essayerConnexion(motDePasse: string, adresse: string): "acceptee" | "refusee" | "limitee" {
  const heure = maintenant();
  const debut = new Date(heure.getTime() - FENETRE_ESSAIS_MS).toISOString();
  const db = base();
  db.prepare("DELETE FROM essais_connexion WHERE essaye_le <= ?").run(debut);
  const essais = db
    .prepare("SELECT count(*) AS enTout, count(*) FILTER (WHERE adresse = ?) AS parAdresse FROM essais_connexion")
    .get(adresse) as { enTout: number; parAdresse: number };
  if (essais.parAdresse >= ESSAIS_PAR_ADRESSE || essais.enTout >= ESSAIS_EN_TOUT) return "limitee";

  if (timingSafeEqual(hacher(motDePasse), hacher(config().motDePasse))) return "acceptee";
  db.prepare("INSERT INTO essais_connexion (adresse, essaye_le) VALUES (?, ?)").run(adresse, heure.toISOString());
  return "refusee";
}

export async function ouvrirSession() {
  const jeton = randomBytes(32).toString("base64url");
  const heure = maintenant();
  const expiration = new Date(heure.getTime() + DUREE_SESSION_S * 1000).toISOString();
  base().prepare("DELETE FROM sessions WHERE expire_le <= ?").run(heure.toISOString());
  base().prepare("INSERT INTO sessions (empreinte, expire_le) VALUES (?, ?)").run(empreinte(jeton), expiration);
  (await cookies()).set(COOKIE, jeton, {
    httpOnly: true,
    sameSite: "lax",
    secure: config().urlPublique.startsWith("https:"),
    path: "/",
    maxAge: DUREE_SESSION_S,
  });
}

export async function fermerSession() {
  const jeton = (await cookies()).get(COOKIE)?.value;
  if (jeton) base().prepare("DELETE FROM sessions WHERE empreinte = ?").run(empreinte(jeton));
  (await cookies()).delete(COOKIE);
}

export async function estAdministrateur(): Promise<boolean> {
  const jeton = (await cookies()).get(COOKIE)?.value;
  if (!jeton) return false;
  return (
    base()
      .prepare("SELECT 1 FROM sessions WHERE empreinte = ? AND expire_le > ?")
      .get(empreinte(jeton), maintenant().toISOString()) !== undefined
  );
}

/** À appeler en tête de chaque page d'administration. */
export async function exigerAdministrateur() {
  if (!(await estAdministrateur())) redirect("/admin/connexion");
}
