# Feuille de route de dev

## Déjà livré

- **0.1.0** — La lettre (`lettre`, [#1](https://github.com/UlyssouLV/happy-new-year/issues/1), [spec](../../specs/lettre.md)) : chaque ami a un lien personnel vers une lettre écrite pour lui, fermée jusqu’au 25 décembre 2026 à 11 h. Le texte s’écrit au rythme de la voix clonée de l’auteur et des photos apparaissent sur les mots choisis. L’administrateur écrit, génère la voix, place les photos, valide et programme les messages WhatsApp, puis suit chaque envoi jusqu’à la première ouverture ; une panne suspend la file.
- **0.2.0** — Pauses et vidéos dans la lettre (`pauses-et-videos`, [#12](https://github.com/UlyssouLV/happy-new-year/issues/12), [spec](../../specs/pauses-et-videos.md)) : l’auteur place sur un mot une pause de la durée qu’il veut ou une vidéo ; la voix s’arrête, puis reprend. Les vidéos s’envoient jusqu’à 5 Go, avec reprise après une coupure, et sont converties pour se lire partout. Un cachet de cire se remplit, puis la lettre s’ouvre quand sa lecture est garantie sans coupure. L’administrateur peut repasser une lettre validée en brouillon, et le serveur installe seul chaque nouvelle version, jamais pendant un envoi. Le son des vidéos sans nouveau toucher et l’attente en 4G n’ont pas été essayés sur de vrais téléphones.

## Prochaine : L’interview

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
