# WhatsApp passe par une bibliothèque non officielle

Les messages partent du compte personnel de l'auteur, relié par Baileys comme un appareil WhatsApp Web. L'API officielle de Meta demande un compte professionnel, un numéro dédié et un modèle de message approuvé, dans un délai que nous ne maîtrisons pas avant le 25 décembre 2026. De plus, un lien envoyé par un numéro inconnu ressemblerait à une arnaque.

## Options écartées

- **API officielle** : délai d'approbation incertain, et message venu d'un autre numéro.
- **Envoi à la main** : sûr, mais l'auteur devrait agir toutes les 20 minutes. Il reste le secours (« Envoyer moi-même »).

## Conséquences

- L'usage automatisé est contraire aux conditions de WhatsApp : le compte peut être bloqué. Ce risque est accepté pour peu de messages, espacés, vers des contacts existants.
- La session WhatsApp donne accès au compte : elle reste sur le serveur et n'est jamais versée dans le dépôt.
- Un envoi au sort incertain n'est jamais répété automatiquement.
