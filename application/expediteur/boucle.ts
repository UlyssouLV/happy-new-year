import { setTimeout as attendre } from "node:timers/promises";
import { base } from "../lib/base.ts";
import { marquerInterrompus, noterSort, prendreEnvoi, retenirNonValides } from "../lib/file-envois.ts";
import { maintenant } from "../lib/horloge.ts";
import { type Annonce, PasParti, type WhatsApp } from "./whatsapp.ts";

const TOUR = 200;
const SIGNE_DE_VIE = 5000;

/** WhatsApp reconnaît les messages de son application Web à ce préfixe. */
const nouvelId = () => `3EB0${crypto.randomUUID().replaceAll("-", "").slice(0, 18).toUpperCase()}`;

/** Tient la session WhatsApp et envoie les messages, un par un, jusqu'à ce qu'on demande l'arrêt. */
export async function lancer(whatsapp: WhatsApp) {
  let connecte = false;
  let arret = false;
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => (arret = true));

  marquerInterrompus();
  base().prepare("UPDATE whatsapp SET liaison_demandee = 0, qr = NULL").run();

  const donnerSigneDeVie = () =>
    base().prepare("UPDATE whatsapp SET vu_le = ?").run(maintenant().toISOString());

  await whatsapp.ouvrir(({ etat, qr }: Annonce) => {
    connecte = etat === "connecte";
    base()
      .prepare("UPDATE whatsapp SET etat = ?, qr = ? WHERE etat <> ? OR qr IS NOT ?")
      .run(etat, qr ?? null, etat, qr ?? null);
  });
  donnerSigneDeVie();
  // À part de la boucle : un envoi qui attend sa réponse ne fait pas passer le processus pour arrêté.
  const pouls = setInterval(donnerSigneDeVie, SIGNE_DE_VIE);

  while (!arret) {
    if (base().prepare("UPDATE whatsapp SET liaison_demandee = 0 WHERE liaison_demandee = 1").run().changes) {
      await whatsapp.relier();
    }
    retenirNonValides();
    if (connecte) await envoyerProchain(whatsapp);
    await attendre(TOUR);
  }

  clearInterval(pouls);
  await whatsapp.fermer();
  base().close();
}

async function envoyerProchain(whatsapp: WhatsApp) {
  const id = nouvelId();
  const depart = prendreEnvoi(id);
  if (!depart) return;
  try {
    await whatsapp.envoyer(depart.numero, depart.texte, id);
    noterSort(depart.amiId, "envoye");
  } catch (erreur) {
    const { message } = erreur as Error;
    // Ni nom ni numéro dans le journal.
    console.error(`Envoi de l'ami ${depart.amiId} : ${message}`);
    if (erreur instanceof PasParti) noterSort(depart.amiId, "echec", message);
    else noterSort(depart.amiId, "incertain");
  }
}
