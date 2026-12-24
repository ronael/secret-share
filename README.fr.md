# Read Once Secret

[English](README.md) · Français

Pour transmettre un mot de passe, un texte ou un fichier par un lien qui ne s'ouvre qu'une fois. Le contenu est chiffré dans le navigateur de l'expéditeur, et la clé voyage dans le lien, après le `#` : les navigateurs n'envoient jamais cette partie au serveur. Le serveur ne garde que du chiffré, l'efface dès qu'il a été lu, ou à l'expiration, et ne peut rien déchiffrer : volé, son stockage ne livre que du bruit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/accueil-sombre.webp">
  <img src="docs/images/accueil-clair.webp" alt="La page d'accueil : « Un lien, une lecture. Le serveur, lui, ne lit rien. » À côté, le formulaire qui chiffre le secret dans le navigateur avant d'en créer le lien.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/enveloppe-sombre.webp">
  <img src="docs/images/enveloppe-claire.webp" alt="Ce que voit le destinataire : « Un secret vous attend. Il s'effacera une fois lu. » Une enveloppe scellée, l'heure d'expiration et le bouton « Ouvrir le secret ».">
</picture>

Le site parle français et anglais : il s'ouvre dans la langue du navigateur, et un bouton en haut de page passe à l'autre.

## Comment le secret est protégé

Le navigateur tire une clé de 32 octets au hasard et chiffre le contenu en AES-256-GCM. Tout texte est complété jusqu'à 64 Kio, si bien qu'un code de quatre chiffres et une page entière ont la même taille chiffrée ; un fichier est chiffré par blocs de 64 Kio, nom et taille compris. Le serveur ne voit donc rien de la longueur d'un texte, et la taille d'un fichier à 64 Kio près. De la même clé, le navigateur dérive un jeton d'ouverture (HKDF-SHA-256). Le serveur n'en garde que l'empreinte et ne reçoit le jeton qu'à l'ouverture : de quoi la refuser, jamais de quoi déchiffrer.

L'adresse d'un secret est tirée au hasard par le serveur. Personne ne la choisit, pas même la personne qui crée le secret : un lien qui a servi ne pourra jamais resservir à livrer autre chose.

Une phrase de passe facultative s'ajoute à la clé (PBKDF2-SHA-256, 600 000 itérations). Après 5 essais faux, le secret est détruit : un lien intercepté ne suffit plus.

Avant d'ouvrir, la page demande seulement si le secret attend encore. Un lien déjà lu ou expiré le dit tout de suite, avec la raison, sans que personne ait à cliquer. Si la connexion lâche pendant l'ouverture, la même page peut réessayer pendant 15 minutes, davantage pour un gros fichier (27 minutes pour 100 Mo) ; pour toute autre, le secret est déjà ouvert. Le serveur efface le contenu dès que la page confirme l'avoir reçu, ou au bout de ce délai. Un texte ouvert se masque dès qu'on passe à un autre onglet ou à une autre application, et il faut un clic pour le revoir.

Le lien se copie, se partage, ou s'affiche en QR code pour passer d'un ordinateur à un téléphone sans messagerie. Ce code est calculé dans la page : aucune bibliothèque, aucun service ne voit le lien.

La personne qui envoie garde un second lien, pour le suivi. Il dit si le secret attend encore ou s'il a été ouvert, et permet de l'effacer tant que personne ne l'a lu, après un envoi à la mauvaise personne par exemple. Il ne contient pas la clé : il ne peut ni l'ouvrir, ni le lire.

Côté serveur, tout tourne sur Cloudflare : un Worker, un Durable Object par secret, qui compte les essais et efface le contenu au bon moment, et un stockage R2 situé dans l'Union européenne. [docs/security.fr.md](docs/security.fr.md) détaille ce qui reste lisible si une partie de la chaîne est compromise, les limites de l'approche et ce qu'il faut vérifier dans la durée.

## Essayer en local

Il faut Node 22.18 ou plus récent (`.nvmrc` donne celle de la CI), et pnpm par Corepack (`corepack enable`), qui prend la version épinglée dans `package.json`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

Le site s'ouvre sur <http://localhost:8787>, avec le formulaire de création en haut de la page d'accueil. Si vous réservez la création (voir « Héberger votre instance »), elle passe sur <http://localhost:8787/new> ; en local seulement, `.dev.vars` lève alors la vérification Cloudflare Access, et le Worker ne l'accepte que pour une adresse localhost.

`pnpm dev:dashboard` ouvre en plus le tableau de bord privé de la personne qui tient le service, sur <http://localhost:8788>. Pour le voir rempli sans attendre de vrais chiffres, <http://localhost:8788/example> en montre d'inventés ; la fin de l'adresse choisit la situation (`#alerte`, `#nouveau`, `#panne`…). Le vrai demande une passkey, même en local : le terminal affiche le lien qui en crée une d'essai.

## Vérifier

`pnpm check` lance tout ce que la CI lance : les types, le linter, les tests du chiffrement et des parcours de création et d'ouverture sous Node, les tests du Worker dans le runtime de Cloudflare, et la construction.

La construction est reproductible : depuis le même commit, n'importe qui obtient exactement les mêmes octets. Le bas de page donne ce commit ; partez donc d'un clone du dépôt, pas d'une archive ZIP, qui ne le connaît pas. `dist/manifest.json` liste l'empreinte de chaque fichier servi, la CI publie la sienne à chaque commit, et `pnpm live-check https://<domaine>` compare un site en ligne à votre construction dans Google Chrome, fichier par fichier, en-têtes de sécurité compris, puis y crée un secret de test, l'ouvre et regarde son suivi. `pnpm e2e` joue ce même contrôle sur un Worker local ; la CI le lance à chaque commit. Ce contrôle voit une erreur ou une modification grossière, pas un attaquant prudent : [docs/security.fr.md](docs/security.fr.md#les-limites) explique pourquoi. Pour vérifier ce que votre propre navigateur a reçu, lors d'une visite que rien ne distingue d'une autre, `pnpm live-check --har export.har` compare hors ligne l'export HAR de l'onglet Réseau à la construction ; [docs/security.fr.md](docs/security.fr.md#vérifier-sa-visite) explique comment faire l'export.

Pour vérifier la version en ligne, construisez le dernier déploiement, pas `main`, qui peut avoir avancé depuis. Chaque déploiement laisse une étiquette `deploy-…`, posée une fois le site contrôlé, et son lancement du workflow « Deploy », dans l'onglet Actions, dit qui l'a approuvé. Les étiquettes d'avant le 24 décembre 2026 sont signées, par la clé publique de `.github/deploy-key.asc`. Pour comparer le site au dernier déploiement :

```bash
tag=$(git describe --tags --match 'deploy-*' --abbrev=0)
git checkout "$tag" && pnpm install --frozen-lockfile && pnpm live-check https://<domaine>
```

Pour un seul fichier, pas besoin de construire : GitHub signe l'empreinte de chaque fichier que la CI construit depuis `main`. Enregistrez un fichier du site, puis, avec la ligne de commande de GitHub et n'importe quel compte :

```bash
gh attestation verify app-….js --repo ronael/secret-share --source-ref refs/heads/main
```

[docs/security.fr.md](docs/security.fr.md#vérifier-sa-visite) dit ce que cela prouve, et ce que cela ne prouve pas.

## Comment le code est rangé

Le chiffrement est dans `src/crypto` (WebCrypto seulement, aucune dépendance), le protocole partagé dans `src/shared`, le Worker et le Durable Object dans `src/worker`.

L'interface, dans `src/client`, est écrite en React, avec Motion pour les animations et Tailwind CSS pour le style. Le design system est dans `src/client/design-system` ; chaque écran (`landing`, `create`, `open`, `follow`) est une feature avec son adaptateur HTTP, ses cas d'usage, son état et ses composants. Seul `src/client/main.tsx` les assemble.

Le tableau de bord, dans `src/dashboard`, est une autre page et un autre Worker, construits à part dans `dist/dashboard`. Il suit les mêmes règles et reprend les pièces du site, jamais ses écrans. Il ne parle au service que par `src/worker/operations.ts`.

Chaque feature range ses textes dans `messages/fr.ts` et `messages/en.ts`, côte à côte. Le français sert de référence : le typage refuse un dictionnaire anglais auquel il manque un texte. `src/client/i18n` choisit la langue, écrit les tailles, les dates et les durées à la manière du pays, et retient sur l'appareil la langue choisie avec le bouton.

`test/node/architecture.test.ts` fait respecter ces frontières : une feature n'en importe pas une autre, seuls les adaptateurs parlent au réseau, aucun HTML n'est inséré par chaîne de caractères, l'aléa et le chiffrement passent par WebCrypto. La politique de sécurité du contenu (CSP) interdit tout script ou style venu d'ailleurs.

Tout ce qui définit l'application (nom, langues, durées, limites, réglages du chiffrement) tient dans `src/project/config/index.ts`. Un test vérifie que les domaines y concordent avec ceux de `wrangler.jsonc` et de `wrangler.dashboard.jsonc`.

## Héberger votre instance

La mise en ligne tourne sur GitHub, après votre approbation, que vous pouvez donner depuis votre téléphone. Aucun secret n'est dans le dépôt : le jeton Cloudflare ne vit que dans l'environnement `production` du dépôt, qui ne le donne qu'à un workflow lancé sur `main`, une fois que vous l'avez approuvé. Les scripts parlent la langue du système, français ou anglais.

1. Créez un compte Cloudflare réservé au service, avec une adresse qui ne sert qu'à lui, une clé d'accès (passkey) et la double authentification. L'offre gratuite suffit pour commencer : [docs/security.fr.md](docs/security.fr.md#création-ouverte-à-tous) dit ce qu'elle permet.
2. Achetez le domaine dans ce compte, ou ajoutez sa zone. Dans les options de la zone, désactivez tout ce qui réécrit les pages ou y ajoute quelque chose : Email Address Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Web Analytics, Zaraz, Bot Fight Mode, Speed Brain, et Network Error Logging, qui fait envoyer à Cloudflare des rapports par le navigateur des visiteurs. Le contrôle d'intégrité échouerait sinon, et c'est voulu. Activez Always Use HTTPS : Cloudflare sert la page sans passer par le Worker, et c'est cette option qui la redirige quand on la demande en clair. Exigez au moins TLS 1.2, activez DNSSEC et, comme le domaine n'envoie aucun courriel, publiez une règle DMARC `p=reject` : personne ne pourra écrire en son nom. Pour que `www.<domaine>` mène au site, ajoutez un enregistrement DNS `www` proxifié (un AAAA vers `100::` suffit) et une règle de redirection 301 vers `https://<domaine>` (modèle « Redirect from WWW to root »). Activez enfin Certificate Transparency Monitoring : Cloudflare prévient alors à chaque certificat émis pour le domaine, et un faux certificat permettrait une copie parfaite du site.
3. Choisissez qui peut créer des secrets, avec `projectConfig.creation` dans `src/project/config/index.ts`.
   - `"public"`, le réglage livré : tout le monde, depuis la page d'accueil, au plus 10 secrets par minute et par adresse IP, et 3 000 secrets par jour pour tout le service, dont 20 Go de fichiers. Les nombres se règlent dans `limits.creationsPerMinute` (et `ratelimits` de `wrangler.jsonc`, un test vérifie l'accord) et dans `limits.daily`. Il faut alors une adresse où signaler un lien abusif, dans `contact.abuse` : le routage d'e-mails de Cloudflare peut faire suivre `abuse@<domaine>` vers votre boîte, et `pnpm neutralize` efface un lien signalé sans l'ouvrir. Les mentions légales, sur `/legal`, disent qui édite et héberge le site, ce qui est interdit et ce qui est gardé : le texte livré est celui d'un particulier qui garde l'anonymat, hébergé par Cloudflare. Adaptez-le à votre cas, dans `projectConfig.legal` et `src/client/features/legal/messages`. Lisez d'abord ce que cela engage, dans [docs/security.fr.md](docs/security.fr.md#création-ouverte-à-tous).
   - `"private"` : seulement les personnes que Cloudflare Access admet, sur `/new` ; la page d'accueil propose alors un essai qui ne transmet rien. Dans Zero Trust, créez l'équipe, puis une application « Self-hosted » sur les chemins `<domaine>/new` et `<domaine>/api/new`, avec une règle qui n'admet que les personnes autorisées à créer des secrets. Notez l'« Application Audience (AUD) Tag ». Le Worker vérifie lui-même le jeton d'Access : une erreur de réglage bloque la création, elle ne l'ouvre pas.
4. Créez le stockage dans l'Union européenne : dans le tableau de bord Cloudflare, R2 Object Storage, un bucket nommé `secret-share-blobs`, comme dans `wrangler.jsonc`, avec la juridiction « European Union (EU) ». Chaque mise en ligne y pose la règle de `r2-lifecycle.json` : le stockage supprime de lui-même tout ce qui a plus de 8 jours. Ce n'est qu'un filet de sécurité, puisque le Worker efface chaque secret bien avant.
5. Forkez ce dépôt sur GitHub. Sur un fork, GitHub laisse les workflows éteints : ouvrez l'onglet Actions et activez-les, sinon ni la CI ni le contrôle quotidien ne tournent. La CI tourne ensuite à chaque commit sur `main`. Si votre fork a copié les étiquettes `deploy-…` de ce dépôt, supprimez-les : elles retracent ses mises en ligne, pas les vôtres.
6. Dans les réglages du fork, Environments, créez l'environnement `production`. Cochez « Required reviewers » et mettez-y votre compte. Laissez deux cases décochées : « Prevent self-review », sans quoi vous ne pourriez pas approuver ce que vous lancez vous-même, et « Allow administrators to bypass configured protection rules ». Dans « Deployment branches and tags », n'autorisez que `main`. Les réviseurs obligatoires demandent un dépôt public, sauf avec GitHub Enterprise.

   Créez ensuite un jeton d'API Cloudflare à partir du modèle « Edit Cloudflare Workers », limité au compte et à la zone du domaine, avec une date d'expiration. Collez-le directement dans les secrets de cet environnement, sous le nom `CLOUDFLARE_API_TOKEN`, et ne le gardez nulle part ailleurs. Qui contrôle votre compte GitHub peut approuver une mise en ligne : protégez-le, lui aussi, avec une passkey.
7. Renseignez les valeurs que le script de mise en ligne réclame : `account_id`, le domaine (dans `wrangler.jsonc` et dans `projectConfig.domain`), `ACCESS_TEAM_DOMAIN` et `ACCESS_AUD` dans `wrangler.jsonc` si la création est réservée, puis, dans `src/project/config/index.ts`, `deployConfig.githubRepo` et `projectConfig.sourceUrl`. Commitez, poussez, attendez la CI verte.
8. Lancez la simulation, puis la mise en ligne :

   ```bash
   pnpm deploy:dry-run
   ```

   ```bash
   pnpm deploy:prod
   ```

   Le script vérifie ce qu'il peut sans rien construire, lance le workflow « Deploy » sur GitHub et donne l'adresse où l'approuver ; sur un téléphone, cette page suffit. Sans poste sous la main, le bouton « Run workflow » de ce workflow, dans l'onglet Actions, fait la même chose. La première fois, la mise en ligne réserve aussi un nom en `workers.dev`, tiré du domaine et public : Cloudflare en exige un de chaque compte avant tout envoi, même si le site ne s'en sert pas. Attendez la fin pour ouvrir le site : demandée trop tôt, une adresse toute neuve reste introuvable une demi-heure sur votre réseau.

9. Le site ne répond qu'en HTTPS et demande aux navigateurs de ne plus jamais l'appeler autrement. Pour que ce soit vrai dès la toute première visite, proposez le domaine sur <https://hstspreload.org>. Faites-le seulement si tous ses sous-domaines resteront en HTTPS : en sortir prend des mois.
10. Le jour du lancement, passez `projectConfig.preview.indexed` à `true` : la page cesse de demander aux moteurs de recherche de l'ignorer. Le titre, la description et l'image qu'affiche une messagerie quand on y colle un lien viennent de la même configuration ; après avoir changé ce titre ou les couleurs du site, redessinez l'image avec `pnpm preview-image`.

Si Cloudflare refuse la juridiction européenne des Durable Objects sur votre offre, passez `DO_JURISDICTION` à `none` dans `wrangler.jsonc` et adaptez le test de configuration. Le stockage R2 reste dans l'Union européenne ; les Durable Objects, qui ne contiennent que des empreintes et des dates, ne sont plus épinglés.

### Le tableau de bord

`https://dashboard.<domaine>` dit d'abord, en une phrase, si quelque chose demande votre attention : le site ne répond plus, le contrôle quotidien a échoué ou s'est arrêté, la limite du jour approche, l'usage sort de l'ordinaire. Il montre ensuite l'usage des trente derniers jours, en nombres seulement, et efface un lien signalé sans l'ouvrir. Sa page interroge GitHub sans compte, ce qui demande un dépôt public.

Il s'ouvre avec une passkey, et rien d'autre : ni mot de passe, ni courriel, ni compte à créer. Vous la créez une fois, et votre gestionnaire de mots de passe ou votre appareil la garde.

1. Dans `wrangler.dashboard.jsonc`, renseignez `account_id` et l'adresse, la même que `dashboardConfig.domain` dans `src/project/config/index.ts`.
2. Commitez, poussez, attendez la CI verte, puis lancez la mise en ligne : le tableau de bord part en dernier, une fois le site en ligne et contrôlé.
3. Depuis votre poste, lancez `pnpm passkey`, puis approuvez le workflow « Passkey link » comme une mise en ligne, sans attendre : le lien ne sert qu'une fois, dans l'heure qui suit la commande. Le script l'affiche ensuite ; ouvrez-le dans le navigateur où vous voulez créer la passkey. Son code ne quitte pas votre poste : GitHub, dont le journal est public, n'en voit que l'empreinte.

Si vous perdez la passkey, ou pour en changer, refaites l'étape 3. La nouvelle remplace l'ancienne et ferme les sessions ouvertes.

### Les versions suivantes

Commitez, poussez sur `main`, attendez la CI verte, puis lancez `pnpm deploy:prod`, ou le bouton « Run workflow » du workflow « Deploy », depuis n'importe quel appareil. Avant votre approbation, la page du lancement montre les commits depuis la dernière mise en ligne et l'état de la CI. Une fois approuvée, la mise en ligne vérifie que `main` n'a pas bougé, que la précédente avait été approuvée elle aussi, et que les fichiers qu'elle construit sont exactement ceux de la CI. Puis elle déploie, contrôle le site en ligne, revient d'elle-même à la version précédente si le contrôle échoue, et pose l'étiquette `deploy-…`. Si elle s'arrête en route, relancez-la : la même version repart.

`pnpm deploy:prod` lance le script de votre copie du dépôt. Si quelqu'un d'autre a pu y pousser du code, regardez ce qui arrive avant de le récupérer (`git fetch`, puis `git diff HEAD origin/main`), ou lancez la mise en ligne depuis l'onglet Actions : rien ne tourne alors sur votre poste.

Chaque jour, `.github/workflows/integrity.yml` vérifie que le dernier déploiement a été approuvé, le reconstruit et le compare au site en ligne. En cas d'écart, GitHub vous prévient par courriel.

## Contribuer

Les issues et les propositions de modification sont bienvenues, en français comme en anglais. [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md) explique comment préparer une modification et ce que la CI vérifie. Une faille se signale en privé, jamais dans une issue publique : la marche à suivre est dans [SECURITY.fr.md](SECURITY.fr.md). Les échanges suivent le [code de conduite](CODE_OF_CONDUCT.fr.md).

## Licence

Le code est sous licence MIT, voir [LICENSE](LICENSE). Les composants tiers livrés avec le site (React, Motion, les icônes Tabler, les polices Geist) et leurs licences sont listés dans [THIRD_PARTY_NOTICES.fr.md](THIRD_PARTY_NOTICES.fr.md).
