import { execFileSync, spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const racine = path.resolve(import.meta.dirname, "..");
const DEPOT = "/repos/UlyssouLV/happy-new-year";

type Release = { tag_name: string; draft: boolean; prerelease: boolean };

/**
 * Docker réduit à ce que les scripts en attendent. Une image est un fichier : le `version.json` qu'elle contient.
 * `up` met en ligne celle de l'application, et une commande de l'application se lance pour de vrai.
 */
const DOCKER = `#!/bin/bash
set -e
echo "$*" >> "$BANC/journal"
panne() { grep -qx "$1" "$BANC/pannes" 2>/dev/null; }
images=$BANC/images
case "$1 $2" in
  "compose build")
    if panne construction; then exit 1; fi
    if [ -e "$BANC/fin-construction" ]; then cp "$BANC/fin-construction" "$HORLOGE_FICHIER"; fi
    cp application/version.json $images/happy-new-year-application
    cp application/version.json $images/happy-new-year-expediteur ;;
  "compose up")
    cp $images/happy-new-year-application "$BANC/en-ligne.json"
    if panne demarrage && ! cmp -s "$BANC/en-ligne.json" $images/happy-new-year-application:precedente; then exit 1; fi ;;
  "compose run" | "compose exec")
    if [ "$3 $4" = "-T caddy" ]; then exit 0; fi
    while [ "$1" != application ]; do shift; done
    shift
    cd "$APPLICATION"
    exec "$@" ;;
  "image inspect") [ -e "$images/$3" ] ;;
  "image tag") cp "$images/$3" "$images/$4" ;;
esac
`;

/** Le serveur est cette machine, et son dossier d'installation, celui du test. */
const SSH = `#!/bin/bash
eval "\${3//\\/opt\\/happy-new-year/$BANC}"
`;
const INCUS = `#!/bin/bash
shift 3
exec "$@"
`;

/** Le conteneur du serveur : les vrais scripts d'`infra/`, avec GitHub, Docker et systemd remplacés. */
export class Serveur {
  /** La liste des Releases que GitHub donne. */
  releases: Release[] = [];
  /** GitHub donne la liste mais pas le code. */
  sansCode = false;
  private readonly dossier = mkdtempSync(path.join(tmpdir(), "serveur-"));
  private url = "";
  private readonly github: Server;

  constructor() {
    this.github = createServer((requete, reponse) => {
      if (requete.headers.authorization) return void reponse.writeHead(400).end();
      if (requete.url!.startsWith(`${DEPOT}/releases`)) return void reponse.end(JSON.stringify(this.releases));
      const tag = requete.url!.split(`${DEPOT}/tarball/refs/tags/`)[1];
      if (!tag || this.sansCode) return void reponse.writeHead(404).end();
      reponse.end(this.archive(tag));
    });
    for (const nom of ["images", "outils"]) mkdirSync(path.join(this.dossier, nom));
    const outils = { docker: DOCKER, flock: "#!/bin/bash\n", systemctl: "#!/bin/bash\n", install: "#!/bin/bash\n", ssh: SSH, incus: INCUS };
    for (const [nom, contenu] of Object.entries(outils)) {
      writeFileSync(path.join(this.dossier, "outils", nom), contenu);
      chmodSync(path.join(this.dossier, "outils", nom), 0o755);
    }
  }

  async lancer() {
    await new Promise<void>((pret) => this.github.listen(0, "127.0.0.1", pret));
    this.url = `http://127.0.0.1:${(this.github.address() as AddressInfo).port}`;
    return this;
  }

  /** À donner à l'application : ce que son image et son environnement disent en production. */
  get config() {
    return { GITHUB_URL: this.url, VERSION_FICHIER: path.join(this.dossier, "en-ligne.json") };
  }

  publier(tag: string, { draft = false, prerelease = false } = {}) {
    this.releases.unshift({ tag_name: tag, draft, prerelease });
  }

  /** Ce que contient le code d'une version. Le numéro est dans `application/marque`. */
  private deposer(dossier: string, tag: string) {
    mkdirSync(path.join(dossier, "application"), { recursive: true });
    writeFileSync(path.join(dossier, "application", "marque"), tag);
    writeFileSync(path.join(dossier, "README.md"), "Ne va pas sur le serveur.");
    cpSync(path.join(racine, "..", "infra"), path.join(dossier, "infra"), { recursive: true });
    for (const nom of ["compose.yaml", "compose.production.yaml"]) writeFileSync(path.join(dossier, nom), tag);
  }

  private archive(tag: string) {
    const travail = mkdtempSync(path.join(this.dossier, "archive-"));
    this.deposer(path.join(travail, "UlyssouLV-happy-new-year-dc49428"), tag);
    return execFileSync("/usr/bin/tar", ["-czf", "-", "-C", travail, "UlyssouLV-happy-new-year-dc49428"]);
  }

  private executer(environnement: NodeJS.ProcessEnv, script: string, ...arguments_: string[]) {
    const processus = spawn("/bin/bash", [path.join(this.dossier, script), ...arguments_], {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...environnement,
        PATH: `${path.join(this.dossier, "outils")}:${path.dirname(process.execPath)}:${process.env.PATH}`,
        BANC: this.dossier,
        APPLICATION: racine,
      },
    });
    let sortie = "";
    processus.stdout.on("data", (morceau) => (sortie += morceau));
    processus.stderr.on("data", (morceau) => (sortie += morceau));
    return new Promise<{ code: number | null; sortie: string }>((fin) =>
      processus.on("close", (code) => fin({ code, sortie })),
    );
  }

  /** Ce que fait scripts/livrer.sh une fois le code arrivé. */
  livrer(environnement: NodeJS.ProcessEnv, version: string, derniere = version) {
    mkdirSync(path.join(this.dossier, "code"), { recursive: true });
    writeFileSync(path.join(this.dossier, "code", ".env"), "secret du serveur");
    rmSync(path.join(this.dossier, "arrivee"), { recursive: true, force: true });
    this.deposer(path.join(this.dossier, "arrivee"), version);
    return this.executer(environnement, "arrivee/infra/installer.sh", version, derniere);
  }

  /** Un dépôt git à une version, d'où lancer le vrai scripts/livrer.sh. */
  preparerDepot(tag: string) {
    const depot = path.join(this.dossier, "depot");
    this.deposer(depot, tag);
    cpSync(path.join(racine, "..", "scripts", "livrer.sh"), path.join(depot, "scripts", "livrer.sh"));
    writeFileSync(path.join(depot, ".gitignore"), ".env.livraison\n");
    writeFileSync(path.join(depot, ".env.livraison"), "SERVEUR=serveur\nCONTENEUR=conteneur\n");
    const git = (...arguments_: string[]) =>
      execFileSync("/usr/bin/git", ["-c", "user.name=Test", "-c", "user.email=test@example.org", ...arguments_], { cwd: depot, stdio: "pipe" });
    git("init");
    git("add", ".");
    git("-c", "commit.gpgsign=false", "commit", "-m", tag);
    return { git, livrer: (environnement: NodeJS.ProcessEnv) => this.executer(environnement, "depot/scripts/livrer.sh") };
  }

  /** Un passage de la minuterie. */
  passer = (environnement: NodeJS.ProcessEnv) => this.executer(environnement, "code/infra/mettre-a-jour.sh");

  enPanne(...pannes: ("construction" | "demarrage")[]) {
    writeFileSync(path.join(this.dossier, "pannes"), pannes.map((panne) => `${panne}\n`).join(""));
  }

  /** L'heure qu'il sera quand la prochaine construction finira. */
  finirConstructionA(heure: string) {
    writeFileSync(path.join(this.dossier, "fin-construction"), heure);
  }

  lire = (nom: string) => readFileSync(path.join(this.dossier, nom), "utf8");
  existe = (nom: string) => existsSync(path.join(this.dossier, nom));

  /** La version dont le code est en place, et le nombre de constructions faites jusqu'ici. */
  get code() {
    return this.lire("code/application/marque");
  }
  get constructions() {
    return this.compter("compose build");
  }
  /** Le nombre de fois où une version a été mise en ligne : chacune redémarre le processus d'envoi. */
  get misesEnLigne() {
    return this.compter("compose up");
  }
  private compter(commande: string) {
    return this.lire("journal").split("\n").filter((ligne) => ligne.startsWith(commande)).length;
  }

  arreter() {
    this.github.closeAllConnections();
    this.github.close();
    rmSync(this.dossier, { recursive: true, force: true });
  }
}
