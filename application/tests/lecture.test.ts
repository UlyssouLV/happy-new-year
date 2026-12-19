import { type Browser, type BrowserContextOptions, chromium, type Page, webkit } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { Application, AVANT_OUVERTURE, MOT_DE_PASSE, OUVERTURE, type Visiteur } from "./application";
import { sonMuet, voixInventee } from "./elevenlabs";

// La voix inventée dit un caractère par dixième de seconde : cette lettre dure une dizaine de secondes.
const TEXTE = "Chère Camille,\n\nCette année, nous avons ri sous la pluie de Sète.\nÀ très vite, et « joyeux Noël » ! 🎄";
const MOTS = [...TEXTE.matchAll(/\S+/g)].map((mot) => ({ texte: mot[0], debut: mot.index / 10 }));
const motsDits = (instant: number) => MOTS.filter(({ debut }) => debut <= instant).map(({ texte }) => texte);

const TELEPHONE = { viewport: { width: 390, height: 780 }, hasTouch: true };

let navigateur: Browser;
let app: Application;
let admin: Visiteur;
let ami: { id: number; chemin: string };

beforeAll(async () => {
  // NAVIGATEUR=webkit rejoue les mêmes tests dans le moteur de l'iPhone.
  navigateur = await (process.env.NAVIGATEUR === "webkit" ? webkit : chromium).launch();
});
afterAll(() => navigateur.close());

beforeEach(async () => {
  // Une adresse sans HTTPS : le navigateur garde alors le cookie de session.
  app = await Application.demarrer(AVANT_OUVERTURE, { URL_PUBLIQUE: "http://127.0.0.1" });
  app.elevenlabs.repondre = (texte) => ({ corps: voixInventee(texte, sonMuet(texte.length / 10)) });
  admin = await app.administrateur();
  const { id, lien } = await (
    await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" })
  ).json();
  ami = { id, chemin: new URL(lien).pathname };
  await preparer(TEXTE);
});
afterEach(async () => {
  await Promise.all(navigateur.contexts().map((contexte) => contexte.close()));
  await app.nettoyer();
});

/** Écrit la lettre et génère sa voix : il reste à la valider. */
async function preparer(texte: string) {
  await admin.envoyer("PUT", `/api/admin/amis/${ami.id}/lettre`, { texte, revision: 0 });
  expect((await admin.envoyer("POST", `/api/admin/amis/${ami.id}/voix`, { revision: 1 })).status).toBe(200);
}

/** Un visiteur dont les pages notent les pauses que leur propre code demande. */
async function ouvrirContexte(options: BrowserContextOptions) {
  const contexte = await navigateur.newContext(options);
  await contexte.addInitScript(() => {
    const { pause } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.pause = function () {
      this.dataset.pauseDemandee = "oui";
      pause.call(this);
    };
    document.addEventListener("play", ({ target }) => delete (target as HTMLElement).dataset.pauseDemandee, true);
  });
  return contexte;
}

/** La page de l'ami, à l'heure de l'ouverture. `avant` agit sur le navigateur avant le chargement. */
async function ouvrirLien(options: BrowserContextOptions = TELEPHONE, avant?: (page: Page) => Promise<unknown>) {
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision: 2 });
  app.regler(OUVERTURE);
  const page = await (await ouvrirContexte(options)).newPage();
  page.setDefaultTimeout(10_000); // moins que le test : l'échec nomme alors l'attente en cause
  await avant?.(page);
  await page.goto(app.url + ami.chemin);
  return page;
}

const bouton = (page: Page, nom: string) => page.getByRole("button", { name: nom, exact: true });

/** La position de la voix et les mots visibles, relevés au même instant. */
const relever = (page: Page) =>
  page.evaluate(() => {
    const audio = document.querySelector("audio")!;
    const texte = document.querySelector("article")?.innerText ?? "";
    return { instant: audio.currentTime, enPause: audio.paused, mots: texte.match(/\S+/g) ?? [] };
  });

/** Le texte affiché est celui que la voix a dit, à un dixième ou deux près : le temps d'un affichage. */
async function verifierCalage(page: Page, retard = 0.2) {
  const { instant, mots } = await relever(page);
  expect(mots, `à ${instant} s`).toEqual(motsDits(instant).slice(0, mots.length));
  expect(mots.length, `à ${instant} s`).toBeGreaterThanOrEqual(motsDits(instant - retard).length);
  return instant;
}

/**
 * Attend que la voix atteigne un instant. Chromium a déjà mis le son en pause sans aucun toucher, sur une machine
 * chargée (cause inconnue) : on reprend alors comme l'ami le ferait. Une pause demandée par la page fait échouer l'attente.
 */
async function attendreInstant(page: Page, instant: number): Promise<void> {
  const issue = await page.waitForFunction(
    (voulu) => {
      const audio = document.querySelector("audio")!;
      if (audio.currentTime >= voulu) return "atteint";
      return audio.paused && audio.currentTime > 0 && !audio.dataset.pauseDemandee && "coupe";
    },
    instant,
    { polling: 50 }, // et non à chaque dessin : un des tests gèle les dessins
  );
  if ((await issue.jsonValue()) === "atteint") return;
  console.warn(`Son mis en pause par le navigateur avant ${instant} s : on touche « Reprendre ».`);
  await bouton(page, "Reprendre").click();
  return attendreInstant(page, instant);
}
const placer = (page: Page, instant: number) =>
  page.evaluate(async (voulu) => {
    const audio = document.querySelector("audio")!;
    const fait = new Promise((resolve) => audio.addEventListener("seeked", resolve, { once: true }));
    audio.currentTime = voulu;
    await fait;
    await new Promise((resolve) => setTimeout(resolve, 50)); // le temps d'un affichage
  }, instant);

const texteComplet = async (page: Page) => (await page.getByRole("article").innerText()).match(/\S+/g);

test("rien ne se lance avant le toucher, puis le texte s'écrit avec la voix jusqu'à la fin", async () => {
  const page = await ouvrirLien();
  await page.waitForFunction(() => document.querySelector("audio")!.readyState >= 1);
  expect(await relever(page)).toEqual({ instant: 0, enPause: true, mots: [] });
  expect(await page.locator("main").innerText()).not.toContain("Camille");

  await bouton(page, "Ouvrir ma lettre").click();
  for (const instant of [0.5, 2, 4]) {
    await attendreInstant(page, instant);
    await verifierCalage(page);
  }

  await placer(page, TEXTE.length / 10 - 0.5);
  await bouton(page, "Revoir depuis le début").waitFor();
  expect(await texteComplet(page)).toEqual(MOTS.map(({ texte }) => texte));

  await bouton(page, "Revoir depuis le début").click();
  await bouton(page, "Mettre en pause").waitFor();
  expect(await verifierCalage(page)).toBeLessThan(2);
});

test("après une pause ou un retour en arrière, le texte est toujours calé sur la voix", async () => {
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 2);
  await bouton(page, "Mettre en pause").click();
  await bouton(page, "Reprendre").waitFor();
  const pause = await relever(page);
  expect(pause.enPause).toBe(true);
  await page.waitForTimeout(600);
  expect(await relever(page)).toEqual(pause);
  await verifierCalage(page);

  await placer(page, 6);
  expect((await relever(page)).mots).toEqual(motsDits(6));
  await placer(page, 1);
  expect((await relever(page)).mots).toEqual(motsDits(1));

  await bouton(page, "Reprendre").click();
  await attendreInstant(page, 2);
  await verifierCalage(page);
});

test("au retour d'une autre application, qui gèle l'affichage ou coupe la voix, le texte est calé", async () => {
  // En arrière-plan, un navigateur ne dessine plus : il garde les dessins demandés pour le retour.
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.addInitScript(() => {
      const dessiner = window.requestAnimationFrame.bind(window);
      let retenus: FrameRequestCallback[] | undefined;
      window.requestAnimationFrame = (dessin) => (retenus ? retenus.push(dessin) : dessiner(dessin));
      window.addEventListener("test:depart", () => (retenus = []));
      window.addEventListener("test:retour", () => {
        const aDessiner = retenus ?? [];
        retenus = undefined;
        aDessiner.forEach(dessiner);
      });
    }),
  );
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 1);
  await page.evaluate(() => window.dispatchEvent(new Event("test:depart")));
  await attendreInstant(page, 4);
  await page.evaluate(() => window.dispatchEvent(new Event("test:retour")));
  await page.waitForTimeout(100);
  await verifierCalage(page);

  // Un appel : le téléphone met la voix en pause sans passer par la page.
  await page.evaluate(() => document.querySelector("audio")!.pause());
  await bouton(page, "Reprendre").click();
  await attendreInstant(page, 5);
  await verifierCalage(page);
});

test("tant que la voix n'est pas arrivée, la lettre se prépare ; elle démarre ensuite", async () => {
  let livrer = () => {};
  const livraison = new Promise<void>((resolve) => (livrer = resolve));
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.route("**/voix?*", async (route) => {
      await livraison;
      await route.continue();
    }),
  );
  await bouton(page, "Ouvrir ma lettre").click();
  await page.getByText("Ta lettre se prépare").waitFor();
  expect((await relever(page)).mots).toEqual([]);
  livrer();
  // Un navigateur strict peut redemander un toucher après l'attente : le bouton est alors revenu.
  await bouton(page, "Mettre en pause").or(bouton(page, "Ouvrir ma lettre")).waitFor();
  if (await bouton(page, "Ouvrir ma lettre").isVisible()) await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 1);
  await verifierCalage(page);
});

test("si la voix n'arrive pas, l'ami peut lire le texte ou réessayer", async () => {
  const page = await ouvrirLien(TELEPHONE, (page) => page.route("**/voix?*", (route) => route.abort()));
  await bouton(page, "Ouvrir ma lettre").click();
  await page.getByText("La voix n’arrive pas").waitFor();
  await bouton(page, "Lire le texte").click();
  expect(await texteComplet(page)).toEqual(MOTS.map(({ texte }) => texte));

  await bouton(page, "Écouter la lettre").click();
  await page.getByText("La voix n’arrive pas").waitFor();
  await page.unroute("**/voix?*");
  await bouton(page, "Réessayer").click();
  await attendreInstant(page, 1);
  await verifierCalage(page);
});

test("un son illisible est annoncé comme un échec, pas comme une attente", async () => {
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.route("**/voix?*", (route) => route.fulfill({ contentType: "audio/mpeg", body: "pas un son" })),
  );
  await bouton(page, "Ouvrir ma lettre").click();
  await page.getByText("La voix n’arrive pas").waitFor();
});

/** Toute la page avant le toucher, sauf l'adresse du son, propre à chaque visite. */
const accueil = async (page: Page) => (await page.locator("main").innerHTML()).replace(/ ?src="[^"]*"/, "");

test("avant l'ouverture, l'aperçu de l'administrateur montre la page de l'ami", async () => {
  const contexte = await ouvrirContexte(TELEPHONE);
  const page = await contexte.newPage();
  await page.goto(`${app.url}/admin/connexion`);
  await page.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
  await bouton(page, "Se connecter").click();
  await page.waitForURL("**/admin");
  await page.goto(`${app.url}/admin/amis/${ami.id}`);
  const [apercu] = await Promise.all([
    contexte.waitForEvent("page"),
    page.getByRole("link", { name: "Voir l’aperçu" }).click(),
  ]);
  const accueilApercu = await accueil(apercu);
  await bouton(apercu, "Ouvrir ma lettre").click();
  await attendreInstant(apercu, 2);
  await verifierCalage(apercu);

  expect(await accueil(await ouvrirLien())).toBe(accueilApercu);
});

test("sans voix à jour, l'aperçu dit ce qui manque au lieu de jouer un autre texte", async () => {
  await admin.envoyer("PUT", `/api/admin/amis/${ami.id}/lettre`, { texte: "Un texte repris", revision: 2 });
  const { statut, html } = await admin.page(`/admin/amis/${ami.id}/apercu`);
  expect(statut).toBe(200);
  expect(html).toContain("Génère la voix");
  expect(html).not.toContain("Ouvrir ma lettre");
});

test("la page reste lisible sur petit téléphone et sur ordinateur, et suit le texte qui s'écrit", async () => {
  await admin.envoyer("PUT", `/api/admin/amis/${ami.id}/lettre`, {
    texte: "Une longue lettre, avec bien des souvenirs.\n\n".repeat(12),
    revision: 2,
  });
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/voix`, { revision: 3 });
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision: 4 });
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [1280, 800],
  ]) {
    const taille = `${width} × ${height}`;
    const page = await ouvrirLien({ viewport: { width, height } });
    const dansEcran = async (nom: string) => {
      const cadre = (await bouton(page, nom).boundingBox())!;
      expect(cadre.x, taille).toBeGreaterThanOrEqual(0);
      expect(cadre.x + cadre.width, taille).toBeLessThanOrEqual(width);
      expect(cadre.y + cadre.height, taille).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), taille).toBeLessThanOrEqual(width);
    };
    await dansEcran("Ouvrir ma lettre");
    await bouton(page, "Ouvrir ma lettre").click();
    await bouton(page, "Mettre en pause").click();
    await dansEcran("Reprendre");

    await placer(page, 40);
    // Le dernier mot dit est dans la partie visible de la feuille, une fois le défilement fini.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const article = document.querySelector("article")!;
            const dits = [...article.querySelectorAll("span")].filter(
              (mot) => getComputedStyle(mot).visibility === "visible",
            );
            const dernier = dits.at(-1)!.getBoundingClientRect();
            const feuille = article.getBoundingClientRect();
            return dernier.top >= feuille.top && dernier.bottom <= feuille.bottom;
          }),
        { message: taille },
      )
      .toBe(true);
    expect(
      await page.getByRole("article").evaluate((article) => parseFloat(getComputedStyle(article).fontSize)),
      taille,
    ).toBeGreaterThanOrEqual(18);
  }
});

test("« réduire les animations » retire la neige et les fondus", async () => {
  const animations = async (reducedMotion: "reduce" | "no-preference") => {
    const page = await ouvrirLien({ ...TELEPHONE, reducedMotion });
    await bouton(page, "Ouvrir ma lettre").click();
    await attendreInstant(page, 0.5);
    const fondu = await page
      .locator("article span")
      .first()
      .evaluate((mot) => parseFloat(getComputedStyle(mot).transitionDuration));
    const neige = await page.evaluate(
      () => document.getAnimations().filter((a) => a instanceof CSSAnimation && a.playState === "running").length,
    );
    await verifierCalage(page);
    return { neige: neige > 0, fondu: fondu > 0 };
  };
  expect(await animations("no-preference")).toEqual({ neige: true, fondu: true });
  expect(await animations("reduce")).toEqual({ neige: false, fondu: false });
});
