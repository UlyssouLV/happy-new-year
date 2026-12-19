import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FauxElevenLabs } from "./elevenlabs";
import { FauxWhatsApp } from "./whatsapp";

const racine = path.resolve(import.meta.dirname, "..");

export const MOT_DE_PASSE = "un mot de passe de test";
export const AVANT_OUVERTURE = "2026-12-20T09:00:00Z";
/** 25 décembre 2026, 11 h à Paris. */
export const OUVERTURE = "2026-12-25T10:00:00Z";
export const APRES_OUVERTURE = "2026-12-26T09:00:00Z";

/** Un navigateur réduit à ses cookies. */
export class Visiteur {
  private cookies = new Map<string, string>();

  constructor(
    private app: Application,
    private adresse?: string,
  ) {}

  async requete(chemin: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    if (this.cookies.size) {
      headers.set("cookie", [...this.cookies].map(([nom, valeur]) => `${nom}=${valeur}`).join("; "));
    }
    if (this.adresse) headers.set("x-forwarded-for", this.adresse);
    const reponse = await fetch(this.app.url + chemin, { redirect: "manual", ...options, headers });
    for (const cookie of reponse.headers.getSetCookie()) {
      const [paire] = cookie.split(";");
      const egal = paire.indexOf("=");
      this.cookies.set(paire.slice(0, egal), paire.slice(egal + 1));
    }
    return reponse;
  }

  envoyer(methode: string, chemin: string, corps: unknown = {}) {
    return this.requete(chemin, {
      method: methode,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corps),
    });
  }

  async page(chemin: string) {
    const reponse = await this.requete(chemin);
    return { statut: reponse.status, entetes: reponse.headers, html: await reponse.text() };
  }

  connexion(motDePasse = MOT_DE_PASSE) {
    return this.envoyer("POST", "/api/admin/connexion", { motDePasse });
  }
}

/** L'application livrée, avec un dossier de données temporaire et une horloge réglable. */
export class Application {
  url = "";
  readonly elevenlabs = new FauxElevenLabs();
  readonly whatsapp = new FauxWhatsApp();
  private urlElevenLabs = "";
  private urlWhatsApp = "";
  private dossier = mkdtempSync(path.join(tmpdir(), "lettre-"));
  private processus?: ChildProcess;
  private expediteur?: ChildProcess;

  private constructor(private config: Record<string, string>) {}

  static async demarrer(maintenant = AVANT_OUVERTURE, config: Record<string, string> = {}) {
    const app = new Application(config);
    app.regler(maintenant);
    app.urlElevenLabs = await app.elevenlabs.lancer();
    app.urlWhatsApp = await app.whatsapp.lancer();
    await app.lancer();
    return app;
  }

  get horloge() {
    return path.join(this.dossier, "horloge");
  }

  get donnees() {
    return path.join(this.dossier, "donnees");
  }

  regler(maintenant: string) {
    // D'un seul coup : le processus d'envoi lit l'horloge sans cesse et ne doit pas la trouver vide.
    writeFileSync(`${this.horloge}.neuve`, maintenant);
    renameSync(`${this.horloge}.neuve`, this.horloge);
  }

  private get environnement(): NodeJS.ProcessEnv {
    return {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      DOSSIER_DONNEES: this.donnees,
      HORLOGE_FICHIER: this.horloge,
      ADMIN_MOT_DE_PASSE: MOT_DE_PASSE,
      URL_PUBLIQUE: "https://lettre.example",
      ELEVENLABS_URL: this.urlElevenLabs,
      ELEVENLABS_CLE: "cle-de-test",
      ELEVENLABS_VOIX: "voix-de-test",
      ELEVENLABS_MODELE: "modele-de-test",
      FAUX_WHATSAPP: this.urlWhatsApp,
      ...this.config,
    };
  }

  /** Démarre le processus d'envoi, à part de l'application. */
  lancerExpediteur() {
    this.expediteur = spawn(process.execPath, ["tests/expediteur.ts"], {
      cwd: racine,
      stdio: ["ignore", "ignore", "inherit"],
      env: this.environnement,
    });
  }

  /** SIGTERM est un arrêt demandé, comme à une livraison ; SIGKILL, une panne. */
  async arreterExpediteur(signal: NodeJS.Signals = "SIGTERM") {
    const processus = this.expediteur;
    if (!processus || processus.exitCode !== null || processus.signalCode !== null) return;
    const fin = new Promise((resolve) => processus.once("exit", resolve));
    processus.kill(signal);
    await fin;
  }

  async lancer() {
    const processus = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "0"],
      {
        cwd: racine,
        stdio: ["ignore", "pipe", "pipe"],
        env: this.environnement,
      },
    );
    this.processus = processus;
    let sortie = "";
    this.url = await new Promise<string>((resolve, reject) => {
      const lire = (morceau: Buffer) => {
        sortie += morceau;
        const port = /http:\/\/127\.0\.0\.1:(\d+)/.exec(sortie)?.[1];
        if (!port || !/Ready/.test(sortie)) return;
        // « Ready » précède la vérification de la configuration : seule une réponse prouve le démarrage.
        const url = `http://127.0.0.1:${port}`;
        fetch(url).then(
          () => resolve(url),
          () => {}, // l'arrêt du processus donnera la vraie raison
        );
      };
      processus.stdout.on("data", lire);
      processus.stderr.on("data", lire);
      processus.stderr.pipe(process.stderr, { end: false }); // une erreur 500 se lit dans la sortie des tests
      processus.on("exit", (code) => reject(new Error(`L'application s'est arrêtée (${code}) :\n${sortie}`)));
    });
  }

  async arreter() {
    const processus = this.processus;
    if (!processus || processus.exitCode !== null) return;
    const fin = new Promise((resolve) => processus.once("exit", resolve));
    processus.kill();
    await fin;
  }

  async redemarrer() {
    await this.arreter();
    await this.lancer();
  }

  async nettoyer() {
    await this.arreterExpediteur("SIGKILL");
    await this.arreter();
    this.elevenlabs.arreter();
    this.whatsapp.arreter();
    rmSync(this.dossier, { recursive: true, force: true });
  }

  visiteur(adresse?: string) {
    return new Visiteur(this, adresse);
  }

  async administrateur() {
    const admin = this.visiteur();
    const reponse = await admin.connexion();
    if (!reponse.ok) throw new Error(`Connexion refusée : ${reponse.status}`);
    return admin;
  }
}
