# Happy New Year

**Une lettre à Noël, une interview au Nouvel An, et des souvenirs à rouvrir l’année suivante.**

<!-- sync:avancement-feuille-de-route -->
<p align="center">
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="docs/img/avancement-feuille-de-route.svg" alt="Feuille de route : 0 % (0 versions livrées sur 2, 2 restantes)" width="760" /></a>
</p>
<p align="center">
  <b>Ouvrable maintenant</b><br />
  La lettre <i>(Prochaine)</i>
</p>
<p align="center">
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="https://img.shields.io/badge/ouvrables-1-1b6b3a?style=for-the-badge" alt="1 versions ouvrables" /></a>
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="https://img.shields.io/badge/bloqu%C3%A9es-1-1e3a5f?style=for-the-badge" alt="1 versions bloquées" /></a>
  <a href="docs/dev/feuille-de-route/feuille-de-route-dev.md"><img src="https://img.shields.io/badge/feuille_de_route-%E2%86%92-0f2338?style=for-the-badge" alt="Toute la feuille de route" /></a>
</p>
<!-- /sync:avancement-feuille-de-route -->

Une petite application web, hébergée sur un serveur personnel, pour quelques amis proches à la veille de 2027 : la dernière année d’études et l’entrée dans la vie active.

> Le projet est en construction : aucune version n’est encore livrée.

## Ce que vivra un ami

1. **La lettre, le 25 décembre.** Il reçoit un lien sur WhatsApp. Le texte écrit pour lui s’affiche au rythme de la voix de l’auteur, avec des images qui apparaissent sur certains mots.
2. **L’interview, à partir du 30 décembre.** Face caméra, il raconte son année et imagine la suivante. Un narrateur pose les questions et rebondit sur ses réponses.

## Vie privée

Ce dépôt est public et ne contient que du code. Les lettres, les voix, les vidéos, les contacts et les clés n’y sont jamais versés.

- Les vidéos et le son sont conservés et transcrits sur le serveur du projet.
- Le texte des réponses passe par une IA externe (Claude) pour écrire les relances et le remerciement. ElevenLabs reçoit le texte à prononcer.
- L’auteur du projet peut voir les réponses. Les autres amis ne les voient pas.
- Chacun en est informé avant d’allumer sa caméra et peut demander la suppression de ses réponses.

## Technique prévue

Une application TypeScript, une base SQLite et Whisper pour la transcription, le tout sous Docker. Les instructions de démarrage arriveront avec la première version.

## Développement

Le travail avance par versions, décrites dans la [feuille de route](docs/dev/feuille-de-route/feuille-de-route-dev.md). Le vocabulaire du projet est dans le [glossaire](docs/glossaire.md), et le cycle de travail dans [AGENTS.md](AGENTS.md).
