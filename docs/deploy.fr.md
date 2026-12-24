# Mettre en ligne votre copie

[English](deploy.md) · Français

Vous mettez le site en ligne depuis votre ordinateur, avec un script qui s'affiche dans la langue du système, français ou anglais. Aucun secret n'est dans le dépôt, et le jeton Cloudflare est rangé dans le trousseau macOS. Sur une autre plateforme, adaptez `cloudflareEnv` dans `scripts/cloudflare.mjs` à votre gestionnaire de secrets.

Il vous faut un compte GitHub, un nom de domaine et, sur ce poste, Node et pnpm (voir [« Essayer en local »](../README.fr.md#essayer-en-local)), Google Chrome, GnuPG et la ligne de commande de GitHub, connectée (`gh auth login`).

## La première fois

1. Créez un compte Cloudflare réservé au service, avec une adresse qui ne sert qu'à lui, une clé d'accès (passkey) et la double authentification. L'offre gratuite suffit pour commencer : [security.fr.md](security.fr.md#création-ouverte-à-tous) dit ce qu'elle permet.
2. Achetez le domaine dans ce compte, ou ajoutez sa zone. Dans les options de la zone, désactivez tout ce qui réécrit les pages ou y ajoute quelque chose : Email Address Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Web Analytics, Zaraz, Bot Fight Mode, Speed Brain, et Network Error Logging, qui fait envoyer à Cloudflare des rapports par le navigateur des visiteurs. Le contrôle d'intégrité échouerait sinon, et c'est voulu. Activez Always Use HTTPS : Cloudflare sert la page sans passer par le Worker, et c'est cette option qui la redirige quand on la demande en clair. Exigez au moins TLS 1.2, activez DNSSEC et, comme le domaine n'envoie aucun courriel, publiez une règle DMARC `p=reject` : personne ne pourra écrire en son nom. Pour que `www.<domaine>` mène au site, ajoutez un enregistrement DNS `www` proxifié (un AAAA vers `100::` suffit) et une règle de redirection 301 vers `https://<domaine>` (modèle « Redirect from WWW to root »). Activez enfin Certificate Transparency Monitoring : Cloudflare prévient alors à chaque certificat émis pour le domaine, et un faux certificat permettrait une copie parfaite du site.

   Un sous-domaine du vôtre convient aussi. Mais ces réglages valent pour le domaine entier : regardez d'abord ce qui y vit, surtout le courrier.
3. Forkez ce dépôt sur GitHub, en laissant cochée la case « Copy the `main` branch only ». Dans l'onglet Actions, activez les workflows, que GitHub laisse éteints sur un fork : la CI tourne ensuite à chaque commit sur `main`. Clonez votre fork, puis lancez `pnpm install`. Les étiquettes `deploy-…` de l'original, signées par une autre clé que la vôtre, arrêteraient la mise en ligne : si votre fork les a quand même, `git push --delete origin $(git tag --list 'deploy-*')` les retire.
4. Choisissez qui peut créer des secrets, avec `projectConfig.creation` dans `src/project/config/index.ts`.
   - `"public"`, le réglage livré : tout le monde, depuis la page d'accueil, au plus 10 secrets ou demandes de secret par minute et par adresse IP, et 3 000 par jour pour tout le service, dont 20 Go de fichiers ; quand ce plafond approche, chaque connexion n'a plus droit qu'à une part. Les nombres se règlent dans `limits.creationsPerMinute` (et `ratelimits` de `wrangler.jsonc`, un test vérifie l'accord), dans `limits.daily` et dans `limits.lineShares` ; un test refuse un plafond du jour trop haut pour l'offre gratuite. Il faut alors une adresse où signaler un lien abusif, dans `contact.abuse` : le routage d'e-mails de Cloudflare peut faire suivre `abuse@<domaine>` vers votre boîte, et `pnpm neutralize` efface un secret signalé sans l'ouvrir ; une demande de secret s'efface depuis le tableau de bord. Lisez d'abord ce que cela engage, dans [security.fr.md](security.fr.md#création-ouverte-à-tous).
   - `"private"` : seulement les personnes que Cloudflare Access admet, sur `/new` ; la page d'accueil propose alors un essai qui ne transmet rien. Dans Zero Trust, créez l'équipe : même pour l'offre gratuite, de 50 personnes, Cloudflare demande un moyen de paiement, sans rien débiter. Créez ensuite une application « Self-hosted » sur les chemins `<domaine>/new` et `<domaine>/api/new`, avec une règle qui n'admet que les personnes autorisées à créer des secrets. Notez l'« Application Audience (AUD) Tag ». Le Worker vérifie lui-même le jeton d'Access : si un réglage est faux, la création reste fermée. Le contrôle du site en ligne, qui n'a pas de compte, ne crée alors aucun secret : il vérifie seulement que `/new` ne s'ouvre pas à tout le monde.
5. Remplacez les valeurs de l'instance d'origine par les vôtres. Une valeur oubliée reste celle de l'auteur : vos fichiers, vos visiteurs ou vos signalements iraient chez lui.

   | Fichier | Ce que vous y mettez |
   | --- | --- |
   | `src/project/config/index.ts` | `name.display`, `domain`, `sourceUrl`, `contact.abuse`, `dashboardConfig.domain` et `deployConfig.githubRepo` ; et `comparison` à `false`, parce que la comparaison avec d'autres services parle de l'original |
   | `wrangler.jsonc` | `account_id` (dans le tableau de bord de Cloudflare, Workers & Pages, « Account Details »), le domaine dans `routes` et, si la création est réservée, `ACCESS_TEAM_DOMAIN` et `ACCESS_AUD` |
   | `wrangler.dashboard.jsonc` | le même `account_id`, et l'adresse du tableau de bord dans `routes` |
   | `.github/ISSUE_TEMPLATE/config.yml` | l'adresse où signaler une faille dans votre dépôt ; activez-y « Private vulnerability reporting » |
   | `CODE_OF_CONDUCT.md`, `CODE_OF_CONDUCT.fr.md` | la même adresse que `contact.abuse` |
   | `src/client/features/legal/messages`, `projectConfig.legal` | qui édite et héberge le site, même si la création est réservée : le texte livré est celui d'un particulier qui garde l'anonymat, hébergé par Cloudflare |
   | `README.md`, `docs/security.md` et leurs versions françaises | votre nom, vos images, et votre dépôt dans la commande `gh attestation verify` |

   Sans dépôt public, `sourceUrl` vaut `null` ; si la création est réservée, `contact.abuse` peut l'être aussi. Laissez les noms en `secret-share` : les visiteurs ne les voient pas, et le chiffrement se sert de ce mot. Gardez aussi `LICENSE` tel quel : la licence MIT demande de conserver sa ligne de copyright.

   Le dépôt est livré visible des moteurs de recherche : jusqu'au lancement, mettez `projectConfig.preview.indexed` à `false`. Puis lancez `pnpm preview-image`, qui redessine avec votre nom l'image affichée par une messagerie quand on y colle un lien.
6. Créez une clé réservée aux mises en ligne, sans nom ni adresse : son empreinte, publique, ne mène à aucune de vos identités. gpg demande une phrase de passe ; gardez-la dans votre gestionnaire de mots de passe.

   ```bash
   gpg --quick-generate-key "secret-share deploy" ed25519 sign 2y
   ```

   Mettez son empreinte dans `deployConfig.signingKeyFingerprint` et dans `SIGNING_KEY` de `.github/workflows/integrity.yml` (un test vérifie l'accord), puis exportez sa clé publique, avec laquelle le contrôle quotidien vérifie la signature des déploiements :

   ```bash
   gpg --armor --export-options export-minimal --export-filter "keep-uid=uid = secret-share deploy" --export <empreinte> > .github/deploy-key.asc
   ```

   Avant qu'elle expire, prolongez-la (`gpg --quick-set-expire <empreinte> 2y`) et exportez-la de nouveau.
7. Commitez, poussez, attendez la CI verte.
8. Créez un jeton d'API à partir du modèle « Edit Cloudflare Workers », limité au compte et à la zone du domaine, avec une date d'expiration. Rangez-le dans le trousseau (la commande demande la valeur sans l'afficher) :

   ```bash
   security add-generic-password -a "$USER" -s secret-share-deploy -w
   ```

9. Activez R2 dans le tableau de bord de Cloudflare : il passe par un parcours de commande, une seule fois, et les 10 premiers gigaoctets sont gratuits. Créez ensuite le stockage, dans l'Union européenne :

   ```bash
   CLOUDFLARE_API_TOKEN="$(security find-generic-password -s secret-share-deploy -w)" pnpm exec wrangler r2 bucket create secret-share-blobs --jurisdiction eu
   ```

   Chaque mise en ligne y pose la règle de `r2-lifecycle.json` : le stockage supprime de lui-même tout ce qui a plus de 8 jours. Ce n'est qu'un filet de sécurité, puisque le Worker efface chaque secret bien avant.
10. Lancez la simulation. Elle fait tout ce qui précède la signature, et nomme les outils qui manquent et les valeurs de l'original restées dans les réglages, dans `.github` ou dans le code de conduite. Elle n'essaie ni la signature, ni votre compte Cloudflare : si l'un des deux arrête ensuite la mise en ligne, rien n'est encore en ligne ; corrigez, puis relancez la même commande.

    ```bash
    pnpm deploy:dry-run
    ```

    Puis la mise en ligne :

    ```bash
    pnpm deploy:prod
    ```

    La première fois, le script vous demande aussi un nom en `workers.dev`, qui sera public. Cloudflare en exige un de chaque compte avant tout envoi, même si le site ne s'en sert pas. Attendez la fin pour ouvrir le site, car une adresse toute neuve demandée trop tôt reste introuvable une demi-heure sur votre réseau.
11. Le tableau de bord part en dernier, une fois le site en ligne et contrôlé, et le script affiche alors un lien. Ouvrez-le dans le navigateur où vous voulez créer la passkey : il ne sert qu'une fois, dans l'heure.
12. Activez le contrôle quotidien, « Live site integrity », sur sa propre page de l'onglet Actions : GitHub l'éteint à part sur un fork. Avant la mise en ligne, il échouerait chaque jour.
13. Le site ne répond qu'en HTTPS et demande aux navigateurs de ne plus jamais l'appeler autrement. Pour que ce soit vrai dès la toute première visite, proposez le domaine sur <https://hstspreload.org>. Faites-le seulement si tous ses sous-domaines resteront en HTTPS : en sortir prend des mois.
14. Le jour du lancement, remettez `projectConfig.preview.indexed` à `true` : les pages cessent de demander aux moteurs de recherche de les ignorer, et la construction leur en donne la liste, dans `sitemap.xml`. Le titre, la description et l'image, une par langue, qu'affiche une messagerie quand on y colle un lien viennent de la même configuration ; après avoir changé ce titre ou les couleurs du site, redessinez les images avec `pnpm preview-image`.

Si Cloudflare refuse la juridiction européenne des Durable Objects sur votre offre, passez `DO_JURISDICTION` à `none` dans `wrangler.jsonc` et adaptez le test de configuration. Le stockage R2 reste dans l'Union européenne ; les Durable Objects, qui ne contiennent que des empreintes, des dates et, pour une demande de secret, ses clés et sa réponse chiffrées, ne sont plus épinglés.

## Le tableau de bord

`pnpm deploy:prod` met aussi en ligne un tableau de bord privé, à l'adresse `https://dashboard.<domaine>`. Il dit d'abord, en une phrase, si quelque chose demande votre attention : le site ne répond plus, des visiteurs rencontrent des erreurs, le contrôle quotidien a échoué ou s'est arrêté, la limite du jour approche, l'usage sort de l'ordinaire. Il montre ensuite l'usage des trente derniers jours, en nombres seulement, et efface un lien signalé sans l'ouvrir. Sa page interroge GitHub sans compte, ce qui demande un dépôt public.

Il s'ouvre avec la passkey. Il n'y a ni mot de passe, ni compte à créer. Vous la créez une fois, et votre gestionnaire de mots de passe ou votre appareil la garde. Si vous la perdez, ou pour en changer, `pnpm passkey` donne un nouveau lien, avec le jeton Cloudflare du trousseau. La nouvelle remplace l'ancienne et ferme les sessions ouvertes.

## Les versions suivantes

Commitez, poussez sur `main`, attendez la CI verte, puis lancez `pnpm deploy:prod`. Le script refuse si l'arbre n'est pas propre ou si `main` n'est pas à jour avec GitHub. Il affiche les commits depuis le dernier déploiement, dont il vérifie la signature, et attend que vous tapiez « oui ». Ensuite seulement, il lance les tests, refuse si la CI n'est pas verte ou si vos fichiers construits diffèrent des siens, signe une étiquette `deploy-…` avec votre clé GPG, déploie, vérifie le site en ligne et pousse l'étiquette. S'il s'arrête en route après la signature, relancez la même commande : il reprend cette mise en ligne, sans vous la faire relire ni signer de nouveau.

Le script vient lui-même du dépôt. Si quelqu'un d'autre a pu y pousser du code, regardez ce qui arrive avant de le récupérer : `git fetch`, puis `git diff HEAD origin/main`.

Chaque jour, `.github/workflows/integrity.yml` vérifie la signature du dernier déploiement, le reconstruit, le compare au site en ligne et y essaie deux secrets de test. En cas d'échec, GitHub vous prévient par courriel.

## Recevoir les corrections de l'original

Votre copie ne se met pas à jour toute seule. Indiquez-lui une fois où est l'original :

```bash
git remote add upstream https://github.com/ronael/secret-share.git
```

Ensuite, pour prendre ses dernières corrections, relisez-les avant de les fusionner :

```bash
git fetch --no-tags upstream && git diff main...upstream/main
```

```bash
git merge upstream/main && pnpm install && pnpm check
```

S'il y a un conflit, gardez vos valeurs. Ensuite, mettez le site en ligne comme d'habitude.

## Publier l'outil en ligne de commande

Une copie n'a rien à publier : l'outil de l'original marche avec elle, par `--site https://<domaine>` ou la variable `READONCE_SITE`, et celui que `pnpm build` prépare dans `dist/cli` connaît déjà votre domaine. Pour publier quand même le vôtre, donnez-lui d'abord un nom à lui, dans `cliConfig.command`, et réécrivez `src/cli/README.md` et `src/cli/README.fr.md` : npm refuse un nom déjà pris.

La mise en ligne du site ne le publie pas, c'est à vous de le faire. Augmentez `cliConfig.version` dans `src/project/config/index.ts`, poussez sur `main`, attendez la CI verte, puis, depuis un clone propre de ce commit :

```bash
pnpm build && npm publish ./dist/cli
```

N'oubliez pas le `./`, sinon npm chercherait un dépôt GitHub nommé `dist/cli`.

La première fois, ajoutez aussi `npm install -g readonce` aux deux README de l'outil. La commande n'y est pas encore, parce que quelqu'un d'autre pourrait prendre ce nom avant vous, et elle installerait alors son paquet.
