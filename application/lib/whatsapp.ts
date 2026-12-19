import QRCode from "qrcode";
import { Refus } from "./api";
import { base } from "./base";
import { maintenant } from "./horloge";

/** Le processus d'envoi donne signe de vie toutes les quelques secondes ; au-delà, il est arrêté. */
const SILENCE = 20_000;

/** Où en est la liaison. `muet` : le processus d'envoi ne répond pas, rien ne partira. */
export type EtatWhatsApp = "muet" | "a-relier" | "connexion" | "connecte";

export async function lireWhatsApp(): Promise<{ etat: EtatWhatsApp; qr?: string }> {
  const { etat, qr, vu_le, liaison_demandee } = base().prepare("SELECT * FROM whatsapp").get() as {
    etat: EtatWhatsApp;
    qr: string | null;
    vu_le: string | null;
    liaison_demandee: number;
  };
  if (!vu_le || maintenant().getTime() - Date.parse(vu_le) > SILENCE) return { etat: "muet" };
  if (liaison_demandee) return { etat: "connexion" };
  return { etat, qr: qr ? await QRCode.toDataURL(qr, { margin: 4, width: 320 }) : undefined };
}

/** Demande un QR code au processus d'envoi, qui tient seul la session. */
export async function demanderLiaison() {
  const { etat } = await lireWhatsApp();
  if (etat === "muet") throw new Refus(503, "muet", "Le processus d’envoi ne répond pas.");
  if (etat !== "a-relier") throw new Refus(409, "liaison", "WhatsApp est déjà relié, ou en train de l’être.");
  base().prepare("UPDATE whatsapp SET liaison_demandee = 1").run();
}
