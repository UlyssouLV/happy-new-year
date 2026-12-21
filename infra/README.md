# Mise en ligne

L'application tourne dans un conteneur Incus à part, sous Docker Compose, avec son propre Caddy pour le HTTPS. Le dépôt étant public, ni le serveur, ni le domaine, ni les secrets n'y sont écrits.

| Fichier | Rôle |
|---|---|
| `../scripts/livrer.sh` | Livre une version, depuis le poste de l'administrateur |
| `installer.sh` | Lancé dans le conteneur par `livrer.sh` : construit, remplace, attend que l'application réponde |
| `preparer.sh` | Crée et prépare le conteneur, une fois, sur l'hôte |
| `caddy/Caddyfile` | Le HTTPS, son certificat et l'adresse réelle du visiteur |
| `systemd/` | La sauvegarde de chaque nuit, à 3 h 30 à Paris |
| `../compose.production.yaml` | Ce que la production ajoute à `compose.yaml` |

## Livrer une version

```sh
./scripts/livrer.sh
```

Il lit `.env.livraison`, à la racine et ignoré par git :

```sh
SERVEUR=<alias SSH du serveur>
CONTENEUR=happy-new-year
```

Une construction ratée laisse l'ancienne version en place. Les données, dont la session WhatsApp, sont dans le volume Docker `happy-new-year_donnees`, que la livraison ne touche pas.

## La configuration du serveur

Elle est dans `/opt/happy-new-year/code/.env`, dans le conteneur, lisible par root seulement. `preparer.sh` y tire un mot de passe d'administration. Pour le lire ou le changer, sur l'hôte :

```sh
incus exec <conteneur> -- nano /opt/happy-new-year/code/.env
incus exec <conteneur> --cwd /opt/happy-new-year/code -- docker compose up -d --wait
```

La clé ElevenLabs et l'identifiant de la voix s'y ajoutent de la même façon : `ELEVENLABS_CLE` et `ELEVENLABS_VOIX`, voir `.env.example`.

## Le processus d'envoi

Le service `expediteur` tient la session WhatsApp et envoie les messages. Il partage le volume de données avec l'application, et il ne doit tourner qu'à un seul endroit à la fois. L'administrateur relie son compte depuis le tableau de l'administration, par « Relier WhatsApp ».

```sh
incus exec <conteneur> --cwd /opt/happy-new-year/code -- docker compose logs expediteur   # ni nom, ni numéro
incus exec <conteneur> --cwd /opt/happy-new-year/code -- docker compose stop expediteur   # tout suspendre
```

Une livraison le redémarre : la session est gardée, et un envoi en cours se termine d'abord. Après un arrêt, les envois en retard reprennent dans l'ordre, toutes les 20 minutes. Si l'arrêt a interrompu un envoi, ou si la session est perdue, la file attend « Reprendre la file » dans l'administration.

## Préparer un serveur

```sh
ssh <serveur> 'bash -s -- <conteneur> https://<domaine>' < infra/preparer.sh
```

Le conteneur n'écoute que sur la boucle locale de l'hôte : `127.0.0.1:10081` (HTTP) et `127.0.0.1:10444` (HTTPS).

## L'entrée web partagée

Elle sert aussi d'autres projets : **ne la modifier qu'avec l'accord de l'administrateur**. C'est un HAProxy, dans son propre conteneur, qui passe les connexions sans les déchiffrer et annonce l'adresse du visiteur (PROXY protocol).

Deux redirections Incus l'amènent à l'hôte :

```sh
incus config device add <entrée> happy-new-year-http proxy bind=instance listen=tcp:127.0.0.1:10081 connect=tcp:127.0.0.1:10081
incus config device add <entrée> happy-new-year-https proxy bind=instance listen=tcp:127.0.0.1:10444 connect=tcp:127.0.0.1:10444
```

Et, dans sa configuration, avant les règles des autres projets :

```haproxy
# frontend http
use_backend happy_new_year_http if { req.hdr(host),host_only,lower,rtrim(.) -m str <domaine> }
# frontend https
use_backend happy_new_year_https if { req.ssl_sni,lower -m str <domaine> }

backend happy_new_year_http
	server frontal 127.0.0.1:10081
backend happy_new_year_https
	server frontal 127.0.0.1:10444
```

Ce fichier appartient à un autre projet, dont le script d'installation le remplace : la règle doit aussi être dans le dépôt de ce projet, sinon elle disparaît à son prochain passage.

## Les sauvegardes

Chaque nuit, une copie complète du dossier de données part dans `/srv/happy-new-year/sauvegardes/<date>` sur l'hôte, hors du conteneur. Celles de plus de 14 jours sont supprimées. Elles restent sur les disques du serveur : elles protègent d'une erreur ou de la perte du conteneur, pas de la perte du serveur.

```sh
incus exec <conteneur> -- systemctl start happy-new-year-sauvegarde     # en faire une maintenant
incus exec <conteneur> -- journalctl -u happy-new-year-sauvegarde       # lire le résultat
```

La session WhatsApp (`whatsapp.sqlite`) n'y est pas : elle donne accès au compte.

Une vidéo encore en envoi ou en conversion n'y est pas non plus : après une restauration, l'administration demande de la renvoyer.

Pour relire une sauvegarde à part, sans toucher à la production, dans le conteneur :

```sh
cd /opt/happy-new-year/code
cp -a /srv/happy-new-year/sauvegardes/<date> /root/relecture && chown -R 1000:1000 /root/relecture
docker compose run --rm --no-deps -v /root/relecture:/donnees -p 127.0.0.1:3999:3000 application
```

L'application y répond sur le port 3999. Supprimer ensuite `/root/relecture`.

Pour restaurer en production, dans le conteneur. Les données actuelles sont remplacées ; la première ligne les sauvegarde :

```sh
cd /opt/happy-new-year/code
systemctl start happy-new-year-sauvegarde
docker compose stop application expediteur
docker compose run --rm --no-deps application sh -c 'find /donnees -mindepth 1 -delete && cp -a /sauvegardes/<date>/. /donnees/'
docker compose up -d --wait
```

Après une restauration, WhatsApp est à relier de nouveau, et la file est suspendue si le compte était connecté lors de la sauvegarde. **Avant de le relier**, vérifier le tableau des envois : un message parti depuis la sauvegarde y est encore « Prévu » et partirait une seconde fois. Lui donner une heure lointaine, puis toucher « Reprendre la file ».
