# Mettre en ligne votre copie

[English](deploy.md) · Français

Cette page met votre copie chez Cloudflare. Pour l'installer sur une machine à vous, avec Docker, voyez [self-hosting.fr.md](self-hosting.fr.md).

La mise en ligne tourne sur GitHub, une fois que vous l'avez approuvée, depuis votre téléphone si vous voulez. Aucun secret n'est dans le dépôt : le jeton Cloudflare est rangé dans ses réglages, sur GitHub, qui ne le donne qu'à ce que vous avez approuvé. Les scripts s'affichent dans la langue du système, français ou anglais.

Il vous faut un compte GitHub, un nom de domaine et, sur votre ordinateur, Node et pnpm (voir [« Essayer en local »](../README.fr.md#essayer-en-local)), Google Chrome et la ligne de commande de GitHub, connectée (`gh auth login`).

## La première fois

1. Créez un compte Cloudflare réservé au service, avec une adresse qui ne sert qu'à lui, une clé d'accès (passkey) et la double authentification. L'offre gratuite suffit pour commencer : [security.fr.md](security.fr.md#création-ouverte-à-tous) dit ce qu'elle permet.
2. Achetez le domaine dans ce compte, ou ajoutez sa zone. Dans les options de la zone, désactivez tout ce qui réécrit les pages ou y ajoute quelque chose : Email Address Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Web Analytics, Zaraz, Bot Fight Mode, Speed Brain, et Network Error Logging, qui fait envoyer à Cloudflare des rapports par le navigateur des visiteurs. Le contrôle d'intégrité échouerait sinon, et c'est voulu. Activez Always Use HTTPS : Cloudflare sert la page sans passer par le Worker, et c'est cette option qui la redirige quand on la demande en clair. Exigez au moins TLS 1.2, activez DNSSEC et, comme le domaine n'envoie aucun courriel, publiez une règle DMARC `p=reject` : personne ne pourra écrire en son nom. Pour que `www.<domaine>` mène au site, ajoutez un enregistrement DNS `www` proxifié (un AAAA vers `100::` suffit) et une règle de redirection 301 vers `https://<domaine>` (modèle « Redirect from WWW to root »). Activez enfin Certificate Transparency Monitoring : Cloudflare prévient alors à chaque certificat émis pour le domaine, et un faux certificat permettrait une copie parfaite du site.

   Créez aussi la règle de débit que permet l'offre gratuite (Security rules, « Rate limiting rules »), pour les seules adresses qui réveillent un Worker :

   ```text
   starts_with(http.request.uri.path, "/api/") or http.request.uri.path in {"/" "/new" "/404" "/404.html"}
   ```

   Au-delà de 50 requêtes en 10 secondes depuis une même adresse IP, qu'elle bloque cette adresse pendant 10 secondes. Personne ne va si vite, même pour envoyer 100 Mo. Sans elle, un script épuise en un quart d'heure les 100 000 requêtes du jour, que le site et le tableau de bord se partagent. L'offre gratuite ne distingue pas les sous-domaines : `/` y est pour la page du tableau de bord.

   Un sous-domaine du vôtre convient aussi. Mais ces réglages valent pour le domaine entier : regardez d'abord ce qui y vit, surtout le courrier.
3. Forkez ce dépôt sur GitHub, en laissant cochée la case « Copy the `main` branch only ». Dans l'onglet Actions, activez les workflows, que GitHub laisse éteints sur un fork : la CI tourne ensuite à chaque commit sur `main`. Clonez votre fork, puis lancez `pnpm install`. Les étiquettes `deploy-…` de l'original retracent ses mises en ligne, pas les vôtres, et la vôtre s'arrêterait dessus : si votre fork les a quand même, `git push --delete origin $(git tag --list 'deploy-*')` les retire.
4. Choisissez qui peut créer des secrets, avec `creation` dans `src/project/config/instance.ts`, le fichier de tout ce qui distingue un site d'un autre.
   - `"public"`, le réglage livré : tout le monde, depuis la page d'accueil, au plus 10 secrets ou demandes de secret par minute et par adresse IP, et 3 000 par jour pour tout le service, dont 20 Go de fichiers ; quand ce plafond approche, chaque connexion n'a plus droit qu'à une part. Les nombres se règlent dans `limits.creationsPerMinute` (et `ratelimits` de `wrangler.jsonc`, un test vérifie l'accord), dans `daily` et dans `limits.lineShares` ; un test refuse un plafond du jour trop haut pour l'offre gratuite. Avec l'offre payante, relevez aussi `callsPerDay`, le nombre de requêtes par jour : la création ferme à 90 % de ce nombre. Ouverte à tous, elle demande une adresse où signaler un lien abusif, dans `contact` : le routage d'e-mails de Cloudflare peut faire suivre `abuse@<domaine>` vers votre boîte, et `pnpm neutralize` efface un secret signalé sans l'ouvrir ; une demande de secret s'efface depuis le tableau de bord. Lisez d'abord ce que cela engage, dans [security.fr.md](security.fr.md#création-ouverte-à-tous).
   - `"private"` : seulement les personnes que Cloudflare Access admet, sur `/new` ; la page d'accueil propose alors un essai qui ne transmet rien. Dans Zero Trust, créez l'équipe : même pour l'offre gratuite, de 50 personnes, Cloudflare demande un moyen de paiement, sans rien débiter. Créez ensuite une application « Self-hosted » sur les chemins `<domaine>/new` et `<domaine>/api/new`, avec une règle qui n'admet que les personnes autorisées à créer des secrets. Notez l'« Application Audience (AUD) Tag ». Le Worker vérifie lui-même le jeton d'Access : si un réglage est faux, la création reste fermée. Le contrôle du site en ligne, qui n'a pas de compte, ne crée alors aucun secret : il vérifie seulement que `/new` ne s'ouvre pas à tout le monde.
5. Remplacez les valeurs de l'instance d'origine par les vôtres. Une valeur oubliée reste celle de l'auteur : vos fichiers, vos visiteurs, vos signalements ou les cafés qu'on vous offre iraient chez lui.

   | Fichier | Ce que vous y mettez |
   | --- | --- |
   | `src/project/config/instance.ts` | `name`, `domain`, `sourceUrl`, `supportUrl` (la page où l'on peut vous offrir un café, ou `null`), `contact` et `operator`, qui répond du site (`null` : un particulier qui garde l'anonymat) ; `logo` à `"padlock"`, parce que l'œil fermé à clé est celui de l'original ; `comparison` et `guides` à `false`, parce que ces pages parlent de l'original et de son auteur. Le reste est décrit sur place, dont `legalUrl` et `free` |
   | `src/project/config/index.ts` | `dashboardConfig.domain`, `deployConfig.githubRepo` et `deployConfig.image`, à `null` si personne d'autre n'installera votre version (voir [« L'image Docker »](#limage-docker)) |
   | `compose.yaml` | la même adresse que `deployConfig.image`, à la place de la nôtre ; sans image à vous, écrivez `build: .` à la place de la ligne `image:` du service `site`, qui se construira alors sur place |
   | `wrangler.jsonc` | `account_id` (dans le tableau de bord de Cloudflare, Workers & Pages, « Account Details »), le domaine dans `routes` et, si la création est réservée, `ACCESS_TEAM_DOMAIN` et `ACCESS_AUD` |
   | `wrangler.dashboard.jsonc` | le même `account_id`, et l'adresse du tableau de bord dans `routes` |
   | `.github/ISSUE_TEMPLATE/config.yml` | l'adresse où signaler une faille dans votre dépôt ; activez-y « Private vulnerability reporting » |
   | `.github/FUNDING.yml` | la même page que `supportUrl`, ou retirez ce fichier |
   | `CODE_OF_CONDUCT.md`, `CODE_OF_CONDUCT.fr.md` | la même adresse que `contact` |
   | `README.md`, `docs/security.md`, `docs/self-hosting.md` et leurs versions françaises | votre nom, vos captures d'écran, votre lien pour offrir un café, votre dépôt dans les adresses et les commandes, et votre image Docker à la place de la nôtre |

   Dans un dépôt privé, que l'étape 6 réserve à GitHub Enterprise, `sourceUrl` vaut `null` et `checked`, `false` : sans cela, vos pages renverraient à des contrôles que personne ne peut lire. Si la création est réservée, `contact` peut aussi valoir `null`. Laissez les noms en `secret-share` : les visiteurs ne les voient pas, et le chiffrement se sert de ce mot. Gardez aussi `LICENSE` tel quel : la licence MIT demande de conserver sa ligne de copyright.

   Le dépôt est livré visible des moteurs de recherche : jusqu'au lancement, mettez `indexed` à `false`, toujours dans `instance.ts`. Puis lancez `pnpm preview-image`, qui redessine avec votre nom l'image affichée par une messagerie quand on y colle un lien.
6. Dans les réglages de votre dépôt, sur GitHub, ouvrez « Environments » et créez l'environnement `production`. C'est lui qui fait attendre votre approbation.
   - Cochez « Required reviewers » et ajoutez votre compte. Dans un dépôt privé, GitHub ne le propose qu'avec GitHub Enterprise.
   - Laissez « Prevent self-review » décochée : sinon, vous ne pourriez pas approuver ce que vous lancez vous-même.
   - Décochez « Allow administrators to bypass configured protection rules ».
   - Dans « Deployment branches and tags », n'autorisez que la branche `main`.

   Posez aussi les trois règles du dépôt, écrites dans `.github/rulesets` : `main` n'avance plus que par une pull request dont tous les contrôles sont verts, pour vous comme pour les autres ; personne ne crée de branche `MAIN` ou `Main`, que GitHub prendrait pour `main` dans les conditions des workflows ; et personne ne déplace ni n'efface une étiquette `deploy-…`.

   ```bash
   for rules in main main-lookalikes deploy-tags; do gh api "repos/<vous>/<dépôt>/rulesets" --input ".github/rulesets/$rules.json"; done
   ```

   Créez ensuite un jeton d'API Cloudflare à partir du modèle « Edit Cloudflare Workers », limité au compte et à la zone du domaine, avec une date d'expiration. Collez-le directement dans les secrets de cet environnement, sous le nom `CLOUDFLARE_API_TOKEN`, et ne le gardez nulle part ailleurs. Qui contrôle votre compte GitHub peut approuver une mise en ligne à votre place : protégez-le, lui aussi, avec une passkey.
7. Activez R2 dans le tableau de bord de Cloudflare : il passe par un parcours de commande, une seule fois, et les 10 premiers gigaoctets sont gratuits. Créez-y ensuite le stockage, un bucket nommé `secret-share-blobs`, comme dans `wrangler.jsonc`, avec la juridiction « European Union (EU) ». Chaque mise en ligne y pose la règle de `r2-lifecycle.json` : le stockage supprime de lui-même tout ce qui a plus de 8 jours. Ce n'est qu'un filet de sécurité, puisque le Worker efface chaque secret bien avant.
8. Commitez sur une branche, poussez-la, ouvrez une pull request, puis fusionnez-la une fois la CI verte.
9. Lancez la simulation. Elle relit vos réglages, votre dépôt et la CI, et nomme les valeurs de l'original restées dans les réglages, dans `compose.yaml`, dans `.github` ou dans le code de conduite. Elle n'essaie ni l'environnement `production`, ni votre compte Cloudflare : si l'un des deux arrête ensuite la mise en ligne, rien n'est encore en ligne ; corrigez, puis relancez la même commande.

   ```bash
   pnpm deploy:dry-run
   ```

   Puis la mise en ligne :

   ```bash
   pnpm deploy:prod
   ```

   Le script lance le workflow « Deploy » sur GitHub et donne l'adresse de sa page, qui montre ce qui va partir. GitHub construit d'abord les fichiers, une à deux minutes, puis vous demande votre approbation. Donnez-la avec « Review deployments », puis « Approve and deploy ». Attendez la fin pour ouvrir le site, car une adresse toute neuve demandée trop tôt reste introuvable une demi-heure sur votre réseau.

   La première fois, la mise en ligne réserve aussi un nom en `workers.dev`, tiré de votre domaine et public. Cloudflare en exige un de chaque compte avant tout envoi, même si le site ne s'en sert pas.
10. Le tableau de bord part en dernier, une fois le site en ligne et contrôlé. Créez alors la passkey qui l'ouvre :

    ```bash
    pnpm passkey
    ```

    La commande affiche un réglage, une longue suite de lettres et de chiffres, et le titre du workflow « Passkey link », sur GitHub, doit porter le même. Sinon, refusez : ce lien-là viendrait de quelqu'un d'autre, et lui ouvrirait le tableau. S'ils sont identiques, approuvez tout de suite : le lien s'affiche alors dans votre terminal, et ne sert qu'une fois, dans l'heure qui suit la commande. Ouvrez-le dans le navigateur où vous voulez créer la passkey.
11. Activez les contrôles planifiés, chacun sur sa propre page de l'onglet Actions, parce que GitHub les éteint à part sur un fork : « Live site integrity », « Repository protections » et « Sabotage ». Avant la mise en ligne, le premier échouerait chaque jour.
12. Le site ne répond qu'en HTTPS et demande aux navigateurs de ne plus jamais l'appeler autrement. Pour que ce soit vrai dès la toute première visite, proposez le domaine sur <https://hstspreload.org>. Faites-le seulement si tous ses sous-domaines resteront en HTTPS : en sortir prend des mois.
13. Le jour du lancement, remettez `indexed` à `true` : les pages cessent de demander aux moteurs de recherche de les ignorer, et la construction leur en donne la liste, dans `sitemap.xml`. Le titre, la description et l'image, une par langue, qu'affiche une messagerie quand on y colle un lien viennent de la même configuration ; après avoir changé ce titre ou les couleurs du site, redessinez les images avec `pnpm preview-image`.

Si Cloudflare refuse la juridiction européenne des Durable Objects sur votre offre, passez `DO_JURISDICTION` à `none` dans `wrangler.jsonc` et adaptez le test de configuration. Le stockage R2 reste dans l'Union européenne ; les Durable Objects, qui ne contiennent que des empreintes, des dates et, pour une demande de secret, ses clés et sa réponse chiffrées, ne sont plus épinglés.

## Le tableau de bord

Chaque mise en ligne du site emporte aussi un tableau de bord privé, à l'adresse `https://dashboard.<domaine>`. Il dit d'abord, en une phrase, si quelque chose demande votre attention : le site ne répond plus, des visiteurs rencontrent des erreurs, le contrôle quotidien a échoué ou s'est arrêté, la limite du jour approche, l'usage sort de l'ordinaire. Il montre ensuite ce qui est déjà pris des limites du jour, dont les requêtes que Cloudflare permet, et l'usage des trente derniers jours, en nombres seulement, dit de quels pays viennent les secrets, et met à part ceux que crée le contrôle quotidien. Vos propres essais, eux, comptent avec les visiteurs : le site ne vous reconnaît pas. Il ne compte pas les visites : elles se lisent chez Cloudflare, dont il donne le lien. Il efface aussi un lien signalé, sans l'ouvrir. Sa page interroge GitHub sans compte, ce qui demande un dépôt public.

Il s'ouvre avec la passkey. Il n'y a ni mot de passe, ni compte à créer. Vous la créez une fois, et votre gestionnaire de mots de passe ou votre appareil la garde. Si vous la perdez, ou pour en changer, `pnpm passkey` donne un nouveau lien, à approuver comme le premier. La nouvelle remplace l'ancienne et ferme les sessions ouvertes. Seul le tableau reçoit le code du lien : GitHub, dont le journal est public, n'en voit que l'empreinte.

## Les versions suivantes

Chaque changement passe par une pull request, fusionnée une fois la CI verte. Lancez ensuite `pnpm deploy:prod`. Sans ordinateur, le bouton « Run workflow » du workflow « Deploy », dans l'onglet Actions, fait la même chose.

Avant que vous l'approuviez, la page du lancement montre chaque commit depuis la dernière mise en ligne, puis les fichiers à relire : ceux qui chiffrent, qui gardent les secrets, qui les affichent, ou qui décident de ce qui est testé et mis en ligne. Si la CI n'est pas verte, si elle n'a pas joué tous les tests, si personne n'avait approuvé la mise en ligne précédente, ou si `main` n'en descend plus, la page le dit, et rien ne vous est demandé.

GitHub fait écrire cette page par la version qui attend votre accord. Si quelqu'un d'autre, ou un agent, a pu fusionner dans `main`, ne vous fiez donc pas à elle seule : ouvrez la comparaison que GitHub dessine lui-même, `https://github.com/<propriétaire>/<dépôt>/compare/<étiquette>...main`, depuis la dernière étiquette `deploy-…` de l'onglet « Tags ».

Une fois approuvée, la mise en ligne refait ces vérifications. Elle refuse aussi de partir si `main` a avancé depuis le lancement, ou si un seul des fichiers à envoyer, construits par une machine qui n'a pas le jeton Cloudflare, diffère de ceux de la CI. Elle déploie ensuite, contrôle le site en ligne et pose une étiquette `deploy-…`. Si le contrôle échoue, elle remet la dernière version approuvée. Quand le site refuse seulement de créer les secrets de test, parce que sa journée est pleine, la nouvelle version reste et le journal le dit : sinon, il suffirait de remplir la journée pour empêcher une correction de partir. Si elle s'arrête en route, lancez-en une neuve : la même version repart.

`pnpm deploy:prod` est un script de votre copie du dépôt. Si quelqu'un d'autre a pu y pousser du code, regardez ce qui arrive avant de le récupérer (`git fetch`, puis `git diff HEAD origin/main`), ou passez par l'onglet Actions : rien ne tourne alors sur votre ordinateur.

Chaque jour, `.github/workflows/integrity.yml` vérifie que le dernier déploiement a été approuvé, le reconstruit, le compare au site en ligne et y essaie deux secrets de test. `.github/workflows/protections.yml` vérifie que les règles et l'environnement de l'étape 6 sont toujours en place, et que l'image Docker publiée est celle de la dernière mise en ligne. En cas d'échec, GitHub vous prévient par courriel.

GitHub efface un lancement au bout de 90 jours, et son approbation avec lui. Le contrôle quotidien échouerait alors, et la mise en ligne suivante serait refusée. « Repository protections » échoue donc dès 75 jours : remettez alors le site en ligne, même sans rien y changer. Passé 90 jours, repartez comme la première fois. Suspendez la règle qui protège les étiquettes `deploy-…` (« Settings », « Rules », « Rulesets »), retirez de GitHub toutes celles qu'il a, puis remettez la règle :

```bash
git ls-remote --tags --refs origin 'refs/tags/deploy-*' | cut -f 2 | OWNER_APPROVED="repartir après 90 jours" xargs git push origin --delete
```

## L'image Docker

Une fois le site en ligne et contrôlé, la mise en ligne lance un autre workflow, « Docker image », qui publie la même version en image Docker, pour qui installe le service chez soi ([self-hosting.fr.md](self-hosting.fr.md)). Vous n'avez rien de plus à approuver : il vérifie que vous avez approuvé cette version-là. L'image part chez GitHub, à l'adresse que donne `deployConfig.image`, avec le jeton qu'il prête à chaque workflow : ni compte à créer, ni jeton à garder.

Elle est construite pour les deux sortes de processeurs, `amd64` et `arm64`. Avant de partir, elle doit avoir démarré sur l'une et sur l'autre, et chacun de ses fichiers doit être celui qu'a construit la CI. Elle porte ensuite deux noms : celui de l'étiquette `deploy-…` de cette mise en ligne, et `latest`. GitHub en montre deux autres, `latest-amd64` et `latest-arm64` : ce sont les deux moitiés que `latest` réunit.

L'image d'un dépôt public est publique dès la première fois, et on ne peut pas revenir en arrière. Si la vôtre est restée privée, ouvrez-la dans l'onglet « Packages » de votre profil, puis « Package settings » et « Change visibility ».

Une image qui échoue ne touche pas au site. C'est le robot de GitHub qui démarre ce lancement, et il peut échouer sans qu'aucun courriel ne parte : le contrôle de chaque jour vous le dit alors, le lendemain au plus tard. La cause est écrite sur la page du lancement, dans l'onglet « Actions ». Si la panne est passagère, « Re-run failed jobs », sur cette page, la refait, pendant trente jours et tant qu'aucune autre mise en ligne n'a suivi. Si le lancement lui-même n'est pas parti, la page de la mise en ligne vous en avertit : lancez-le par « Run workflow », sur `main`. Ne fusionnez rien pendant une mise en ligne : l'image se construit depuis `main`, et ne part que si c'est la version en ligne.

GitHub signe chaque image. Avec sa ligne de commande, en version 2.102.0 ou plus récente, et n'importe quel compte, chacun peut vérifier d'où elle vient :

```bash
gh attestation verify oci://ghcr.io/<vous>/<dépôt>:latest --repo <vous>/<dépôt> --signer-workflow <vous>/<dépôt>/.github/workflows/image.yml --source-ref refs/heads/main
```

Les deux dernières options comptent. GitHub laisse tout workflow du dépôt publier une image, depuis n'importe quelle branche et sans approbation : quelqu'un qui peut y écrire pourrait donc mettre la sienne à la place de la vôtre. Sa signature dirait alors une autre branche, ou manquerait, et cette commande la refuserait. Les versions de `gh` d'avant la 2.102.0, elles, prennent une branche nommée `MAIN` pour `main`. Et aucune ne refuserait une de vos anciennes images, remise sous le nom `latest` : pour l'écarter aussi, ajoutez `--source-digest` et le commit de la dernière mise en ligne approuvée, que donne sa page dans l'onglet « Actions ».

## Si un agent de code travaille dans votre copie

Les agents (Claude Code, Codex et les autres) lisent leurs consignes dans [AGENTS.md](../AGENTS.md). Chaque consigne qui peut se vérifier l'est, par le linter, un test, un hook git ou la CI. Lancez `pnpm hooks` une fois par clone : avant chaque commit et chaque push, git cherche un secret oublié, relit les messages, liste ce qu'une personne doit relire, puis lance `pnpm check`. La CI refait cette relecture sur chaque pull request, avec les règles de `main` et non celles de la branche.

Une porte ne se ferme pas depuis le dépôt : la commande `gh`. Connectée à votre compte, elle peut approuver une mise en ligne à votre place. Un agent qui tourne sur votre ordinateur le peut donc aussi, comme un paquet piégé que lancerait `pnpm check`. Donnez-lui un accès qui ne le peut pas :

1. Sur GitHub, dans « Settings », « Developer settings », « Fine-grained tokens », créez un jeton limité à ce dépôt, avec une date d'expiration.
2. Accordez-lui « Read and write » pour Contents, Pull requests, Issues et Actions, et rien pour Deployments, Administration, Environments, Secrets ni Workflows. Il pourra pousser une branche, ouvrir une pull request et lancer un workflow, mais ni l'approuver, ni lever une protection, ni changer la CI.
3. Connectez `gh` avec ce jeton (`gh auth login --with-token`), puis, dans « Settings », « Applications », révoquez l'ancien accès de « GitHub CLI ».

Vous approuvez alors chaque mise en ligne depuis votre téléphone ou votre navigateur. Un changement dans `.github/workflows` demande votre propre accès : poussez-le vous-même.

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

La mise en ligne du site ne le publie pas, c'est à vous de le faire. Augmentez `cliConfig.version` dans `src/project/config/index.ts`, fusionnez ce changement comme les autres, attendez la CI verte sur `main`, puis, depuis un clone propre de ce commit :

```bash
pnpm build && npm stage publish ./dist/cli
```

N'oubliez pas le `./`, sinon npm chercherait un dépôt GitHub nommé `dist/cli`. Il faut npm 11.15 ou plus récent.

Personne ne peut encore installer cette version : elle attend votre accord. Vérifiez-la d'abord, car une version publiée ne se remplace plus : `npm stage download`, suivi de l'identifiant affiché, vous rend l'archive que npm a reçue. Approuvez-la ensuite avec `npm stage approve` et le même identifiant : npm affiche un lien, où vous validez avec votre double authentification.
