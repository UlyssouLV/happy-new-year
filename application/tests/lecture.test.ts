import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { type Browser, type BrowserContextOptions, chromium, type Page, webkit } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, onTestFinished, test } from "vitest";
import { Application, AVANT_OUVERTURE, MOT_DE_PASSE, OUVERTURE, type Visiteur } from "./application";
import { sonMuet, voixInventee } from "./elevenlabs";
import { Connexion } from "./connexion";
import { HEIC, photo } from "./photos";
import { video } from "./videos";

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
async function ouvrirContexte(options: BrowserContextOptions, creer = () => navigateur.newContext(options)) {
  const contexte = await creer();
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

test("tant que la voix n'est pas arrivée, rien ne se touche ; la lettre s'ouvre ensuite", async () => {
  let livrer = () => {};
  const livraison = new Promise<void>((resolve) => (livrer = resolve));
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.route("**/voix?*", async (route) => {
      await livraison;
      await route.continue();
    }),
  );
  await page.getByText("Ta lettre arrive…").waitFor();
  await page.waitForTimeout(500);
  expect(await page.getByRole("button").count()).toBe(0);
  expect((await relever(page)).mots).toEqual([]);
  livrer();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 1);
  await verifierCalage(page);
});

test("si la voix n'arrive pas, l'ami peut lire le texte ou réessayer", async () => {
  const page = await ouvrirLien(TELEPHONE, (page) => page.route("**/voix?*", (route) => route.abort()));
  await page.getByText("La voix n’arrive pas").waitFor();
  await bouton(page, "Lire le texte").click();
  expect(await texteComplet(page)).toEqual(MOTS.map(({ texte }) => texte));

  await bouton(page, "Écouter la lettre").click();
  await page.getByText("La voix n’arrive pas").waitFor();
  await page.unroute("**/voix?*");
  await bouton(page, "Réessayer").click();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 1);
  await verifierCalage(page);
});

test("un son illisible est annoncé comme un échec, pas comme une attente", async () => {
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.route("**/voix?*", (route) => route.fulfill({ contentType: "audio/mpeg", body: "pas un son" })),
  );
  await page.getByText("La voix n’arrive pas").waitFor();
});

/** Toute la page avant le toucher, sauf l'adresse du son, propre à chaque visite. */
const accueil = async (page: Page) => {
  await bouton(page, "Ouvrir ma lettre").waitFor();
  return (await page.locator("main").innerHTML()).replace(/ ?src="[^"]*"/, "");
};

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
    const consigne = (await page.getByText("Mets le son").boundingBox())!;
    expect(consigne.y + consigne.height, taille).toBeLessThanOrEqual(height);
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

/** Ancre une image sur chaque mot cité, dans l'ordre du texte. Chacune a sa largeur, qui la reconnaît à l'écran. */
async function ancrer(...mots: string[]) {
  let revision = 2;
  let images: { fichier: string }[] = [];
  for (const [rang, mot] of mots.entries()) {
    const reponse = await admin.requete(
      `/api/admin/amis/${ami.id}/images?position=${TEXTE.indexOf(mot)}&revision=${revision}`,
      {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: new Uint8Array(await photo("jpeg", { largeur: 300 + 100 * rang })),
      },
    );
    expect(reponse.status).toBe(200);
    ({ revision, images } = await reponse.json());
  }
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision });
  return images.map(({ fichier }, rang) => ({ fichier, largeur: 300 + 100 * rang }));
}

/** La largeur de l'image au premier plan de la fenêtre, une fois son fondu fini. `null` : la vue sur la nuit. */
const imageVue = (page: Page) =>
  page.evaluate(async () => {
    const cadre = document.querySelector(".vitre")!.getBoundingClientRect();
    const transitions = document.getAnimations().filter((a) => a instanceof CSSTransition);
    await Promise.all(transitions.map((a) => a.finished.catch(() => {})));
    const vue = document.elementsFromPoint(cadre.x + cadre.width / 2, cadre.y + cadre.height / 2);
    const image = vue.find((e) => e instanceof HTMLImageElement && getComputedStyle(e).opacity === "1");
    return image instanceof HTMLImageElement && image.naturalWidth > 0 ? image.naturalWidth : null;
  });

test("chaque image apparaît à l'instant de son mot, reste jusqu'à la suivante, et suit un retour en arrière", async () => {
  const [{ largeur: ri }, { largeur: sete }] = await ancrer("ri", "Sète");
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").click();
  await bouton(page, "Mettre en pause").click();

  const instantDe = (mot: string) => TEXTE.indexOf(mot) / 10;
  for (const [instant, attendue] of [
    [instantDe("ri") - 0.1, null],
    [instantDe("ri") + 0.05, ri],
    [instantDe("Sète") - 0.1, ri],
    [instantDe("Sète") + 0.05, sete],
    [instantDe("Noël"), sete],
    [instantDe("ri") + 0.05, ri], // en arrière
    [1, null],
  ] as const) {
    await placer(page, instant);
    expect(await imageVue(page), `à ${instant} s`).toBe(attendue);
  }

  await placer(page, instantDe("ri") - 0.5);
  await bouton(page, "Reprendre").click();
  await attendreInstant(page, instantDe("ri") + 0.1);
  expect(await imageVue(page)).toBe(ri);
});

test("les images arrivent avant la lecture, puis se passent du réseau jusqu'au texte complet", async () => {
  const images = await ancrer("ri", "Sète");
  let livrer = () => {};
  const livraison = new Promise<void>((resolve) => (livrer = resolve));
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.route(`**/images/${images[1].fichier}`, async (route) => {
      await livraison;
      await route.continue();
    }),
  );
  await page.getByText("Ta lettre arrive…").waitFor();
  await page.waitForTimeout(500);
  expect(await page.getByRole("button").count()).toBe(0);
  livrer();
  await bouton(page, "Ouvrir ma lettre").click();
  await bouton(page, "Mettre en pause").click();

  await page.context().setOffline(true);
  await placer(page, TEXTE.indexOf("Sète") / 10 + 0.05);
  expect(await imageVue(page)).toBe(images[1].largeur);

  await bouton(page, "Reprendre").click();
  await placer(page, TEXTE.length / 10 - 0.3);
  await bouton(page, "Revoir depuis le début").waitFor();
  await page.waitForTimeout(200);
  const completes = await page.locator("article img").evaluateAll((images) =>
    (images as HTMLImageElement[]).map(({ naturalWidth }) => naturalWidth),
  );
  expect(completes).toEqual(images.map(({ largeur }) => largeur));
  expect(await texteComplet(page)).toEqual(MOTS.map(({ texte }) => texte));
});

test("une image qui n'arrive pas n'empêche pas d'écouter la lettre", async () => {
  await ancrer("ri");
  const page = await ouvrirLien(TELEPHONE, (page) => page.route("**/images/*", (route) => route.fulfill({ status: 404 })));
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 1);
  await placer(page, TEXTE.indexOf("ri") / 10 + 0.05);
  expect(await imageVue(page)).toBe(null);
  await verifierCalage(page);
});

test("« réduire les animations » montre l'image sans zoom ni fondu", async () => {
  const [{ largeur: ri }] = await ancrer("ri");
  const apparition = async (reducedMotion: "reduce" | "no-preference") => {
    const page = await ouvrirLien({ ...TELEPHONE, reducedMotion });
    await bouton(page, "Ouvrir ma lettre").click();
    await bouton(page, "Mettre en pause").click();
    const image = page.locator(".vitre img");
    const zoomAvant = await image.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
    const fondu = await page.evaluate(async (instant) => {
      const audio = document.querySelector("audio")!;
      const proprietes = new Set<string>();
      document.addEventListener("transitionrun", (e) => e.target instanceof HTMLImageElement && proprietes.add(e.propertyName));
      audio.currentTime = instant;
      await new Promise((resolve) => setTimeout(resolve, 300));
      return [...proprietes].sort();
    }, TEXTE.indexOf("ri") / 10 + 0.05);
    expect(await imageVue(page)).toBe(ri);
    return { zoom: zoomAvant !== 1, fondu };
  };
  expect(await apparition("no-preference")).toEqual({ zoom: true, fondu: ["opacity", "transform"] });
  expect(await apparition("reduce")).toEqual({ zoom: false, fondu: [] });
});

test("sur un téléphone couché, l'image reste visible à côté du texte", async () => {
  const [{ largeur: ri }] = await ancrer("ri");
  const page = await ouvrirLien({ viewport: { width: 568, height: 320 } });
  await bouton(page, "Ouvrir ma lettre").click();
  await bouton(page, "Mettre en pause").click();
  await placer(page, TEXTE.indexOf("ri") / 10 + 0.05);
  expect(await imageVue(page)).toBe(ri);
  for (const cadre of [await page.locator(".vitre").boundingBox(), await page.getByRole("article").boundingBox()]) {
    expect(cadre!.width).toBeGreaterThan(150);
    expect(cadre!.height).toBeGreaterThan(150);
    expect(cadre!.y + cadre!.height).toBeLessThanOrEqual(320);
  }
});

/** Pose une pause après chaque mot cité. Rend la révision, pour la validation. */
async function poserPauses(pauses: [mot: string, duree: number][], revision = 2) {
  for (const [mot, duree] of pauses) {
    const position = TEXTE.indexOf(mot);
    const reponse = await admin.envoyer("POST", `/api/admin/amis/${ami.id}/pauses`, { position, duree, revision });
    expect(reponse.status).toBe(200);
    ({ revision } = await reponse.json());
  }
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision });
}
const finDe = (mot: string) => (TEXTE.indexOf(mot) + mot.length) / 10;
const jusquA = (mot: string) => motsDits(TEXTE.indexOf(mot) / 10);

/** Attend le silence qui suit un mot : la voix, arrêtée par la page, est à la fin de ce mot. */
async function attendreSilence(page: Page, mot: string) {
  await page.waitForFunction(
    (fin) => {
      const audio = document.querySelector("audio")!;
      return audio.paused && audio.dataset.pauseDemandee && Math.abs(audio.currentTime - fin) < 0.05;
    },
    finDe(mot),
    { polling: 20 },
  );
}
/** Le silence tient : ni la voix ni le texte n'avancent pendant ce temps. */
async function verifierSilence(page: Page, mot: string, duree: number) {
  for (let ecoule = 0; ecoule < duree; ecoule += 200) {
    const { instant, enPause, mots } = await relever(page);
    expect(enPause).toBe(true);
    expect(instant).toBeCloseTo(finDe(mot), 1);
    expect(mots).toEqual(jusquA(mot));
    await page.waitForTimeout(200);
  }
}
/** Les arrêts et les reprises de la voix, datés par la page. */
const noterVoix = (page: Page) =>
  page.addInitScript(() => {
    const notes: { type: string; quand: number }[] = [];
    Object.assign(window, { notes });
    for (const type of ["play", "pause"]) {
      document.addEventListener(type, () => notes.push({ type, quand: performance.now() }), true);
    }
  });
const dureeDuSilence = (page: Page) =>
  page.evaluate(() => {
    const { notes } = window as unknown as { notes: { type: string; quand: number }[] };
    const arret = notes.findIndex(({ type }) => type === "pause");
    return (notes[arret + 1].quand - notes[arret].quand) / 1000;
  });

test("pendant une pause, la voix se tait, le texte et l'image restent ; puis la voix reprend au mot suivant", async () => {
  const [{ largeur }] = await ancrer("ri");
  await poserPauses([["ri", 3.5]], 3); // plus long que le fondu de l'image
  const page = await ouvrirLien(TELEPHONE, noterVoix);
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreSilence(page, "ri");
  expect(await imageVue(page)).toBe(largeur);
  await verifierSilence(page, "ri", 600);
  expect(await imageVue(page)).toBe(largeur);
  // Rien ne signale la pause.
  expect(await bouton(page, "Mettre en pause").isVisible()).toBe(true);

  await attendreInstant(page, finDe("ri") + 0.5);
  const duree = await dureeDuSilence(page);
  expect(duree).toBeGreaterThanOrEqual(3.45);
  expect(duree).toBeLessThan(4.2);
  await verifierCalage(page);
});

test("le bouton pause arrête aussi le silence, qui reprend où il en était", async () => {
  await poserPauses([["Camille,", 2]]);
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreSilence(page, "Camille,");
  await page.waitForTimeout(800);
  await bouton(page, "Mettre en pause").click();
  await bouton(page, "Reprendre").waitFor();
  await verifierSilence(page, "Camille,", 2400); // plus que ce qu'il restait de silence

  const reprise = Date.now();
  await bouton(page, "Reprendre").click();
  await verifierSilence(page, "Camille,", 400);
  await attendreInstant(page, finDe("Camille,") + 0.1);
  expect(Date.now() - reprise).toBeLessThan(2000); // le silence n'a pas recommencé
  await verifierCalage(page);
});

test("le silence s'achève même si le téléphone ne dessine plus", async () => {
  await poserPauses([["Camille,", 1]]);
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.addInitScript(() => {
      const dessiner = window.requestAnimationFrame.bind(window);
      let gele = false;
      window.requestAnimationFrame = (dessin) => (gele ? 0 : dessiner(dessin));
      window.addEventListener("test:depart", () => (gele = true));
    }),
  );
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 0.3);
  await page.evaluate(() => window.dispatchEvent(new Event("test:depart")));
  await attendreSilence(page, "Camille,");
  await attendreInstant(page, finDe("Camille,") + 0.5);
  await verifierCalage(page, 0.6); // sans dessin, la page se relit quatre fois par seconde
});

test("deux pauses au même instant de la voix se suivent, la dernière avant la fin de la lettre", async () => {
  // La voix ne dit pas le sapin : il a l'heure du mot d'avant.
  app.elevenlabs.repondre = (texte) => {
    const dit = [...texte.replace(" 🎄", "")];
    return { corps: voixInventee(texte, sonMuet(dit.length / 10), dit) };
  };
  expect((await admin.envoyer("POST", `/api/admin/amis/${ami.id}/voix`, { revision: 2 })).status).toBe(200);
  await poserPauses([["!", 1], ["🎄", 1]], 3);
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 0.1);
  await placer(page, finDe("!") - 0.4);
  await attendreSilence(page, "!");
  const sansSapin = MOTS.slice(0, -1).map(({ texte }) => texte);
  expect((await relever(page)).mots).toEqual(sansSapin);
  await expect.poll(async () => (await relever(page)).mots.at(-1), { timeout: 5_000, interval: 50 }).toBe("🎄");
  expect(await bouton(page, "Mettre en pause").isVisible()).toBe(true); // encore dans la lecture
  await bouton(page, "Revoir depuis le début").waitFor();
  // Le texte complet ne montre rien des pauses.
  expect(await texteComplet(page)).toEqual(MOTS.map(({ texte }) => texte));

  await bouton(page, "Revoir depuis le début").click();
  await bouton(page, "Mettre en pause").waitFor();
  expect((await relever(page)).mots.length).toBeLessThan(3);
});

test("aller plus loin ou revenir en arrière dans la voix passe ou retrouve les pauses", async () => {
  await poserPauses([["Camille,", 300]]);
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreSilence(page, "Camille,");
  await placer(page, 4); // l'écran verrouillé du téléphone le permet
  await attendreInstant(page, 4.3);
  await verifierCalage(page);
  await placer(page, 1);
  await attendreSilence(page, "Camille,");
  await verifierSilence(page, "Camille,", 400);
});

/** Ancre une vidéo de `duree` secondes sur chaque mot cité, et attend sa conversion. Rend la dernière révision. */
async function filmer(videos: [mot: string, duree: number][], revision = 2) {
  const adresse = `/api/admin/amis/${ami.id}/videos`;
  for (const [mot, duree] of videos) {
    const position = TEXTE.indexOf(mot);
    const contenu = video("mov", { duree });
    const ancree = await admin.envoyer("POST", adresse, {
      ...{ position, revision, nom: "IMG_1.MOV", taille: contenu.length, modifieLe: 1 },
    });
    expect(ancree.status).toBe(200);
    const lettre = (await ancree.json()) as { revision: number; videos: { fichier: string; position: number }[] };
    ({ revision } = lettre);
    const { fichier } = lettre.videos.find((video) => video.position === position)!;
    const envoi = await admin.requete(`${adresse}/${fichier}/morceaux?debut=0`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: new Uint8Array(contenu),
    });
    expect(envoi.status).toBe(200);
  }
  await expect
    .poll(
      async () => {
        const { videos } = (await (await admin.requete(adresse)).json()) as { videos: { etat: string }[] };
        return videos.every(({ etat }) => etat === "prete");
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision });
  return revision;
}

/** Le lecteur de la fenêtre, et la voix au même instant. */
const releverVideo = (page: Page) =>
  page.evaluate(() => {
    const { currentTime, paused, ended, muted, volume, className, videoWidth } =
      document.querySelector<HTMLVideoElement>(".vitre video")!;
    const audio = document.querySelector("audio")!;
    return {
      ...{ instant: currentTime, enPause: paused, finie: ended, muette: muted || volume < 1 },
      ...{ montree: className === "montree", largeur: videoWidth, voix: audio.currentTime, voixEnPause: audio.paused },
    };
  });

/** Attend que la vidéo se joue à l'écran, au moins jusqu'à cet instant. */
const attendreVideo = (page: Page, instant = 0) =>
  page.waitForFunction(
    (voulu) => {
      const lecteur = document.querySelector<HTMLVideoElement>(".vitre video.montree");
      return lecteur && !lecteur.paused && lecteur.currentTime > voulu;
    },
    instant,
    { polling: 20 },
  );

/** Ce qui est au premier plan de la fenêtre, une fois les fondus finis. */
const souvenirVu = (page: Page) =>
  page.evaluate(async () => {
    const cadre = document.querySelector(".vitre")!.getBoundingClientRect();
    const transitions = document.getAnimations().filter((a) => a instanceof CSSTransition);
    await Promise.all(transitions.map((a) => a.finished.catch(() => {})));
    const vue = document.elementsFromPoint(cadre.x + cadre.width / 2, cadre.y + cadre.height / 2);
    const souvenir = vue.find((e) => e.matches("img, video, canvas") && getComputedStyle(e).opacity === "1");
    if (!(souvenir instanceof HTMLCanvasElement)) return souvenir?.localName ?? null;
    const { width, height } = souvenir;
    const [, , , opacite] = souvenir.getContext("2d")!.getImageData(width / 2, height / 2, 1, 1).data;
    return opacite === 255 ? "derniere image" : "vide";
  });

test("une vidéo se joue avec son son à la fin de son mot, la voix arrêtée ; puis la voix reprend au mot suivant", async () => {
  await ancrer("ri");
  await filmer([["pluie", 3]], 3);
  const page = await ouvrirLien(TELEPHONE, noterVoix);
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, finDe("ri") + 0.1);
  const hauteurPhoto = (await page.locator(".vitre").boundingBox())!.height;
  await attendreVideo(page);
  for (let i = 0; i < 5; i++) {
    const { muette, voix, voixEnPause, largeur } = await releverVideo(page);
    expect({ muette, voixEnPause, largeur }).toEqual({ muette: false, voixEnPause: true, largeur: 320 });
    expect(voix).toBeCloseTo(finDe("pluie"), 1);
    expect((await relever(page)).mots).toEqual(jusquA("pluie"));
    await page.waitForTimeout(200);
  }
  expect(await souvenirVu(page)).toBe("video");
  expect((await page.locator(".vitre").boundingBox())!.height).toBeGreaterThan(hauteurPhoto);

  await attendreInstant(page, finDe("pluie") + 0.3);
  await verifierCalage(page);
  expect(await souvenirVu(page)).toBe("derniere image");
});

test("la dernière image d'une vidéo reste jusqu'au souvenir suivant, image ou vidéo, jouée par le même lecteur", async () => {
  await ancrer("Sète");
  await filmer([["Camille,", 1], ["ri", 1]], 3);
  const page = await ouvrirLien();
  await page.evaluate(() => Object.assign(document.querySelector(".vitre video")!, { temoin: true }));
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreVideo(page);
  await attendreInstant(page, finDe("Camille,") + 0.3);
  expect(await souvenirVu(page)).toBe("derniere image");
  await attendreInstant(page, TEXTE.indexOf("ri") / 10 - 0.5);
  expect(await souvenirVu(page)).toBe("derniere image");
  await attendreVideo(page);
  expect(await page.evaluate(() => "temoin" in document.querySelector(".vitre video")!)).toBe(true);
  await attendreInstant(page, finDe("ri") + 0.3);
  expect(await souvenirVu(page)).toBe("derniere image");
  await attendreInstant(page, TEXTE.indexOf("Sète") / 10 + 0.1);
  expect(await souvenirVu(page)).toBe("img");
  await verifierCalage(page);

  // À la seconde écoute, la dernière image ne se montre pas avant sa vidéo.
  await placer(page, TEXTE.length / 10 - 0.3);
  await bouton(page, "Revoir depuis le début").click();
  await attendreInstant(page, 0.7);
  expect(await souvenirVu(page)).toBe(null);
  await attendreVideo(page);
});

test("une pause sur le mot d'une vidéo commence à la fin de la vidéo", async () => {
  const revision = await filmer([["Camille,", 1]]);
  await poserPauses([["Camille,", 2]], revision);
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.addInitScript(() => {
      const quand: Record<string, number> = {};
      Object.assign(window, { quand });
      document.addEventListener("ended", () => (quand.fin ??= performance.now()), true);
      document.addEventListener(
        "play",
        ({ target }) => target instanceof HTMLAudioElement && (quand.voix = performance.now()),
        true,
      );
    }),
  );
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreVideo(page);
  await page.waitForFunction(() => "fin" in (window as unknown as { quand: object }).quand);
  await verifierSilence(page, "Camille,", 1000);
  expect(await souvenirVu(page)).toBe("derniere image");
  await attendreInstant(page, finDe("Camille,") + 0.3);
  const silence = await page.evaluate(() => {
    const { quand } = window as unknown as { quand: { fin: number; voix: number } };
    return (quand.voix - quand.fin) / 1000;
  });
  expect(silence).toBeGreaterThanOrEqual(1.95);
  expect(silence).toBeLessThan(2.7);
  await verifierCalage(page);
});

test("le bouton pause arrête la vidéo, qui reprend au même instant ; rien ne permet de la passer", async () => {
  await filmer([["Camille,", 2]]);
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreVideo(page, 0.5);
  expect(await page.getByRole("button").count()).toBe(1);
  expect(await page.locator(".vitre video").getAttribute("controls")).toBeNull();
  await bouton(page, "Mettre en pause").click();
  await bouton(page, "Reprendre").waitFor();
  const arret = await releverVideo(page);
  expect(arret).toMatchObject({ enPause: true, voixEnPause: true, montree: true });
  await page.waitForTimeout(2000); // plus que ce qu'il restait de la vidéo
  expect(await releverVideo(page)).toEqual(arret);
  expect((await relever(page)).mots).toEqual(jusquA("Camille,"));

  await bouton(page, "Reprendre").click();
  await attendreVideo(page, arret.instant);
  expect((await releverVideo(page)).instant).toBeLessThan(arret.instant + 0.5);
  await attendreInstant(page, finDe("Camille,") + 0.3);
  await verifierCalage(page);
});

test("après un appel ou un changement d'application pendant une vidéo, le texte reste calé", async () => {
  await filmer([["Camille,", 2]]);
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.addInitScript(() => {
      const dessiner = window.requestAnimationFrame.bind(window);
      let gele = false;
      window.requestAnimationFrame = (dessin) => (gele ? 0 : dessiner(dessin));
      window.addEventListener("test:depart", () => (gele = true));
    }),
  );
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreVideo(page, 0.3);
  // Un appel : le téléphone met la vidéo en pause sans passer par la page.
  await page.evaluate(() => document.querySelector<HTMLVideoElement>(".vitre video")!.pause());
  await bouton(page, "Reprendre").waitFor();
  expect((await relever(page)).mots).toEqual(jusquA("Camille,"));
  await bouton(page, "Reprendre").click();
  await attendreVideo(page, 0.5);

  await page.evaluate(() => window.dispatchEvent(new Event("test:depart")));
  await attendreInstant(page, finDe("Camille,") + 0.8);
  await verifierCalage(page, 0.6); // sans dessin, la page se relit quatre fois par seconde
  await page.evaluate(() => document.querySelector("audio")!.pause());
  await bouton(page, "Reprendre").click();
  await attendreInstant(page, finDe("Camille,") + 1.5);
  await verifierCalage(page, 0.6);
});

test("aller plus loin dans la voix quitte la vidéo, revenir en arrière la rejoue depuis son début", async () => {
  await filmer([["Camille,", 3]]);
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreVideo(page, 1);
  await placer(page, 4);
  await attendreInstant(page, 4.3);
  await verifierCalage(page);
  expect(await releverVideo(page)).toMatchObject({ enPause: true, montree: false });
  await placer(page, 1);
  await attendreVideo(page);
  expect((await releverVideo(page)).instant).toBeLessThan(1);
  await attendreInstant(page, finDe("Camille,") + 0.3);
  await verifierCalage(page);
});

test("une vidéo qui n'arrive pas n'empêche pas d'écouter la lettre", async () => {
  await filmer([["Camille,", 1]]);
  const page = await ouvrirLien(TELEPHONE, (page) => page.route("**/videos/*", (route) => route.fulfill({ status: 404 })));
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, finDe("Camille,") + 0.5);
  expect(await souvenirVu(page)).toBe(null);
  await verifierCalage(page);
});

test("sans réseau, la lettre ne s'ouvre pas tant que ses images et ses vidéos manquent, puis s'ouvre à son retour", async () => {
  await ancrer("ri");
  await filmer([["Camille,", 1]], 3);
  let coupe = "**/images/*";
  const page = await ouvrirLien(TELEPHONE, async (page) => {
    await page.clock.install();
    await page.route("**/images/*", (route) => (coupe === "**/images/*" ? route.abort() : route.continue()));
    await page.route("**/videos/*", (route) => (coupe ? route.abort() : route.continue()));
  });
  const attendreLongtemps = async () => {
    await page.waitForTimeout(1500);
    await page.clock.fastForward(60_000); // bien plus que la patience envers le serveur
    await page.waitForTimeout(2500);
    expect(await page.getByText("Ta lettre arrive…").isVisible()).toBe(true);
    expect(await page.getByRole("button").count()).toBe(0);
  };
  await attendreLongtemps();
  coupe = "**/videos/*";
  await attendreLongtemps();
  coupe = "";
  await bouton(page, "Ouvrir ma lettre").waitFor();
});

test("dans le texte complet, chaque vidéo est à sa place et se lit d'un toucher", async () => {
  await ancrer("ri");
  await filmer([["Camille,", 1], ["Noël", 1]], 3);
  const page = await ouvrirLien(TELEPHONE, (page) => page.route("**/voix?*", (route) => route.abort()));
  await bouton(page, "Lire le texte").click();
  const suite = await page.getByRole("article").evaluate((article) =>
    [...article.childNodes].flatMap((noeud) =>
      noeud instanceof Element ? [noeud.localName] : (noeud.textContent!.match(/Camille|pluie|Noël/g) ?? []),
    ),
  );
  expect(suite).toEqual(["Camille", "video", "pluie", "img", "Noël", "video"]);
  const videos = page.locator("article video");
  const enLecture = () =>
    videos.evaluateAll((videos) => (videos as HTMLVideoElement[]).map(({ paused, currentTime }) => !paused || currentTime > 0.5));
  expect(await videos.evaluateAll((videos) => (videos as HTMLVideoElement[]).every(({ controls }) => controls))).toBe(true);
  expect(await enLecture()).toEqual([false, false]);
  await videos.last().click();
  await expect.poll(enLecture).toEqual([false, true]);
  expect(await texteComplet(page)).toEqual(MOTS.map(({ texte }) => texte));
});

test("la vidéo tient à l'écran avec le texte, sur petit téléphone, couché ou debout", async () => {
  await filmer([["Sète.", 3]]);
  for (const [width, height] of [
    [320, 568],
    [568, 320],
  ]) {
    const page = await ouvrirLien({ viewport: { width, height } });
    await bouton(page, "Ouvrir ma lettre").click();
    await attendreInstant(page, 0.1);
    await placer(page, TEXTE.indexOf("Sète.") / 10);
    await attendreVideo(page);
    expect(await souvenirVu(page)).toBe("video");
    for (const cadre of [
      await page.locator(".vitre").boundingBox(),
      await page.locator("article span.dit").last().boundingBox(),
      await bouton(page, "Mettre en pause").boundingBox(),
    ]) {
      expect(cadre!.x).toBeGreaterThanOrEqual(0);
      expect(cadre!.x + cadre!.width).toBeLessThanOrEqual(width);
      expect(cadre!.y).toBeGreaterThanOrEqual(0);
      expect(cadre!.y + cadre!.height).toBeLessThanOrEqual(height);
    }
    // Le dernier mot dit n'est pas passé sous le bord de la feuille quand la fenêtre a grandi.
    const [mot, feuille] = [
      (await page.locator("article span.dit").last().boundingBox())!,
      (await page.getByRole("article").boundingBox())!,
    ];
    expect(mot.y).toBeGreaterThanOrEqual(feuille.y);
    expect(mot.y + mot.height).toBeLessThanOrEqual(feuille.y + feuille.height);
  }
});

/** La page de l'ami à travers une connexion que le test règle. `debit` : la part des vidéos reçue par seconde. */
async function ouvrirParConnexion(debit: number, options: BrowserContextOptions = TELEPHONE) {
  app.regler(OUVERTURE);
  const connexion = await new Connexion(app.url).lancer();
  onTestFinished(() => connexion.arreter());
  const base = new Database(path.join(app.donnees, "lettres.sqlite"), { readonly: true });
  const poids = base.prepare("SELECT sum(taille_convertie) FROM videos").pluck().get() as number;
  base.close();
  connexion.debit = debit * poids;
  // Un vrai profil, comme celui de l'ami : en navigation privée, l'iPhone n'ouvre pas son disque à la page.
  const profil = mkdtempSync(path.join(tmpdir(), "profil-"));
  const contexte = await ouvrirContexte(options, () => navigateur.browserType().launchPersistentContext(profil, options));
  onTestFinished(async () => {
    await contexte.close();
    rmSync(profil, { recursive: true, force: true });
  });
  const page = await contexte.newPage();
  page.setDefaultTimeout(10_000);
  await page.addInitScript(() => {
    const enMemoire: string[] = [];
    Object.assign(window, { enMemoire });
    const creer = URL.createObjectURL;
    URL.createObjectURL = (objet) => {
      if (objet instanceof Blob && !(objet instanceof File)) enMemoire.push(objet.type);
      return creer(objet);
    };
  });
  await page.goto(connexion.url + ami.chemin);
  return { page, connexion, poids };
}
const seconde = () => performance.now() / 1000;

test("sur une connexion lente, la lettre s'ouvre dès que la vidéo peut finir d'arriver avant son instant", async () => {
  await filmer([["Sète.", 1]]); // elle se joue vers 6 s
  const depart = seconde();
  const { page, connexion, poids } = await ouvrirParConnexion(1 / 8);
  await page.getByText("Ta lettre arrive…").waitFor();
  expect(await page.getByRole("button").count()).toBe(0);
  await bouton(page, "Ouvrir ma lettre").click();
  expect(seconde() - depart).toBeGreaterThan(2);
  expect(connexion.recu).toBeGreaterThan(poids * 0.2);
  expect(connexion.recu).toBeLessThan(poids * 0.9); // le reste arrive pendant la lecture

  await attendreVideo(page);
  expect(await page.getByText("Ta lettre se prépare…").count()).toBe(0);
  await attendreInstant(page, finDe("Sète.") + 0.3);
  await verifierCalage(page);
  // Seuls la voix et les images passent par la mémoire, et la vidéo n'a été téléchargée qu'une fois.
  expect(await page.evaluate(() => (window as unknown as { enMemoire: string[] }).enMemoire)).toEqual(["audio/mpeg"]);
  expect(connexion.recu).toBe(poids);
});

test("si le débit s'effondre pendant la lecture, tout attend la vidéo, puis reprend au même instant", async () => {
  const revision = await filmer([["Sète.", 1]]);
  await poserPauses([["Sète.", 0.5]], revision);
  const { page, connexion, poids } = await ouvrirParConnexion(1 / 8);
  await bouton(page, "Ouvrir ma lettre").click();
  connexion.debit = 0;
  const indicateur = page.getByText("Ta lettre se prépare…");
  await indicateur.waitFor();
  await verifierSilence(page, "Sète.", 1500); // plus que la pause, qui n'a pas commencé
  expect(await indicateur.isVisible()).toBe(true);
  expect(await releverVideo(page)).toMatchObject({ enPause: true, montree: false });

  // Le bouton pause garde son sens pendant l'attente : la vidéo arrivée ne se lance pas sans l'ami.
  await bouton(page, "Mettre en pause").click();
  connexion.debit = Infinity;
  await expect.poll(() => connexion.recu).toBe(poids);
  await page.waitForTimeout(500);
  await verifierSilence(page, "Sète.", 400);
  await bouton(page, "Reprendre").click();
  await attendreVideo(page);
  expect(await indicateur.count()).toBe(0);
  await attendreInstant(page, finDe("Sète.") + 0.3);
  await verifierCalage(page);
});

test("une vidéo attendue se joue d'elle-même à son arrivée, et une coupure ne fait rien retélécharger", async () => {
  await filmer([["Sète.", 1]]);
  const { page, connexion, poids } = await ouvrirParConnexion(1 / 8);
  await bouton(page, "Ouvrir ma lettre").click();
  connexion.debit = 0;
  await page.getByText("Ta lettre se prépare…").waitFor();
  connexion.couper();
  connexion.debit = Infinity;
  await attendreVideo(page);
  await attendreInstant(page, finDe("Sète.") + 0.3);
  await verifierCalage(page);
  expect(connexion.plages).toHaveLength(2);
  expect(connexion.plages[1]).toMatch(/^bytes=[1-9]\d*-$/);
  expect(connexion.recu).toBeLessThan(poids * 1.2);
});

test("si le téléphone refuse son disque, la vidéo se joue quand même, depuis le serveur", async () => {
  await filmer([["Camille,", 1]]);
  const page = await ouvrirLien(TELEPHONE, (page) =>
    page.addInitScript(() => {
      navigator.storage.getDirectory = () => Promise.reject(new DOMException("", "SecurityError"));
    }),
  );
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreVideo(page);
  expect(await page.locator(".vitre video").getAttribute("src")).toMatch(/^\/l\//);
  await attendreInstant(page, finDe("Camille,") + 0.3);
  await verifierCalage(page);
});

test("le cachet de cire se remplit sans pourcentage, et sans mouvement si l'ami a réduit les animations", async () => {
  await filmer([["Sète.", 1]]);
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const { page } = await ouvrirParConnexion(1 / 8, { ...TELEPHONE, reducedMotion });
    const cire = () =>
      page.locator(".cachet").evaluate((cachet) => {
        const { transform, transitionDuration } = getComputedStyle(cachet, "::before");
        return { hauteur: new DOMMatrix(transform).d, anime: parseFloat(transitionDuration) > 0 };
      });
    await page.waitForTimeout(500);
    const avant = await cire();
    expect(avant.anime).toBe(reducedMotion === "no-preference");
    expect(await page.locator("main").innerText()).not.toMatch(/%|\d/);
    await expect.poll(async () => (await cire()).hauteur).toBeGreaterThan(avant.hauteur);
    await bouton(page, "Ouvrir ma lettre").waitFor();
  }
});

test("l'aperçu de l'administrateur joue les vidéos comme la page de l'ami", async () => {
  await filmer([["Camille,", 1]]);
  const page = await ouvrirAdministration(`/admin/amis/${ami.id}/apercu`);
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreVideo(page);
  expect(await releverVideo(page)).toMatchObject({ muette: false, voixEnPause: true });
  await attendreInstant(page, finDe("Camille,") + 0.3);
  await verifierCalage(page);
  expect(await souvenirVu(page)).toBe("derniere image");
});

test("l'administrateur touche un mot pour y poser une pause, la voit dans l'aperçu, puis la change et la retire", async () => {
  const page = await ouvrirAdministration(`/admin/amis/${ami.id}`);
  const marques = () => page.locator(".mots button[data-pause]").allInnerTexts();
  const duree = page.getByLabel("Pause après ce mot");

  await bouton(page, "Sète.").click();
  await duree.fill("1.5");
  await bouton(page, "Ajouter la pause").click();
  await page.getByText("Pause placée").waitFor();
  expect(await marques()).toEqual(["Sète."]);

  await bouton(page, "Déplacer la pause").click();
  await bouton(page, "Camille,").click();
  await page.getByText("Pause déplacée").waitFor();
  expect(await marques()).toEqual(["Camille,"]);
  expect(await duree.inputValue()).toBe("1.5");
  await duree.fill("300");
  await bouton(page, "Changer la durée").click();
  await page.getByText("Pause placée").waitFor();

  const apercu = await ouvrirAdministration(`/admin/amis/${ami.id}/apercu`);
  await bouton(apercu, "Ouvrir ma lettre").click();
  await attendreSilence(apercu, "Camille,");
  await verifierSilence(apercu, "Camille,", 400);

  await page.getByLabel("Texte de la lettre").fill("Nous avons ri à Sète.");
  await bouton(page, "Enregistrer").click();
  await page.getByText("La pause de 300 s après « Camille, » a perdu son mot").waitFor();
  await bouton(page, "Replacer").click();
  await bouton(page, "Sète.").click();
  await page.getByText("Pause déplacée").waitFor();
  await bouton(page, "Retirer la pause").click();
  await page.getByText("Pause retirée").waitFor();
  expect(await marques()).toEqual([]);
});

test("l'administrateur touche un mot pour y ancrer une photo, puis la déplace, la remplace et la retire", async () => {
  const page = await (await ouvrirContexte(TELEPHONE)).newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(`${app.url}/admin/connexion`);
  await page.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
  await bouton(page, "Se connecter").click();
  await page.waitForURL("**/admin");
  await page.goto(`${app.url}/admin/amis/${ami.id}`);
  const illustres = () => page.locator(".mots button[data-image]").allInnerTexts();

  await bouton(page, "Sète.").click();
  await page.getByLabel("Choisir une photo").setInputFiles({ name: "IMG_0001.HEIC", mimeType: "", buffer: HEIC });
  await page.getByText("Image ancrée").waitFor();
  expect(await illustres()).toEqual(["Sète."]);
  const vignette = page.locator(".outils img");
  const premiere = await vignette.getAttribute("src");

  await page.getByLabel("Remplacer").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("?") });
  await page.getByText("JPEG, PNG, WebP ou HEIC").waitFor();
  await page.getByLabel("Remplacer").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await photo("png") });
  await expect.poll(() => vignette.getAttribute("src")).not.toBe(premiere);

  await bouton(page, "Déplacer l’image").click();
  await bouton(page, "pluie").click();
  await page.getByText("Image déplacée").waitFor();
  expect(await illustres()).toEqual(["pluie"]);

  // Le mot disparaît : l'avertissement propose de replacer l'image.
  await page.getByLabel("Texte de la lettre").fill("Nous avons ri à Sète.");
  await bouton(page, "Enregistrer").click();
  await page.getByText("a perdu son mot").waitFor();
  await bouton(page, "Replacer").click();
  await bouton(page, "Sète.").click();
  await page.getByText("Image déplacée").waitFor();
  expect(await illustres()).toEqual(["Sète."]);
  expect(await page.getByText("a perdu son mot").count()).toBe(0);

  await bouton(page, "Sète.").click();
  await bouton(page, "Retirer l’image").click();
  await page.getByText("Image retirée").waitFor();
  expect(await illustres()).toEqual([]);
});

/** Tout ce que l'application garde des envois et des ouvertures. */
function envoisGardes() {
  const base = new Database(path.join(app.donnees, "lettres.sqlite"), { readonly: true });
  try {
    return base.prepare("SELECT * FROM envois").all() as { ouverte_le: string | null }[];
  } finally {
    base.close();
  }
}

/** Un navigateur où l'administrateur est connecté. */
async function ouvrirAdministration(chemin: string) {
  const page = await (await ouvrirContexte({})).newPage();
  page.setDefaultTimeout(10_000);
  await page.request.post(`${app.url}/api/admin/connexion`, { data: { motDePasse: MOT_DE_PASSE } });
  await page.goto(app.url + chemin);
  return page;
}

test("la première ouverture est notée au toucher, une seule fois, sans trace des écoutes suivantes", async () => {
  const page = await ouvrirLien();
  await bouton(page, "Ouvrir ma lettre").waitFor(); // tout est chargé
  // Charger la page, comme le fait l'aperçu de WhatsApp, ne compte pas.
  await app.visiteur().page(ami.chemin);
  expect(envoisGardes()[0].ouverte_le).toBeNull();
  expect((await admin.page("/admin")).html).not.toContain("25 déc. 2026, 11:07");

  app.regler("2026-12-25T10:07:00Z");
  await bouton(page, "Ouvrir ma lettre").click();
  await expect.poll(() => envoisGardes()[0].ouverte_le).toBe("2026-12-25T10:07:00.000Z");
  expect((await admin.page("/admin")).html).toContain("25 déc. 2026, 11:07");

  const gardes = envoisGardes();
  app.regler("2026-12-27T10:00:00Z");
  await attendreInstant(page, 0.5);
  await placer(page, TEXTE.length / 10 - 0.5);
  const demandes: string[] = [];
  page.on("request", (requete) => demandes.push(requete.url()));
  await bouton(page, "Revoir depuis le début").click();
  await bouton(page, "Mettre en pause").waitFor();
  expect(demandes).toEqual([]);
  await page.reload();
  const notee = page.waitForResponse((reponse) => reponse.url().endsWith("/ouverture"));
  await bouton(page, "Ouvrir ma lettre").click();
  await notee;
  expect(envoisGardes()).toEqual(gardes);
});

test("ni l'aperçu de l'administrateur, ni un lien encore fermé ou faux ne notent une ouverture", async () => {
  const chemin = `${ami.chemin}/ouverture`;
  expect((await app.visiteur().envoyer("POST", chemin)).status).toBe(404); // avant l'heure
  expect((await app.visiteur().envoyer("POST", "/l/faux/ouverture")).status).toBe(404);
  app.regler(OUVERTURE);
  expect((await app.visiteur().envoyer("POST", chemin)).status).toBe(404); // pas encore validée

  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision: 2 });
  const page = await ouvrirAdministration(`/admin/amis/${ami.id}/apercu`);
  await bouton(page, "Ouvrir ma lettre").click();
  await attendreInstant(page, 0.5);
  expect(envoisGardes()[0].ouverte_le).toBeNull();
});

test("« Envoyer moi-même » ouvre WhatsApp une fois l'ami retiré de la file", async () => {
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision: 2 });
  const page = await ouvrirAdministration(`/admin/amis/${ami.id}`);
  let etatAlors = "";
  await page.route("https://wa.me/**", async (route) => {
    etatAlors = (envoisGardes()[0] as unknown as { etat: string }).etat;
    await route.fulfill({ contentType: "text/html", body: "WhatsApp" });
  });
  await bouton(page, "Envoyer moi-même").click();
  await page.waitForURL("https://wa.me/**");
  expect(etatAlors).toBe("manuel");
  const adresse = new URL(page.url());
  expect(adresse.pathname).toBe("/33639980001");
  expect(adresse.searchParams.get("text")).toContain(ami.chemin);
});

test("la file suspendue se reprend d'un toucher, sans perdre la lettre en cours d'écriture", async () => {
  await admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision: 2 });
  app.whatsapp.repondre = () => ({ refus: "ce numéro n’a pas WhatsApp" });
  app.whatsapp.dejaRelie();
  app.lancerExpediteur();
  const page = await ouvrirAdministration(`/admin/amis/${ami.id}`);
  await page.getByLabel("Texte de la lettre").fill("Un brouillon.");
  app.regler(OUVERTURE);
  // L'alerte arrive seule sur la page déjà ouverte.
  await bouton(page, "Reprendre la file").click({ timeout: 15_000 });
  await bouton(page, "Reprendre la file").waitFor({ state: "detached" });
  expect(await page.getByLabel("Texte de la lettre").inputValue()).toBe("Un brouillon.");
});

test("« Repasser en brouillon » n'apparaît que sur une lettre validée et demande confirmation après l'ouverture", async () => {
  const page = await ouvrirAdministration(`/admin/amis/${ami.id}`);
  const etat = (nom: string) => page.locator(`[data-etat="${nom}"]`).waitFor();
  const repasser = bouton(page, "Repasser en brouillon");
  await etat("brouillon");
  expect(await repasser.count()).toBe(0);

  await bouton(page, "Valider la lettre").click();
  await etat("validee");
  await repasser.click();
  await etat("brouillon");
  await repasser.waitFor({ state: "detached" });

  await bouton(page, "Valider la lettre").click();
  await etat("validee");
  app.regler(OUVERTURE);
  await repasser.click();
  await bouton(page, "Annuler").click();
  await etat("validee");
  await repasser.click();
  await bouton(page, "Corriger quand même").click();
  await etat("correction");
  expect(await repasser.count()).toBe(0);
  expect(await page.getByLabel("Texte de la lettre").inputValue()).toBe(TEXTE);
});
