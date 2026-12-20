import QRCode from "qrcode";
import { type Ami, trouverAmi } from "./amis";
import { Refus } from "./api";
import { base } from "./base";
import type { Suspension } from "./file-envois";
import { maintenant } from "./horloge";

/** Le processus d'envoi donne signe de vie toutes les quelques secondes ; au-delà, il est arrêté. */
const SILENCE = 20_000;

/** Une coupure plus courte se répare souvent seule : elle ne mérite pas d'alerte. */
const COUPURE = 60_000;

/** Où en est la liaison. `muet` : le processus d'envoi ne répond pas, rien ne partira. */
export type EtatWhatsApp = "muet" | "a-relier" | "connexion" | "connecte";

type Ligne = {
  etat: EtatWhatsApp;
  qr: string | null;
  vu_le: string | null;
  liaison_demandee: number;
  suspension: Suspension | null;
  suspension_ami_id: number | null;
  relie: number;
  depuis: string | null;
};

const lire = () => base().prepare("SELECT * FROM whatsapp").get() as Ligne;
const plusVieuxQue = (instant: string | null, duree: number) =>
  !instant || maintenant().getTime() - Date.parse(instant) > duree;

export const processusMuet = () => plusVieuxQue(lire().vu_le, SILENCE);

export async function lireWhatsApp(): Promise<{ etat: EtatWhatsApp; qr?: string }> {
  const { etat, qr, liaison_demandee } = lire();
  if (processusMuet()) return { etat: "muet" };
  if (liaison_demandee) return { etat: "connexion" };
  return { etat, qr: qr ? await QRCode.toDataURL(qr, { margin: 4, width: 320 }) : undefined };
}

/** Tout ce qui empêche les messages de partir. Vide : la file avance. */
export type Alertes = {
  /** Attend le geste « Reprendre la file ». `ami` est celui dont l'envoi a mal fini, s'il est encore dans la liste. */
  suspension?: { cause: Suspension; ami?: Pick<Ami, "id" | "prenom" | "etatEnvoi" | "raisonEnvoi"> };
  whatsapp?: "muet" | "a-relier" | "coupe";
};

export function lireAlertes(): Alertes {
  const { etat, suspension, suspension_ami_id, relie, depuis, liaison_demandee } = lire();
  const alertes: Alertes = {};
  if (suspension) {
    const ami = suspension_ami_id === null ? undefined : trouverAmi(suspension_ami_id);
    alertes.suspension = {
      cause: suspension,
      ami: ami && { id: ami.id, prenom: ami.prenom, etatEnvoi: ami.etatEnvoi, raisonEnvoi: ami.raisonEnvoi },
    };
  }
  if (processusMuet()) alertes.whatsapp = "muet";
  else if (etat === "a-relier" && !liaison_demandee) alertes.whatsapp = "a-relier";
  else if (etat === "connexion" && relie && plusVieuxQue(depuis, COUPURE)) alertes.whatsapp = "coupe";
  return alertes;
}

/** Demande un QR code au processus d'envoi, qui tient seul la session. */
export async function demanderLiaison() {
  const { etat } = await lireWhatsApp();
  if (etat === "muet") throw new Refus(503, "muet", "Le processus d’envoi ne répond pas.");
  if (etat !== "a-relier") throw new Refus(409, "liaison", "WhatsApp est déjà relié, ou en train de l’être.");
  base().prepare("UPDATE whatsapp SET liaison_demandee = 1").run();
}
