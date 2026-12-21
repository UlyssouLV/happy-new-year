# Feuille de route de dev

## Déjà livré

- **0.1.0** — La lettre (`lettre`, [#1](https://github.com/UlyssouLV/happy-new-year/issues/1), [spec](../../specs/lettre.md)) : chaque ami a un lien personnel vers une lettre écrite pour lui, fermée jusqu’au 25 décembre 2026 à 11 h. Le texte s’écrit au rythme de la voix clonée de l’auteur et des photos apparaissent sur les mots choisis. L’administrateur écrit, génère la voix, place les photos, valide et programme les messages WhatsApp, puis suit chaque envoi jusqu’à la première ouverture ; une panne suspend la file.

## Prochaine : Pauses et vidéos dans la lettre

**État.** Ouvrable.

**Nom.** `pauses-et-videos`

**Type.** mineure

**N° prévu.** **0.2.0**

**Objectif.** Dans la lettre, l’auteur place sur un mot une pause de la durée qu’il veut ou une vidéo : la voix s’arrête, la vidéo se joue avec son son, puis la voix reprend. Les vidéos s’envoient telles qu’elles sortent du téléphone, jusqu’à 5 Go, et se lisent partout. La lettre ne s’ouvre que lorsque sa lecture est garantie sans coupure. L’administrateur peut repasser une lettre validée en brouillon, et le serveur installe seul chaque nouvelle version, jamais pendant un envoi. Livrée avant l’essai du 23 décembre 2026.

**Bloquée par.** Aucune.

**Hors périmètre.**

- Couper, monter ou régler le volume d’une vidéo ; les sous-titres.
- La musique de fond et d’autres animations que le fondu.
- Un webhook GitHub.

## Ensuite : L’interview

**État.** Ouvrable.

**Nom.** `interview`

**Type.** mineure

**N° prévu.** **0.3.0**

**Objectif.** Le 30 décembre 2026 à 18 h, chaque ami est invité à répondre face caméra, depuis son téléphone ou son ordinateur. Un narrateur explique le principe et ce que deviennent les réponses, pose huit questions écrites à l’avance et deux relances au plus, puis remercie l’ami à partir de ce qu’il a dit. Chaque réponse est envoyée dès qu’elle est validée, et le lien reprend à la question suivante après une interruption. Une seule relance WhatsApp part le 4 janvier 2027 à ceux qui n’ont pas terminé ; la clôture est le 5 janvier, et l’administrateur peut rouvrir un lien. Il peut revoir toutes les interviews. Essai complet avec un ami le 29 décembre.

**Bloquée par.**

- **lettre** — les amis, leurs liens personnels, l’envoi WhatsApp et la mise en ligne n’existent pas encore.

**Hors périmètre.**

- Le bilan de fin 2027 et le comparatif.
- Le partage des réponses entre amis.
- L’interview sans caméra.

## Plus tard (pas encore planifié)

### Bilan de fin d’année

Recontacter les amis fin 2027, leur montrer leurs réponses et comparer. Les interviews sont rangées par ami et par édition dès la première année.
