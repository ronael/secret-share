# Pli scellé

Un service pour transmettre un mot de passe, un texte ou un fichier qui ne s'ouvre qu'une fois. Le contenu est chiffré dans le navigateur de l'expéditeur, la clé voyage dans le lien après le `#`, que les navigateurs n'envoient jamais au serveur. Le serveur ne stocke que du chiffré, efface tout à la première lecture ou à l'expiration, et ne peut rien déchiffrer, même s'il est compromis. « Pli scellé » est un nom de travail : il se change dans `src/project/config/index.ts`.

Le service tourne sur Cloudflare (Worker, un Durable Object par secret, stockage R2 dans l'Union européenne), dans un compte dédié. Il ne dépend d'aucun VPS. Le détail de ce qui reste protégé et de ce qui ne l'est pas est dans [docs/securite.md](docs/securite.md).

## Essayer en local

Node 22 ou plus récent. Dans ce dossier, `pnpm` prend la version épinglée dans `package.json`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

La page de création est sur http://localhost:8787/new. En local seulement, `.dev.vars` lève la vérification Cloudflare Access ; le Worker ne l'accepte que pour une adresse localhost.

`pnpm check` lance tout ce que la CI lance : types, tests du chiffrement sous Node, tests du Worker dans le runtime de Cloudflare, construction.

## Comment c'est rangé

Le chiffrement est dans `src/crypto` (WebCrypto seulement, aucune dépendance), le protocole partagé dans `src/shared`, le Worker et le Durable Object dans `src/worker`, l'interface dans `src/client` (créer et ouvrir, chacun avec son adaptateur HTTP, son cas d'usage, son état et sa vue). Tout ce qui définit l'application tient dans `src/project/config/index.ts`. Un test vérifie ces frontières, un autre que le domaine de la configuration et celui de `wrangler.jsonc` concordent.

La construction n'est pas minifiée : n'importe qui peut relire le code servi, le reconstruire et comparer les empreintes de `dist/manifest.json` à celles du site.

## Première mise en ligne

Tout se fait depuis votre Mac. Aucun secret n'est dans le dépôt : le seul jeton vit dans le trousseau macOS.

1. Créez le compte Cloudflare dédié, avec une adresse qui ne sert qu'à lui, une clé d'accès (passkey) et la double authentification.
2. Achetez le domaine dans ce compte (ou ajoutez sa zone). Dans les options de la zone, désactivez tout ce qui réécrit les pages : Email Address Obfuscation, Rocket Loader, l'injection de Web Analytics, Zaraz. Le contrôle d'intégrité échouerait sinon, et c'est voulu.
3. Dans Zero Trust, créez l'équipe, puis une application « Self-hosted » sur les chemins `<domaine>/new` et `<domaine>/api/new`, avec une règle qui n'autorise que votre adresse. Notez l'« Application Audience (AUD) Tag ». Le Worker vérifie lui-même le jeton d'Access : une erreur de réglage bloque la création, elle ne l'ouvre pas.
4. Créez un jeton d'API à partir du modèle « Edit Cloudflare Workers », limité au compte dédié et à la zone du domaine, avec une date d'expiration. Rangez-le dans le trousseau (la commande demande la valeur sans l'afficher) :

   ```bash
   security add-generic-password -a "$USER" -s secret-share-deploy -w
   ```

5. Créez le stockage dans l'UE et ses règles de nettoyage (filet de sécurité : le Worker efface chaque secret bien avant) :

   ```bash
   CLOUDFLARE_API_TOKEN="$(security find-generic-password -s secret-share-deploy -w)" pnpm exec wrangler r2 bucket create secret-share-blobs --jurisdiction eu
   ```

   ```bash
   CLOUDFLARE_API_TOKEN="$(security find-generic-password -s secret-share-deploy -w)" pnpm exec wrangler r2 bucket lifecycle add secret-share-blobs purge --expire-days 8 --abort-multipart-days 1 -J eu
   ```

6. Créez le dépôt GitHub et poussez `main` : la CI tourne à chaque commit.
7. Renseignez les valeurs que le script de mise en ligne réclame : `account_id`, le domaine (dans `wrangler.jsonc` et dans `projectConfig.domain`), `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `deployConfig.githubRepo`, et `projectConfig.sourceUrl` si le dépôt est public. Commitez, poussez, attendez la CI verte.
8. Lancez la simulation, puis la mise en ligne :

   ```bash
   pnpm deploy:dry-run
   ```

   ```bash
   pnpm deploy:prod
   ```

Si Cloudflare refuse la juridiction UE des Durable Objects sur votre offre, passez `DO_JURISDICTION` à `none` dans `wrangler.jsonc` et adaptez le test de configuration : le stockage R2 reste dans l'UE, mais les Durable Objects (qui ne contiennent que des empreintes et des dates) ne sont plus épinglés.

## Les versions suivantes

Commitez, poussez sur `main`, attendez la CI verte, puis `pnpm deploy:prod`. Le script refuse si l'arbre n'est pas propre, si `main` n'est pas à jour avec GitHub, si la CI n'est pas verte ou si vos fichiers construits diffèrent des siens. Il affiche les commits depuis le dernier déploiement, attend « oui », signe une étiquette `deploy-…` avec votre clé GPG, déploie, vérifie le site en ligne et pousse l'étiquette.

Chaque jour, `.github/workflows/integrity.yml` reconstruit le dernier déploiement signé et compare le site en ligne. Un échec vous arrive par courriel.
