// La mise à jour automatique, partagée par l'administration et scripts/mettre-a-jour.ts. Node la lit sans
// construction : ses imports portent leur extension.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { base } from "./base.ts";
import { maintenant } from "./horloge.ts";

const MINUTE = 60 * 1000;
/** Une installation prend quelques minutes et arrête le processus d'envoi : aucun message ne doit l'attendre. */
const MARGE = 15 * MINUTE;
/** Entre deux essais d'une version qui échoue : chacun reconstruit tout, et peut couper le site un instant. */
const NOUVEL_ESSAI = 60 * MINUTE;

const depot = () => `${process.env.GITHUB_URL || "https://api.github.com"}/repos/UlyssouLV/happy-new-year`;

/** Écrite dans l'image par infra/installer.sh : elle dit toujours ce qui tourne vraiment. */
export type VersionEnLigne = {
  /** « v0.2.0 », ou le commit d'une livraison faite à la main entre deux Releases. */
  version: string;
  /** La dernière Release connue à la livraison : seule une plus récente la remplacera. */
  derniere: string;
  installeeLe: string;
};

/** Rien hors du serveur : personne n'y a installé de version. */
export function lireVersion(): VersionEnLigne | undefined {
  const fichier = process.env.VERSION_FICHIER || path.join(/*turbopackIgnore: true*/ process.cwd(), "version.json");
  return existsSync(fichier) ? JSON.parse(readFileSync(fichier, "utf8")) : undefined;
}

/** Les trois nombres de « v1.2.3 ». Rien pour une pré-release ou un autre nom. */
const nombres = (tag: string) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag)?.slice(1).map(Number);

/** Positif si `a` est plus récente que `b`. */
function comparer(a: string, b: string): number {
  const [deA, deB] = [nombres(a), nombres(b)];
  if (!deA || !deB) throw new Error(`Numéro de version illisible : ${a} ou ${b}`);
  return deA[0] - deB[0] || deA[1] - deB[1] || deA[2] - deB[2];
}

type Ratee = { version: string; rateeLe: string };

const lireRatee = () =>
  base().prepare("SELECT version, ratee_le AS rateeLe FROM mise_a_jour_ratee").get() as Ratee | undefined;

export function noterRatee(version: string) {
  base()
    .prepare("INSERT OR REPLACE INTO mise_a_jour_ratee (id, version, ratee_le) VALUES (1, ?, ?)")
    .run(version, maintenant().toISOString());
}

/** La mise à jour qui a échoué, tant que rien d'aussi récent n'a été installé depuis. */
export function miseAJourRatee(): Ratee | undefined {
  const [ratee, enLigne] = [lireRatee(), lireVersion()];
  return ratee && enLigne && comparer(ratee.version, enLigne.derniere) > 0 ? ratee : undefined;
}

async function demander(chemin: string, delai: number): Promise<Response> {
  const reponse = await fetch(depot() + chemin, { signal: AbortSignal.timeout(delai) });
  if (!reponse.ok) throw new Error(`GitHub a répondu ${reponse.status}.`);
  return reponse;
}

async function derniereRelease(): Promise<string | undefined> {
  const reponse = await demander("/releases?per_page=100", MINUTE / 2);
  const releases = (await reponse.json()) as { tag_name: string; draft: boolean; prerelease: boolean }[];
  return releases
    .filter(({ tag_name, draft, prerelease }) => !draft && !prerelease && nombres(tag_name))
    .map(({ tag_name }) => tag_name)
    .sort(comparer)
    .at(-1);
}

/** Un envoi est en cours, en retard, ou prévu trop tôt pour finir une installation avant lui. */
export const envoiProche = () =>
  !!base()
    .prepare("SELECT 1 FROM envois WHERE etat = 'en-cours' OR (etat = 'prevu' AND prevu_le <= ?)")
    .get(new Date(maintenant().getTime() + MARGE).toISOString());

/** La version à installer maintenant, s'il y en a une ; sinon `attente` dit ce qui retient la suivante. */
export async function chercherMiseAJour(): Promise<{ version?: string; attente?: string }> {
  const enLigne = lireVersion();
  if (!enLigne) return { attente: "La version en ligne est inconnue : livrer une fois avec scripts/livrer.sh." };
  const version = await derniereRelease();
  if (!version || comparer(version, enLigne.derniere) <= 0) return {};

  const ratee = lireRatee();
  if (ratee?.version === version && maintenant().getTime() - Date.parse(ratee.rateeLe) < NOUVEL_ESSAI) {
    return { attente: `${version} vient d'échouer : nouvel essai une heure après.` };
  }
  if (envoiProche()) return { attente: `${version} attend : un envoi WhatsApp est en cours ou proche.` };
  return { version };
}

/** Le code d'une version, en archive tar.gz. */
export async function telechargerCode(version: string) {
  const { body } = await demander(`/tarball/refs/tags/${version}`, 10 * MINUTE);
  if (!body) throw new Error("GitHub a donné une archive vide.");
  return body;
}
