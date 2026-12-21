# Happy New Year

**Une lettre à Noël, une interview au Nouvel An, et des souvenirs à rouvrir l’année suivante.**

<!-- sync:avancement-feuille-de-route -->
<p align="center">
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="docs/img/avancement-feuille-de-route.svg" alt="Feuille de route : 33 % (1 versions livrées sur 3, 2 restantes)" width="760" /></a>
</p>
<p align="center">
  <b>Ouvrables maintenant</b><br />
  Pauses et vidéos dans la lettre <i>(Prochaine)</i><br />
  L’interview
</p>
<p align="center">
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="https://img.shields.io/badge/ouvrables-2-1b6b3a?style=for-the-badge" alt="2 versions ouvrables" /></a>
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="https://img.shields.io/badge/bloqu%C3%A9es-0-1e3a5f?style=for-the-badge" alt="0 versions bloquées" /></a>
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="https://img.shields.io/badge/feuille_de_route-%E2%86%92-0f2338?style=for-the-badge" alt="Toute la feuille de route" /></a>
</p>
<!-- /sync:avancement-feuille-de-route -->

Une petite application web, hébergée sur un serveur personnel, pour quelques amis proches à la veille de 2027 : la dernière année d’études et l’entrée dans la vie active.

> La lettre est prête (version 0.1.0). L’interview reste à construire.

## Ce que vivra un ami

1. **La lettre, le 25 décembre.** Il reçoit un lien sur WhatsApp. Le texte écrit pour lui s’affiche au rythme de la voix de l’auteur, avec des images et des vidéos qui apparaissent sur certains mots, et des silences là où l’auteur les a voulus.
2. **L’interview, à partir du 30 décembre.** Face caméra, il raconte son année et imagine la suivante. Un narrateur pose les questions et rebondit sur ses réponses.

## Vie privée

Ce dépôt est public et ne contient que du code. Les lettres, les voix, les vidéos, les contacts et les clés n’y sont jamais versés.

- Les vidéos et le son sont conservés et transcrits sur le serveur du projet.
- Le texte des réponses passe par une IA externe (Claude) pour écrire les relances et le remerciement. ElevenLabs reçoit le texte à prononcer.
- L’auteur du projet peut voir les réponses. Les autres amis ne les voient pas.
- Chacun en est informé avant d’allumer sa caméra et peut demander la suppression de ses réponses.

## Démarrer l’application

Une application Next.js en TypeScript et une base SQLite, sous Docker. Le code est dans [`application/`](application/).

```sh
cp .env.example .env     # puis choisir ADMIN_MOT_DE_PASSE (12 caractères au moins)
docker compose up --build
```

L’administration est sur <http://localhost:3000/admin>. Si le port 3000 est pris, `PORT_LOCAL=3100` dans `.env` en choisit un autre ; reporter ce port dans `URL_PUBLIQUE`, qui sert à fabriquer les liens des amis.

Les lettres vivent dans le volume Docker `happy-new-year_donnees`, hors du dépôt. `docker compose down` les conserve ; `docker compose down --volumes` les **efface**.

Les photos ancrées sur les mots (JPEG, PNG, WebP ou HEIC, 40 Mo au plus) sont réduites et gardées dans ce même volume, sans leurs métadonnées ni leur lieu de prise de vue.

Les vidéos (MOV, MP4, M4V, WebM…, 5 Go au plus) arrivent par morceaux : après une coupure, l’envoi reprend où il en était. Le serveur les convertit une par une avec `ffmpeg` en MP4 lisible partout, 1080p au plus, sans lieu de tournage, puis supprime l’original.

Pour générer la voix, renseigner `ELEVENLABS_CLE` et `ELEVENLABS_VOIX` dans `.env`. Avant de changer de modèle (`ELEVENLABS_MODELE`), vérifier qu’il lit bien une lettre ; l’essai consomme des crédits et dépose les sons à écouter dans le dossier indiqué :

```sh
cd application && node --env-file=../.env scripts/verifier-voix.ts data/essais eleven_multilingual_v2
```

Les messages WhatsApp partent d’un second processus, `expediteur`. Dans l’administration, « Relier WhatsApp » affiche un QR code à scanner avec le téléphone de l’auteur. **Une fois le compte relié, les messages partent vraiment, à l’heure du tableau.** La session reste dans le volume Docker, hors des sauvegardes ; le choix de la bibliothèque est dans l’[ADR 0001](docs/adr/0001-whatsapp-par-une-bibliotheque-non-officielle.md).

Le tableau suit chaque message (envoyé, distribué, lu) et note la première ouverture de la lettre ; le nombre et la durée des écoutes ne sont pas enregistrés. Un ami qui a désactivé ses confirmations de lecture reste à « Distribué ». Si WhatsApp se déconnecte ou si un envoi finit mal, **la file se suspend** et toute l’administration l’affiche : régler le problème, ou toucher « Envoyer moi-même » sur la fiche de l’ami, puis « Reprendre la file ».

Pour développer sans Docker, avec Node 24 et `ffmpeg` (`brew install ffmpeg`, ou `ffmpeg-full` pour convertir aussi les vidéos HDR) :

```sh
cp .env.example application/.env
cd application
npm ci
npm run dev      # les données vont dans application/data/, ignoré par git
node --env-file=.env expediteur/principal.ts   # dans un autre terminal, pour WhatsApp
npx playwright-core install --only-shell chromium   # une fois : le navigateur des tests
npm test         # construit l’application, puis la teste par ses requêtes HTTP et dans ce navigateur
```

`NAVIGATEUR=webkit npx vitest run tests/lecture.test.ts` rejoue la lecture dans le moteur de l’iPhone (après `npx playwright-core install webkit`).

## Mettre en ligne

Le serveur installe seul chaque Release définitive, jamais pendant un envoi WhatsApp ni dans les 15 minutes qui le précèdent ; `./scripts/livrer.sh` reste le secours. Les données ne sont pas touchées. Les mises à jour, la préparation du serveur, les sauvegardes et leur restauration sont dans [`infra/`](infra/README.md).

## Développement

Le travail avance par versions, décrites dans la [feuille de route](docs/dev/feuille-de-route/feuille-de-route-dev.md). Le vocabulaire du projet est dans le [glossaire](docs/glossaire.md), et le cycle de travail dans [AGENTS.md](AGENTS.md).
