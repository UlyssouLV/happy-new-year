import path from "node:path";
import {
  type BinaryNode,
  Browsers,
  DisconnectReason,
  defaultReconnectPolicy,
  initAuthCreds,
  makeWASocket,
  proto,
  type ReconnectContext,
  useSqliteAuthState,
} from "@whiskeysockets/baileys";
import { config } from "../lib/config.ts";
import { texteParti } from "../lib/file-envois.ts";
import { type Accuse, type Annonce, PasParti, type WhatsApp } from "./whatsapp.ts";

/** Sans accusé de réception après ce délai, on ne sait plus si le message est parti. */
const ATTENTE_ACCUSE = 45_000;

/** Muet : le journal de Baileys citerait des numéros et des clés. */
const journal = {
  level: "silent",
  child: () => journal,
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
};

type Session = Awaited<ReturnType<typeof useSqliteAuthState>>;
type Prise = ReturnType<typeof makeWASocket>;

/** Le compte personnel de l'auteur, relié comme un appareil WhatsApp Web (ADR 0001). */
export class Baileys implements WhatsApp {
  private annoncer: (annonce: Annonce) => void = () => {};
  private accuser: (accuse: Accuse) => void = () => {};
  private session?: Session;
  private prise?: Prise;

  async ouvrir(annoncer: (annonce: Annonce) => void, accuser: (accuse: Accuse) => void) {
    this.annoncer = annoncer;
    this.accuser = accuser;
    await this.chargerSession();
    if (this.session!.state.creds.me) this.connecter();
    else annoncer({ etat: "a-relier" });
  }

  async relier() {
    await this.prise?.destroy();
    await this.chargerSession();
    // Une liaison abandonnée à mi-chemin ne laisse rien : on repart d'un compte vierge.
    if (!this.session!.state.creds.me) await this.oublierSession();
    this.connecter();
  }

  async fermer() {
    await this.prise?.destroy();
    this.session?.close();
  }

  /** Dans son propre fichier, hors des sauvegardes : il donne accès au compte. */
  private async chargerSession() {
    this.session?.close();
    this.session = await useSqliteAuthState({ dbPath: path.join(config().dossierDonnees, "whatsapp.sqlite") });
  }

  private async oublierSession() {
    const { creds, keys } = this.session!.state;
    await keys.clear?.();
    for (const cle of Object.keys(creds)) delete (creds as Record<string, unknown>)[cle];
    Object.assign(creds, initAuthCreds());
    await this.session!.saveCreds();
  }

  private connecter() {
    this.annoncer({ etat: "connexion" });
    const prise = makeWASocket({
      auth: this.session!.state,
      autoConnect: false,
      reconnect: (contexte) => this.apresCoupure(prise, contexte),
      browser: Browsers.macOS("Chrome"),
      logger: journal,
      // Se dire en ligne couperait les notifications du téléphone de l'auteur.
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      getMessage: async ({ id }) => {
        const texte = id ? texteParti(id) : undefined;
        return texte ? { extendedTextMessage: { text: texte } } : undefined;
      },
    });
    this.prise = prise;
    const { saveCreds } = this.session!;
    prise.ev.on("creds.update", saveCreds);
    prise.ev.on("connection.update", ({ connection, qr }) => {
      if (this.prise !== prise) return;
      if (qr) this.annoncer({ etat: "connexion", qr });
      else if (connection === "open") this.annoncer({ etat: "connecte" });
      else if (connection) this.annoncer({ etat: "connexion" });
    });
    prise.ev.on("messages.update", (nouvelles) => {
      for (const { key, update } of nouvelles) {
        if (!key.fromMe || !key.id || !update.status) continue;
        const { DELIVERY_ACK, READ } = proto.WebMessageInfo.Status;
        if (update.status >= READ) this.accuser({ id: key.id, stade: "lu" });
        else if (update.status === DELIVERY_ACK) this.accuser({ id: key.id, stade: "distribue" });
      }
    });
    // L'échec est déjà annoncé par apresCoupure.
    prise.connect().catch(() => {});
  }

  /** Baileys décide s'il faut réessayer. Sinon, l'administrateur doit relier de nouveau. */
  private apresCoupure(prise: Prise, contexte: ReconnectContext) {
    const delai = defaultReconnectPolicy(contexte);
    if (delai === false && this.prise === prise) {
      console.error(`WhatsApp est déconnecté (${contexte.statusCode ?? "sans code"}).`);
      const annoncer = () => this.annoncer({ etat: "a-relier" });
      if (contexte.statusCode === DisconnectReason.loggedOut) this.oublierSession().then(annoncer, annoncer);
      else annoncer();
    }
    return delai;
  }

  async envoyer(numero: string, texte: string, id: string) {
    const prise = this.prise!;
    const trouves = await prise.onWhatsApp(numero).catch(() => {
      throw new PasParti("WhatsApp n’a pas répondu avant l’envoi");
    });
    const compte = trouves?.find(({ exists }) => exists);
    if (!compte) throw new PasParti("ce numéro n’a pas WhatsApp");

    const accuse = attendreAccuse(prise, id);
    try {
      await Promise.all([accuse.recu, prise.sendMessage(compte.jid, contenu(texte), { messageId: id })]);
    } finally {
      accuse.oublier();
    }
  }
}

/** Un aperçu écrit ici : Baileys n'ouvre pas le lien, et l'ami n'y lit que ce titre, même écran verrouillé. */
function contenu(texte: string) {
  const lien = /https?:\/\/\S+\/l\/[\w-]+/.exec(texte)?.[0];
  return {
    text: texte,
    linkPreview: lien ? { "canonical-url": lien, "matched-text": lien, title: "Une lettre pour toi" } : null,
  };
}

/** `sendMessage` se termine dès que le message quitte cette machine : seul l'accusé dit que WhatsApp l'a pris. */
function attendreAccuse(prise: Prise, id: string) {
  const evenement = "CB:ack,class:message";
  let oublier = () => {};
  const recu = new Promise<void>((resolve, reject) => {
    const lire = ({ attrs }: BinaryNode) => {
      if (attrs.id !== id) return;
      if (attrs.error) reject(new PasParti(`WhatsApp a refusé le message (${attrs.error})`));
      else resolve();
    };
    const delai = setTimeout(() => reject(new Error("pas d'accusé de réception")), ATTENTE_ACCUSE);
    prise.ws.on(evenement, lire);
    oublier = () => {
      clearTimeout(delai);
      prise.ws.off(evenement, lire);
    };
  });
  return { recu, oublier };
}
