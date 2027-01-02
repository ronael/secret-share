# Héberger le service sur votre machine

[English](self-hosting.md) · Français

Le service tourne aussi sans Cloudflare, sur une machine à vous, avec Docker et sans compte chez personne. C'est le Worker et le chiffrement du site officiel ; `src/server` leur fournit ce qu'ils attendent de Cloudflare, avec SQLite et des fichiers. Votre site porte votre nom et ne contacte personne : il n'envoie pas de statistiques, et ne cherche pas de mises à jour.

Une règle ne dépend que de vous : ne sauvegardez jamais ses données. Une sauvegarde remise en place rouvrirait [des secrets déjà lus](#ne-sauvegardez-pas-les-données).

## Essayer sur votre ordinateur

```bash
docker run --rm -p 127.0.0.1:8787:8787 \
  -e SITE_NAME="Coffre d'essai" -e SITE_DOMAIN=localhost \
  -e SITE_OPERATOR="Votre nom" -e SITE_CONTACT=vous@exemple.fr \
  ghcr.io/ronael/secret-share
```

Le site s'ouvre sur <http://localhost:8787>, pour cet ordinateur seulement. Ctrl+C l'arrête, et efface ce qu'il gardait.

## Installer sur un serveur

Il vous faut :

- Docker 26 ou plus récent, avec Compose ;
- un nom de domaine réservé au service, comme `secrets.exemple.fr`, qui mène déjà à cette machine. Ses pages demandent aux navigateurs de n'utiliser que HTTPS, pendant deux ans, pour ce nom et tous ses sous-domaines : ne lui donnez donc pas `exemple.fr` en entier ;
- les ports 80 et 443, ouverts et libres. Si un proxy s'en sert déjà, voyez [plus bas](#avec-un-proxy-déjà-en-place) ;
- 512 Mo de mémoire, et 2 Go de disque en plus des fichiers que vous recevrez.

Sur le serveur, créez un dossier pour le service, et téléchargez-y `compose.yaml` :

```bash
mkdir secret-share && cd secret-share
curl -fO https://raw.githubusercontent.com/ronael/secret-share/main/compose.yaml
```

Écrivez à côté un fichier `.env` avec vos valeurs :

```ini
SITE_NAME=Coffre de l'Atelier
SITE_DOMAIN=secrets.exemple.fr
SITE_OPERATOR=Atelier Dupont
SITE_CONTACT=contact@exemple.fr
```

Puis lancez :

```bash
docker compose up -d
```

Deux conteneurs démarrent, et reviendront seuls quand la machine redémarrera : le service, qui ne peut joindre personne, et Caddy, le proxy par où passent les visiteurs, qui obtient lui-même le certificat HTTPS. L'image du service vient de GitHub ; vous pouvez aussi [la vérifier, ou la construire vous-même](#doù-vient-limage).

Si le site ne répond pas, `docker compose logs` dit pourquoi : un réglage écrit de travers, ou un nom de domaine qui ne mène pas encore ici.

## Mettre à jour

```bash
curl -fO https://raw.githubusercontent.com/ronael/secret-share/main/compose.yaml
docker compose pull && docker compose up -d
```

La nouvelle version se télécharge pendant que l'ancienne répond, puis prend sa place. Les visiteurs patientent à cet instant, sans voir d'erreur ; un envoi de fichier en cours va jusqu'au bout, et les secrets qui attendent s'ouvrent encore ensuite.

La première ligne compte aussi : `compose.yaml` dit quelle version de Caddy installer, et comment la régler. Elle remplace ce fichier. Vos propres changements vont donc dans `.env`, ou dans un `compose.override.yaml` à côté.

Pour revenir à une version d'avant, ajoutez son nom à `.env`, par exemple `SITE_VERSION=deploy-20270102-0139`, puis lancez `docker compose up -d`. Chaque version a le nom d'une [étiquette du dépôt](https://github.com/ronael/secret-share/tags) ; celle de cet exemple est la première à avoir une image. Sans cette ligne, vous suivez les mises à jour. `docker image prune` rend la place que prennent les anciennes versions.

Votre site ne vous préviendra pas d'une nouvelle version. Abonnez un lecteur de flux à <https://github.com/ronael/secret-share/tags.atom> : chaque mise en ligne du site officiel y apparaît.

## D'où vient l'image

Après chaque mise en ligne du site officiel, GitHub construit l'image depuis le code public, vérifie qu'elle n'ajoute que le service et ses licences à celle dont elle part, puis la signe. Avec [sa ligne de commande](https://cli.github.com), en version 2.102.0 ou plus récente, et un compte, n'importe lequel, vous pouvez vous en assurer avant d'installer :

```bash
gh attestation verify oci://ghcr.io/ronael/secret-share:latest --repo ronael/secret-share --signer-workflow ronael/secret-share/.github/workflows/image.yml --source-ref refs/heads/main
```

Vous préférez la construire vous-même ? Clonez le dépôt (`git clone https://github.com/ronael/secret-share`) au lieu de télécharger `compose.yaml`. À l'installation, puis à chaque mise à jour, lancez-y :

```bash
git pull
docker build --build-arg SOURCE_COMMIT=$(git rev-parse HEAD) --tag ghcr.io/ronael/secret-share . &&
  docker compose up -d
```

Comptez 1 Go de disque en plus. `docker builder prune` rend cette place, et la construction suivante sera alors plus longue. `SOURCE_COMMIT` ne sert qu'à écrire la version au bas des pages. Quant à `docker compose pull`, il remettrait l'image de GitHub à la place de la vôtre.

## Régler

Ces valeurs vont dans `.env`. Après un changement, `docker compose up -d` les applique.

| Réglage | Ce qu'il dit |
| --- | --- |
| `SITE_NAME` | Le nom du site, en haut de chaque page. Quarante signes au plus. |
| `SITE_DOMAIN` | Son adresse, sans `https://`. Le service refuse de répondre sous un autre nom. |
| `SITE_OPERATOR` | La personne ou l'organisation qui le tient, nommée dans les mentions légales. |
| `SITE_CONTACT` | L'adresse e-mail où vous écrire et vous signaler un lien. Tout visiteur la voit. |
| `SITE_LEGAL_URL` | Facultatif. L'adresse de vos propres mentions légales, vers lesquelles celles du site renverront. |
| `CREATION_FROM` | Facultatif. Les réseaux d'où l'on peut créer un secret ou une demande, séparés par des espaces. |

La licence MIT vous donne le code, pas le nom « Read Once Secret » ni son logo, qui désignent le site officiel. Le service refuse donc ce nom, et montre un cadenas à la place du logo : vos visiteurs savent ainsi chez qui ils sont.

Sans `CREATION_FROM`, tous ceux qui peuvent joindre votre adresse peuvent créer un secret, jusqu'à 10 par minute depuis une même connexion. Avec `CREATION_FROM=192.168.0.0/16 203.0.113.7`, il faut venir de ce réseau ou de cette adresse. Les autres ouvrent encore un lien et répondent à une demande ; s'ils essaient de créer, la page leur dit que le site bloque leur connexion.

Le service accepte jusqu'à 20 Go de fichiers par jour. Il refuse les envois dès qu'il reste moins de 1 Go sur le disque, et rend encore ce qu'il garde.

## Effacer un lien signalé

```bash
docker compose exec site node main.mjs erase
```

La commande demande le lien, puis efface le secret ou la demande sans l'ouvrir. Collez-le quand elle le demande, jamais dans la commande elle-même : il resterait, avec sa clé, dans l'historique du terminal.

## Avec un proxy déjà en place

Si un proxy HTTPS tourne déjà sur la machine, laissez Caddy de côté. S'il a déjà démarré ici, lancez d'abord `docker compose down`, qui garde vos données. Écrivez ensuite, à côté de `compose.yaml`, un fichier `compose.override.yaml` :

```yaml
services:
  site:
    networks: [outside]
    ports: ["127.0.0.1:8787:8787"]
  proxy:
    profiles: [caddy]
```

Les commandes restent les mêmes, et seul le service démarre. Ce port lui donne aussi une route vers l'extérieur, qu'il n'a pas derrière Caddy : il ne s'en sert pas, mais seul son code le garantit. Votre proxy doit mener à `http://127.0.0.1:8787`, et :

- transmettre l'en-tête `Host` tel quel ;
- ajouter l'adresse du visiteur à la fin de `X-Forwarded-For`. Le service ne croit que cette dernière adresse : un visiteur peut écrire les autres ;
- laisser passer des requêtes de 10 Mo ;
- renvoyer HTTP vers HTTPS ;
- ne pas tenir de journal des accès. Les mentions légales du site disent qu'il n'y en a pas.

`CREATION_FROM` ne règle que Caddy. Ici, c'est à votre proxy de refuser `/api/new/` à ceux qui ne doivent rien créer, en répondant 403. À chaque mise à jour, vos visiteurs verront aussi son erreur une seconde ou deux, là où Caddy les fait patienter.

Ces trois configurations ont été essayées, avec un fichier de 100 Mo dans chaque sens. Avec nginx :

```nginx
server {
  listen 80;
  listen [::]:80;
  server_name secrets.exemple.fr;
  access_log off;
  return 301 https://$host$request_uri;
}

server {
  listen 443 ssl;
  listen [::]:443 ssl;
  server_name secrets.exemple.fr;
  ssl_certificate /etc/ssl/secrets/fullchain.pem;
  ssl_certificate_key /etc/ssl/secrets/privkey.pem;
  access_log off;
  client_max_body_size 10m;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_request_buffering off;
  }
}
```

Avec Apache :

```apache
<VirtualHost *:80>
  ServerName secrets.exemple.fr
  CustomLog /dev/null common
  Redirect permanent / https://secrets.exemple.fr/
</VirtualHost>

<VirtualHost *:443>
  ServerName secrets.exemple.fr
  CustomLog /dev/null common
  SSLEngine on
  SSLCertificateFile /etc/ssl/secrets/fullchain.pem
  SSLCertificateKeyFile /etc/ssl/secrets/privkey.pem

  ProxyPreserveHost On
  ProxyPass / http://127.0.0.1:8787/
</VirtualHost>
```

Avec Traefik, qui ne tient pas de journal des accès par défaut :

```yaml
http:
  routers:
    secrets:
      rule: Host(`secrets.exemple.fr`)
      entryPoints: [websecure]
      service: secrets
      tls: {}
  services:
    secrets:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:8787
```

## Sans Docker

Il faut Node 24, sur Linux ou macOS, et pnpm par Corepack (`corepack enable`) pour construire. Windows n'a pas été essayé.

```bash
git clone https://github.com/ronael/secret-share && cd secret-share
pnpm install --frozen-lockfile && pnpm build
SITE_NAME="Coffre d'essai" SITE_DOMAIN=localhost \
  SITE_OPERATOR="Votre nom" SITE_CONTACT=vous@exemple.fr pnpm start
```

Sur un serveur, `dist/server` suffit : copiez-le, puis lancez `node main.mjs` avec un compte qui ne sert qu'à lui. Il s'arrête proprement quand systemd, ou ce qui le garde en marche chez vous, le lui demande. Quatre réglages de plus :

| Réglage | Par défaut | Ce qu'il dit |
| --- | --- | --- |
| `PORT` | `8787` | Le port où le service écoute. |
| `BIND_ADDRESS` | `127.0.0.1` | L'adresse où il écoute : cette machine seulement. |
| `DATA_DIR` | `data` | Le dossier des données, dans celui d'où vous le lancez. Il est créé au besoin, lisible par ce seul compte. Mettez-le sur un disque de la machine, jamais sur un partage réseau. |
| `ADDRESS_HEADER` | aucun | L'en-tête où votre proxy écrit l'adresse du visiteur, d'habitude `X-Forwarded-For`. Ne le déclarez que derrière un proxy, et ne laissez alors personne joindre le service sans passer par lui : chacun choisirait son adresse. |

Un lien signalé s'efface avec `node main.mjs erase`, et le même `DATA_DIR`.

## Ailleurs

L'image tourne aussi là où un conteneur garde un disque : un NAS, Kubernetes, ou une plateforme comme Coolify. Cela n'a pas été essayé. Il lui faut ses quatre réglages, `ADDRESS_HEADER=X-Forwarded-For`, un proxy HTTPS devant le port 8787, et un volume sur `/data`, sur un vrai disque. Si ce volume est un dossier de la machine, donnez-le au compte 65532. N'en lancez jamais deux sur les mêmes données : le second refuse de démarrer.

Vercel, Netlify et les autres hébergements sans disque ne conviennent pas.

## Ne sauvegardez pas les données

Remettre une sauvegarde en place rend leur contenu aux secrets lus depuis : leurs liens s'ouvriraient une seconde fois. Excluez le volume `secret-share_data`, ou votre `DATA_DIR`, des sauvegardes, des instantanés du disque et des copies de machines virtuelles. Vous n'y perdez presque rien : un secret vit 7 jours au plus, et rien d'autre n'est rangé là.

Si vous restaurez quand même une machine entière, supprimez ces données avant de relancer le service. Avec Docker, `docker compose down -v` supprime tout, certificat compris.

## Ce qui change par rapport au site officiel

Le chiffrement et ses limites restent ceux que décrit [security.fr.md](security.fr.md). Ce qui l'entoure change :

- Personne ne vérifie vos pages chaque jour. Quelqu'un qui prend la main sur la machine peut servir une page modifiée, qui lirait les secrets créés ou ouverts ensuite.
- Il n'y a pas de tableau de bord, donc ni chiffres ni alerte.
- Tout tient sur une machine. Si elle s'arrête, le service aussi ; si son disque meurt, les secrets en attente sont perdus.
- Rien n'absorbe une attaque par saturation, sinon ce que vous mettez devant.
- Votre site demande aux moteurs de recherche de ne pas l'indexer.

S'il s'arrête net, même au milieu d'une écriture, le service reprend au lancement suivant sans rien donner deux fois, et ce qui a expiré entre-temps s'efface avant la première réponse.

L'[outil en ligne de commande](../src/cli/README.fr.md) fonctionne aussi avec votre site : donnez-lui son adresse avec `--site`.

## Ce qui reste sur le disque

Une fois un secret lu, son fichier chiffré est supprimé aussitôt. La base SQLite n'a jamais eu que des empreintes, des tailles et des dates et, pour une demande de secret, ses clés et sa réponse, chiffrées ; ce qu'elle efface est remplacé par des zéros, mais son journal, vidé toutes les heures, peut en garder une copie jusque-là. Elle retient ensuite 30 jours l'adresse du secret et la raison de sa fin, pour pouvoir la dire à qui rouvre le lien, et 60 jours les totaux de chaque journée.

Supprimer un fichier n'efface pourtant pas ses octets : le disque les garde jusqu'à ce qu'autre chose prenne leur place, et sur un SSD personne ne peut promettre mieux. Ces octets sont chiffrés, et la clé n'est que dans le lien : pour les lire, il faudrait le disque et le lien à la fois. Chiffrez le disque de la machine, et ils ne se liront plus une fois qu'il sera retiré ou vendu.
