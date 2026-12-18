Nom : lettre
Type : mineure

## Problem Statement

À Noël, l'auteur veut offrir à chacun de ses amis proches plus qu'un message : une lettre écrite pour une seule personne, qu'elle écoute et regarde en même temps. Aujourd'hui, il ne peut qu'envoyer un texte ou un message vocal. Rien ne réunit le texte, la voix et les images, et rien ne l'aide à préparer plusieurs lettres puis à les envoyer à l'heure sans se tromper de personne.

La date ne bouge pas : le premier envoi est le 25 décembre 2026 à 11 h, heure de Paris, et l'essai complet sur de vrais téléphones a lieu le 23 décembre.

## Solution

Chaque ami reçoit sur WhatsApp, depuis le numéro habituel de l'auteur, un lien personnel vers sa lettre. Il touche « Ouvrir ma lettre » : le texte s'écrit au rythme de la voix et des images apparaissent sur les mots choisis.

L'administrateur gère ses amis dans un tableau sans limite de nombre. Pour chacun, il écrit la lettre, génère la voix (voix clonée de l'auteur, préenregistrée), ancre les images, regarde l'aperçu, puis valide. Les messages partent ensuite seuls, aux heures prévues, par défaut toutes les 20 minutes.

## User Stories

### L'ami

1. En tant qu'ami, je veux recevoir un message WhatsApp du numéro habituel de l'auteur, pour savoir que le lien est sûr.
2. En tant qu'ami, je veux un message à mon prénom, pour sentir qu'il m'est adressé.
3. En tant qu'ami, je veux que l'aperçu du lien affiche seulement « Une lettre pour toi », pour que rien ne soit dévoilé sur mon écran verrouillé.
4. En tant qu'ami, je veux ouvrir ma lettre sans compte ni mot de passe, pour la lire tout de suite.
5. En tant qu'ami qui ouvre son lien trop tôt, je veux une page d'attente avec la date et l'heure d'ouverture, pour savoir quand revenir.
6. En tant qu'ami, je veux toucher « Ouvrir ma lettre » pour démarrer, pour mettre le son avant.
7. En tant qu'ami, je veux voir le texte s'écrire au rythme de la voix, pour suivre sans effort.
8. En tant qu'ami, je veux voir une image apparaître en fondu quand la voix atteint son mot, pour revivre le souvenir évoqué.
9. En tant qu'ami, je veux mettre en pause et reprendre, pour ne rien manquer si l'on m'interrompt.
10. En tant qu'ami, je veux que le texte reste calé sur la voix après une pause, un appel ou un changement d'application.
11. En tant qu'ami, je veux revoir la lettre depuis le début quand elle est finie.
12. En tant qu'ami, je veux lire à la fin le texte complet avec ses images, pour le relire en silence.
13. En tant qu'ami, je veux rouvrir mon lien des mois plus tard, pour retrouver ma lettre.
14. En tant qu'ami, je veux une page confortable sur iPhone, sur Android et sur ordinateur.
15. En tant qu'ami qui a réduit les animations sur son appareil, je veux une version sans zoom.
16. En tant qu'ami avec une connexion lente, je veux voir que la lettre se prépare, plutôt qu'une lecture hachée.
17. En tant que visiteur avec un lien faux, je veux une page neutre qui ne dit rien sur les amis existants.

### L'administrateur : amis et lettres

18. En tant qu'administrateur, je veux me connecter avec un seul mot de passe, pour être le seul à voir les lettres.
19. En tant qu'administrateur, je veux ajouter, modifier et retirer un ami (prénom, numéro), sans limite de nombre.
20. En tant qu'administrateur, je veux qu'un numéro mal formé soit refusé à la saisie, pour ne pas le découvrir le 25.
21. En tant qu'administrateur, je veux que chaque ami ait un lien personnel impossible à deviner.
22. En tant qu'administrateur, je veux écrire et reprendre une lettre sans perdre mon texte.
23. En tant qu'administrateur, je veux générer la voix de toute la lettre en un geste.
24. En tant qu'administrateur, je veux écouter cette voix et la régénérer si elle ne me plaît pas.
25. En tant qu'administrateur, je veux que la voix soit enregistrée sur le serveur, pour que l'écoute ne dépende d'aucun service externe.
26. En tant qu'administrateur, je veux savoir que la voix est périmée quand j'ai changé le texte.
27. En tant qu'administrateur, je veux comprendre pourquoi une génération a échoué et pouvoir réessayer, sans perdre la voix précédente.
28. En tant qu'administrateur, je veux toucher un mot et y ancrer une image.
29. En tant qu'administrateur, je veux déposer une photo d'iPhone telle quelle.
30. En tant qu'administrateur, je veux remplacer, déplacer ou retirer une image ancrée.
31. En tant qu'administrateur, je veux que les images suivent leur mot quand je modifie le texte, et être averti si ce mot a disparu.
32. En tant qu'administrateur, je veux un aperçu identique à ce que verra l'ami, même avant l'heure d'ouverture.
33. En tant qu'administrateur, je veux valider une lettre, pour marquer qu'elle peut partir.
34. En tant qu'administrateur, je veux que la validation soit refusée, avec la raison, si la voix manque ou est périmée, ou si une image a perdu son mot.
35. En tant qu'administrateur, je veux que modifier une lettre validée la repasse en brouillon.
36. En tant qu'administrateur, je veux corriger une lettre déjà ouverte par un geste volontaire, sans que l'ami voie un brouillon.

### L'administrateur : envois

37. En tant qu'administrateur, je veux voir dans un seul tableau le prénom, le numéro, l'heure et l'état de chaque envoi.
38. En tant qu'administrateur, je veux que chaque nouvel ami soit proposé 20 minutes après le dernier envoi, et pouvoir changer cette heure.
39. En tant qu'administrateur, je veux un message type avec le prénom et le lien, modifiable pour chaque ami.
40. En tant qu'administrateur, je veux relier mon WhatsApp en scannant un QR code.
41. En tant qu'administrateur, je veux voir si WhatsApp est connecté.
42. En tant qu'administrateur, je veux que les messages partent seuls à l'heure prévue.
43. En tant qu'administrateur, je veux qu'un ami ne reçoive jamais deux fois le message automatique.
44. En tant qu'administrateur, je veux qu'une lettre non validée ne parte jamais, et voir clairement celles qui restent à valider.
45. En tant qu'administrateur, je veux que la file s'arrête en cas de problème et que l'administration l'affiche en évidence.
46. En tant qu'administrateur, je veux un bouton « Envoyer moi-même » qui ouvre WhatsApp avec le message prêt.
47. En tant qu'administrateur, je veux voir pour chaque ami : envoyé, distribué, lu, et la date de première ouverture.
48. En tant qu'administrateur, je veux ajouter un ami après le 25 décembre et lui envoyer sa lettre.

### L'exploitation

49. En tant qu'administrateur, je veux que les données personnelles restent hors du dépôt public.
50. En tant qu'administrateur, je veux une sauvegarde chaque nuit, et la preuve qu'elle se restaure.
51. En tant qu'administrateur, je veux livrer une nouvelle version par une seule commande, sans perdre les données ni la session WhatsApp.
52. En tant qu'administrateur, je veux que cette application ne gêne pas les autres projets du serveur.

## Implementation Decisions

**Application**
- Une application Next.js en TypeScript sert la page de l'ami et l'administration. Un processus séparé tient la session WhatsApp et envoie les messages. Les deux partagent une base SQLite et un dossier de données (voix, images, session).
- Toutes les heures sont enregistrées en UTC, et saisies et affichées à l'heure de Paris.

**Lettre**
- La validation fige une copie de la lettre (texte, voix, images). L'ami ne voit jamais que cette copie.
- Avant l'ouverture, toute modification annule la validation. Après l'ouverture, l'administrateur confirme qu'il veut corriger ; l'ami garde la copie précédente jusqu'à la nouvelle validation.
- L'ouverture générale est fixée au 25 décembre 2026 à 11 h, dans la configuration. Pour un ami ajouté ensuite, elle est déjà passée.
- Avant l'ouverture, ou sans copie validée, le serveur ne livre ni le texte, ni la voix, ni les images.
- Le lien personnel contient un jeton aléatoire long. La page n'est pas indexée et n'envoie pas son adresse à d'autres sites.

**Voix**
- La voix est celle de l'auteur, clonée chez ElevenLabs. Toute la lettre est générée en un appel, qui renvoie l'audio et l'heure de chaque caractère. L'application en déduit l'heure de chaque mot : ni Whisper, ni calage manuel.
- Le modèle est un réglage. Le premier ticket de voix vérifie, avec la vraie clé, qu'il accepte la voix clonée, le français et les heures par caractère.
- La page de l'ami n'indique pas que la voix est clonée.

**Page de l'ami**
- L'affichage se déduit à tout instant de la position de lecture de l'audio, jamais d'un minuteur à part.
- Une seule animation : fondu avec léger zoom. L'image reste jusqu'à la suivante.
- Ambiance : papier clair dans une nuit d'hiver, police à empattements, peu d'éléments, pas de musique. La direction est choisie sur deux ou trois maquettes.

**Envois**
- WhatsApp passe par Baileys, relié au compte personnel de l'auteur (voir l'ADR 0001).
- Un envoi est marqué « en cours » avant l'appel à WhatsApp. Si son sort reste inconnu (arrêt, coupure), il devient « incertain », n'est jamais relancé seul, et la file se suspend.
- Après un arrêt, les envois en retard reprennent dans l'ordre, espacés de 20 minutes.
- Une lettre non validée à son heure est retenue, et les suivantes partent normalement. L'administrateur lui donne ensuite une nouvelle heure.
- « Envoyer moi-même » retire l'ami de la file automatique avant d'ouvrir WhatsApp.
- Les alertes apparaissent seulement dans l'administration : pas d'e-mail.
- La première ouverture est notée au toucher de « Ouvrir ma lettre ». L'aperçu du lien par WhatsApp et l'aperçu de l'administrateur ne comptent pas.

**Accès et exploitation**
- Un seul compte administrateur : mot de passe dans la configuration du serveur, session par cookie, essais limités.
- Images JPEG, PNG, WebP et HEIC, converties et réduites à l'arrivée, sans leurs métadonnées (dont le lieu de prise de vue).
- Docker Compose dans un conteneur dédié du serveur, avec son propre HTTPS. La règle ajoutée à l'entrée web partagée n'est posée qu'avec l'accord de l'administrateur.
- Sauvegarde chaque nuit hors du conteneur, gardée 14 jours. Livraison par un script ; GitHub lance seulement les tests.

## Testing Decisions

- Un bon test décrit ce que voit l'ami ou l'administrateur, pas la façon dont le code le fait.
- **Une seule frontière de test : les requêtes HTTP** envoyées à l'application, avec une base et un dossier de données temporaires. Trois éléments sont remplacés, et seulement eux : ElevenLabs, WhatsApp et l'horloge.
- Le processus d'envoi se teste avec la même base : on avance l'horloge, puis on lit les messages reçus par le faux WhatsApp et l'état affiché.
- Cas à couvrir en priorité : rien ne fuit avant l'ouverture, jamais de double envoi après une coupure, pas d'envoi sans validation, images qui suivent leur mot.
- La lecture synchronisée a un test dans un vrai navigateur, avec un court audio : à un instant donné, le bon texte et la bonne image sont affichés.
- Le rendu sur iPhone et Android, la qualité de la voix et un vrai envoi WhatsApp relèvent des tests humains du 23 décembre.
- Le dépôt ne contient encore aucun test d'application : cette version pose le modèle.

## Out of Scope

- L'interview, le narrateur et la transcription par Whisper (version `interview`).
- Plusieurs animations d'image, les vidéos, les GIF et la musique de fond.
- L'enregistrement ou le montage de la voix dans l'application, et le calage manuel des mots.
- Les appels téléphoniques, l'API officielle de WhatsApp, les alertes par e-mail.
- Plusieurs administrateurs, l'inscription ouverte, la protection du lien par mot de passe.
- Le nombre d'écoutes et leur durée.

## Changements apportés aux versions antérieures

Aucun.

## Further Notes

- Le dépôt est public : ni prénom, ni numéro, ni lettre, ni voix, ni image, ni clé, ni session WhatsApp n'y est versé, y compris dans les tickets et les captures.
- Dates : voix clonée et première vraie lettre le 20 décembre ; essai complet le 23 ; lettres validées et WhatsApp vérifié le 24 au soir ; premier envoi le 25 à 11 h.
- Risque accepté : WhatsApp peut bloquer un compte relié à une bibliothèque non officielle. « Envoyer moi-même » reste alors possible depuis un autre compte.
