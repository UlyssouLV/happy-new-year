Nom : pauses-et-videos
Type : mineure

## Problem Statement

La lettre lit son texte d'une traite : l'auteur ne peut ni laisser un silence après une phrase, ni dire « tu te rappelles de cette vidéo ? » et la montrer. Les images sont les seuls souvenirs qu'il peut faire apparaître, et la voix ne s'arrête jamais pour leur laisser la place.

Côté administration, une lettre validée ne repasse en brouillon que si on la modifie, et chaque nouvelle version doit être livrée à la main sur le serveur.

La date ne bouge pas : la version est livrée avant l'essai complet du 23 décembre 2026, pour les lettres qui s'ouvrent le 25 décembre à 11 h.

## Solution

L'auteur place, sur un mot de la lettre, une **pause** de la durée qu'il veut ou une **vidéo**. À la lecture, la voix s'arrête après ce mot : le silence dure le temps choisi, ou la vidéo se joue avec son son, puis la voix reprend. La voix reste une seule génération ElevenLabs : c'est la page qui l'arrête et la relance.

Les vidéos s'envoient telles qu'elles sortent du téléphone, jusqu'à 5 Go ; l'envoi reprend après une coupure, et le serveur les convertit pour qu'elles se lisent partout.

La lettre ne s'ouvre que lorsque sa lecture est garantie sans coupure : un cachet de cire se remplit pendant le chargement, puis devient « Ouvrir ma lettre ».

L'administrateur peut repasser une lettre validée en brouillon d'un geste. Le serveur installe seul chaque nouvelle version publiée sur GitHub, sans jamais le faire pendant un envoi WhatsApp.

## User Stories

### L'ami

1. En tant qu'ami, je veux que la voix marque un silence là où l'auteur l'a voulu, pour que ses mots aient le temps de m'atteindre.
2. En tant qu'ami, pendant un silence, je veux que le texte reste où il en est et que l'image reste affichée, sans rien qui signale la pause.
3. En tant qu'ami, je veux qu'une vidéo démarre juste après le mot qui l'annonce, avec son son, sans que j'aie à toucher l'écran, sur iPhone, sur Android et sur ordinateur.
4. En tant qu'ami, je veux voir la vidéo à la place de la photo, en plus grand, puis garder sa dernière image jusqu'au souvenir suivant.
5. En tant qu'ami, je veux que la voix reprenne à la fin de la vidéo (ou après le silence choisi par l'auteur, s'il en a mis un après la vidéo).
6. En tant qu'ami, je veux que mon bouton pause arrête aussi la vidéo et le silence, et que la reprise reparte du même instant.
7. En tant qu'ami, je veux que le texte reste calé sur la voix après une pause, un appel ou un changement d'application, même pendant ou après une vidéo.
8. En tant qu'ami, je veux voir un cachet de cire se remplir avec « Ta lettre arrive… » pendant que la lettre se charge, puis toucher « Ouvrir ma lettre » quand elle est prête.
9. En tant qu'ami avec une connexion lente, je veux une lettre qui ne se coupe jamais une fois ouverte, quitte à attendre un peu plus au début.
10. En tant qu'ami, si ma connexion faiblit malgré tout pendant la lecture, je veux que la lettre attende avec « la lettre se prépare » au lieu de jouer une vidéo saccadée.
11. En tant qu'ami qui a réduit les animations, je veux un cachet qui se remplit sans mouvement.
12. En tant qu'ami, à la fin, je veux retrouver chaque vidéo à sa place dans le texte complet, avec un bouton lecture.

### L'administrateur : pauses et vidéos

13. En tant qu'administrateur, je veux toucher un mot et choisir « Pause après ce mot » avec une durée de 0,5 s à 5 min, par pas de 0,5 s.
14. En tant qu'administrateur, je veux mettre sur un même mot une image et une pause, pour que la photo reste seule à l'écran pendant le silence.
15. En tant qu'administrateur, je veux toucher un mot et y ancrer une vidéo.
16. En tant qu'administrateur, je veux être empêché de mettre une image et une vidéo sur le même mot.
17. En tant qu'administrateur, je veux mettre une pause après une vidéo, qui commence quand la vidéo se termine.
18. En tant qu'administrateur, je veux déposer une vidéo de téléphone ou d'ordinateur (MOV, MP4, M4V, WebM…) jusqu'à 5 Go, sans limite de durée.
19. En tant qu'administrateur, je veux voir l'envoi d'une vidéo progresser, et qu'il reprenne là où il en était après une coupure réseau ou une mise en veille.
20. En tant qu'administrateur, je veux savoir qu'une vidéo est en cours de conversion, ou pourquoi sa conversion a échoué.
21. En tant qu'administrateur, je veux modifier la durée d'une pause, déplacer ou retirer une pause ou une vidéo, et remplacer une vidéo.
22. En tant qu'administrateur, je veux que pauses et vidéos suivent leur mot quand je modifie le texte, et être averti si ce mot a disparu.
23. En tant qu'administrateur, je veux que changer une pause ne rende pas la voix périmée, pour ne pas régénérer ni payer de crédits.
24. En tant qu'administrateur, je veux voir pauses et vidéos dans l'aperçu dès que la voix est générée.
25. En tant qu'administrateur, je veux que la validation soit refusée, avec la raison, si une vidéo est en conversion ou en échec, ou si une pause ou une vidéo a perdu son mot.
26. En tant qu'administrateur, je veux qu'ajouter, déplacer ou retirer une pause ou une vidéo suive les règles d'une image : brouillon avant l'ouverture, confirmation après.

### L'administrateur : brouillon et mises à jour

27. En tant qu'administrateur, je veux un bouton « Repasser en brouillon » sur une lettre validée.
28. En tant qu'administrateur, je veux que le serveur installe seul chaque nouvelle version définitive publiée sur GitHub, dans les 5 minutes.
29. En tant qu'administrateur, je veux qu'une pré-version d'essai ne s'installe jamais seule.
30. En tant qu'administrateur, je veux qu'aucune mise à jour ne s'installe pendant un envoi WhatsApp ni dans les 15 minutes qui précèdent un envoi prévu.
31. En tant qu'administrateur, je veux voir dans l'administration la version en ligne et la date de sa mise à jour.
32. En tant qu'administrateur, je veux qu'une mise à jour ratée laisse l'ancienne version en place et s'affiche en bandeau.
33. En tant qu'administrateur, je veux garder `./scripts/livrer.sh` comme secours.

## Implementation Decisions

**Pauses et vidéos**
- Une pause et une vidéo s'ancrent sur un mot, comme une image, et suivent leur mot de la même façon quand le texte change.
- Un mot porte au plus une image **ou** une vidéo, et au plus une pause. Avec une vidéo, la pause commence à la fin de la vidéo.
- Durée d'une pause : de 0,5 s à 300 s, par pas de 0,5 s.
- Pauses et vidéos ne touchent pas au texte : la voix ne devient pas périmée. Elles entrent dans la copie validée, comme les images.

**Lecture**
- La voix reste une seule génération ElevenLabs. Les heures de mots qu'elle donne et les pauses et vidéos forment une **chronologie** : voix, puis pause ou vidéo, puis voix… L'affichage se déduit à tout instant de la position dans cette chronologie, jamais d'un minuteur à part.
- La voix s'arrête à la fin du mot ancré et reprend au même point de l'audio.
- Un seul lecteur vidéo, débloqué (son compris) au toucher de « Ouvrir ma lettre », joue toutes les vidéos de la lettre : c'est ce qui permet le son sans nouveau toucher sur iPhone et Android.
- La vidéo prend la place de la photo, avec le même fondu. Sa dernière image reste jusqu'à l'image ou la vidéo suivante.
- Pas de bouton pour passer une vidéo. Pas de volume réglable : la vidéo garde son son.

**Chargement**
- Le chargement commence à l'arrivée sur la page. La voix et les images sont téléchargées en entier avant l'ouverture.
- Pour les vidéos, la page mesure le débit et n'active « Ouvrir ma lettre » que lorsque le reste peut finir de se charger avant le moment où chaque vidéo sera jouée. Rien n'est gardé en mémoire en entier : Safari sur iPhone fermerait la page.
- Si le débit chute pendant la lecture, la chronologie attend, avec l'indicateur de connexion lente de la version `lettre`.

**Vidéos sur le serveur**
- Envoi par morceaux, qui reprend après une coupure. Taille maximale 5 Go par vidéo.
- Le serveur convertit chaque vidéo une fois en MP4 H.264 et AAC, 1080p au plus, prêt pour la lecture progressive, puis supprime l'original. La conversion tourne à part, sans bloquer l'application.
- La vidéo est servie par plages (lecture progressive), avec les mêmes règles que la voix et les images : rien avant l'ouverture ni sans copie validée.
- Le serveur a 1,2 To libres et 8 cœurs.

**Administration**
- « Repasser en brouillon » retire la validation. Après l'ouverture, c'est le geste volontaire de la version `lettre` : l'ami garde sa copie jusqu'à la nouvelle validation.
- L'aperçu reste celui de la version `lettre` (disponible dès que la voix est générée) et montre pauses et vidéos.

**Mise à jour automatique**
- Dans le conteneur, une minuterie vérifie toutes les 5 minutes la dernière Release définitive du dépôt public (sans jeton). Les pré-releases sont ignorées.
- Si elle est plus récente que la version en ligne, et si aucun envoi n'est en cours ni prévu dans les 15 minutes, le serveur télécharge le code de ce tag et lance le même `infra/installer.sh` que `livrer.sh`.
- Une installation ratée laisse l'ancienne version en place ; l'administration affiche un bandeau. Elle affiche aussi la version en ligne et la date de sa mise à jour.
- Rien n'est ouvert sur le réseau et aucune clé n'est confiée à GitHub. `./scripts/livrer.sh` reste le secours.

## Testing Decisions

- Même frontière que la version `lettre` : les requêtes HTTP, avec base et dossier de données temporaires. Sont remplacés ElevenLabs, WhatsApp, l'horloge, et ici aussi GitHub (la liste des Releases) et la conversion vidéo quand elle serait trop lente.
- Cas à couvrir en priorité : rien de la vidéo ne fuit avant l'ouverture ; un envoi interrompu reprend sans corrompre la vidéo ; une pause ou une vidéo qui perd son mot bloque la validation ; changer une pause ne périme pas la voix ; aucune mise à jour pendant ou juste avant un envoi ; une pré-release n'est jamais installée.
- La chronologie a un test dans un vrai navigateur, avec un court audio et une courte vidéo : à un instant donné, le bon texte, la bonne image ou vidéo, et la voix arrêtée pendant la pause et la vidéo.
- Le son de la vidéo sans nouveau toucher sur iPhone et Android, et l'attente sur une vraie 4G, relèvent des tests humains du 23 décembre.

## Out of Scope

- Couper ou monter une vidéo dans l'administration, régler son volume, les sous-titres.
- La musique de fond, d'autres animations que le fondu.
- Un aperçu sans voix.
- Un webhook GitHub ou une livraison poussée par GitHub.
- L'interview (version `interview`).

## Changements apportés aux versions antérieures

| Version | Élément | Avant | Après | À annoter |
| --- | --- | --- | --- | --- |
| 0.1.0 | Lecture de la lettre | L'affichage suit la seule position de l'audio, qui ne s'arrête jamais | L'affichage suit une chronologie voix, pauses et vidéos | `v0.1.0`, #1 |
| 0.1.0 | Ouverture de la lettre | « Ouvrir ma lettre » se touche dès l'arrivée sur la page | Un cachet de cire se remplit ; « Ouvrir ma lettre » se touche quand la lecture est garantie sans coupure | `v0.1.0`, #1 |
| 0.1.0 | Livraison | Uniquement par `./scripts/livrer.sh` ; GitHub lance seulement les tests | Le serveur installe seul chaque Release définitive ; le script reste en secours | `v0.1.0`, #1 |

## Further Notes

- Le dépôt est public : aucune vidéo, aucun prénom, aucune lettre n'y est versé, ni dans les tickets ni dans les captures.
- Si un imprévu empêche de tout livrer avant le 23, l'ordre est : pauses, vidéos (avec l'envoi qui reprend), « Repasser en brouillon », mise à jour automatique. Ce qui n'est pas prêt le 22 au soir sort de la version.
