# Read Once Secret

[English](README.md) · Français

Pour transmettre un mot de passe, un texte ou des fichiers par un lien qui ne s'ouvre qu'une fois. Le contenu est chiffré dans le navigateur de l'expéditeur, et la clé voyage dans le lien, après le `#` : les navigateurs n'envoient jamais cette partie au serveur. Le serveur ne garde que du chiffré, l'efface dès qu'il a été lu, ou à l'expiration, et ne peut rien déchiffrer : volé, son stockage ne livre que du bruit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/accueil-sombre.webp">
  <img src="docs/images/accueil-clair.webp" alt="La page d'accueil : « Un lien, une lecture. Le serveur, lui, ne lit rien. » À côté, le formulaire qui chiffre le secret dans le navigateur avant d'en créer le lien.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/enveloppe-sombre.webp">
  <img src="docs/images/enveloppe-claire.webp" alt="Ce que voit le destinataire : « Un secret vous attend. Il s'effacera une fois lu. » Une enveloppe scellée, l'heure d'expiration et le bouton « Ouvrir le secret ».">
</picture>

Le site parle français et anglais : il s'ouvre dans la langue du navigateur, et un bouton en haut de page passe à l'autre. L'adresse `/fr` s'ouvre toujours en français.

## Comment le secret est protégé

Le navigateur tire une clé de 32 octets au hasard et chiffre le contenu en AES-256-GCM. Tout texte est complété jusqu'à 64 Kio, si bien qu'un code de quatre chiffres et une page entière ont la même taille chiffrée ; un fichier, ou l'archive ZIP qui en réunit plusieurs, est chiffré par blocs de 64 Kio, nom et taille compris. Le serveur ne voit donc rien de la longueur d'un texte, et la taille d'un fichier à 64 Kio près. De la même clé, le navigateur dérive un jeton d'ouverture (HKDF-SHA-256). Le serveur n'en garde que l'empreinte et ne reçoit le jeton qu'à l'ouverture : de quoi la refuser, jamais de quoi déchiffrer.

L'adresse d'un secret est tirée au hasard par le serveur. Personne ne la choisit, pas même la personne qui crée le secret : un lien qui a servi ne pourra jamais resservir à livrer autre chose.

Une phrase de passe facultative s'ajoute à la clé (PBKDF2-SHA-256, 600 000 itérations). Après 5 essais faux, le secret est détruit : un lien intercepté ne suffit plus.

Avant d'ouvrir, la page demande seulement si le secret attend encore. Un lien déjà lu ou expiré le dit tout de suite, avec la raison, sans que personne ait à cliquer. Si la connexion lâche pendant l'ouverture, la même page peut réessayer pendant 15 minutes, davantage pour un gros fichier (27 minutes pour 100 Mo) ; pour toute autre, le secret est déjà ouvert. Le serveur efface le contenu dès que la page confirme l'avoir reçu, ou au bout de ce délai. Un texte ouvert se masque dès qu'on passe à un autre onglet ou à une autre application, et il faut un clic pour le revoir.

Le lien se copie, se partage, ou s'affiche en QR code pour passer d'un ordinateur à un téléphone sans messagerie. Ce code est calculé dans la page : aucune bibliothèque, aucun service ne voit le lien.

La personne qui envoie garde un second lien, pour le suivi. Il dit si le secret attend encore ou s'il a été ouvert, et permet de l'effacer tant que personne ne l'a lu, après un envoi à la mauvaise personne par exemple. Il ne contient pas la clé : il ne peut ni l'ouvrir, ni le lire.

Côté serveur, tout tourne sur Cloudflare : un Worker, un Durable Object par secret, qui compte les essais et efface le contenu au bon moment, et un stockage R2 situé dans l'Union européenne. [docs/security.fr.md](docs/security.fr.md) détaille ce qui reste lisible si une partie de la chaîne est compromise, les limites de l'approche et ce qu'il faut vérifier dans la durée. [docs/format.fr.md](docs/format.fr.md) décrit les liens, le chiffrement et l'API : de quoi écrire un programme qui ouvre ou crée les mêmes secrets, sans lire le code.

## Demander un secret

La page `/request` (`/fr/demande` en français) fait le chemin inverse : on y demande un mot de passe, au lieu d'en envoyer un. Elle donne deux liens. L'un s'envoie : il permet de répondre, une seule fois, mais pas de lire la réponse. L'autre se garde : c'est lui qui ouvre la réponse. Une passkey ou une phrase de passe peut remplacer ce second lien : on rouvre alors celui qu'on a envoyé.

La personne qui répond écrit un texte ou choisit des fichiers, sans compte et sans rien régler. Sa réponse est un secret ordinaire, effacé une fois lu, ou au bout de 7 jours. Le lien de ce secret est chiffré à son tour, pour la personne qui a demandé (HPKE, RFC 9180) : le service ne peut pas lire la réponse, et quelqu'un qui verrait passer le lien de la demande non plus.

Le service ne sait ni qui demande, ni qui répond. [docs/security.fr.md](docs/security.fr.md#demander-un-secret) dit ce que cela change, et comment éviter qu'un lien remplacé en route livre la réponse à quelqu'un d'autre. La page n'existe que si la création est ouverte à tous, puisque répondre, c'est créer un secret.

## Depuis un terminal

`readonce` fait la même chose que le site, sans navigateur. Il chiffre et déchiffre sur votre ordinateur, avec le même code, et un lien créé d'un côté s'ouvre de l'autre.

```bash
readonce send                              # demande le texte, sans l'afficher
readonce send contrat.pdf -e 1h -p         # envoie un fichier, pour une heure, avec une phrase de passe
readonce open 'https://<domaine>/#v1…'     # affiche le texte, ou enregistre le fichier ici
readonce request --wait -o cle.txt         # demande un secret à quelqu'un, et écrit sa réponse dans ce fichier
```

Le résultat sort seul sur la sortie standard, un code de sortie dit ce qui s'est passé, et un secret donné en argument est refusé, parce qu'il resterait dans l'historique. [src/cli/README.fr.md](src/cli/README.fr.md) donne toutes les commandes, dont celle qui sert à [donner une clé à un agent d'IA](src/cli/README.fr.md#donner-une-clé-à-un-agent) sans la coller dans la conversation, et [docs/security.fr.md](docs/security.fr.md#depuis-un-terminal) ce qui change par rapport à la page.

C'est un seul fichier JavaScript, sans dépendance, pour Node 22.18 ou plus récent. Il n'est pas encore sur npm : après `pnpm build`, lancez `node dist/cli/readonce.mjs`.

## Essayer en local

Il faut Node 22.18 ou plus récent (`.nvmrc` donne celle de la CI), et pnpm par Corepack (`corepack enable`), qui prend la version épinglée dans `package.json`. Depuis sa version 25, Node ne fournit plus Corepack : installez-le d'abord avec `npm install -g corepack`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

Le site s'ouvre sur <http://localhost:8787>, avec le formulaire de création en haut de la page d'accueil. Si vous réservez la création (voir [docs/deploy.fr.md](docs/deploy.fr.md)), elle passe sur <http://localhost:8787/new> ; en local seulement, `.dev.vars` lève alors la vérification Cloudflare Access, et le Worker ne l'accepte que pour une adresse localhost.

`pnpm dev:dashboard` ouvre en plus le tableau de bord privé de la personne qui tient le service, sur <http://localhost:8788>. Pour le voir rempli sans attendre de vrais chiffres, <http://localhost:8788/example> en montre d'inventés ; la fin de l'adresse choisit la situation (`#alerte`, `#nouveau`, `#panne`…). Le vrai demande une passkey, même en local : le terminal affiche le lien qui en crée une d'essai.

## Vérifier

`pnpm check` lance tout ce que la CI lance : les types, le linter, les tests du chiffrement et des parcours de création et d'ouverture sous Node, les tests du Worker dans le runtime de Cloudflare, et la construction.

L'un de ces tests invente ses cas. Des suites d'actions tirées au hasard, à plusieurs en même temps, pendant une panne du stockage ou à l'instant de l'échéance, sont jouées sur le vrai Worker et comparées à un modèle du service (`test/worker/model/`) : un secret ne se donne qu'à une seule page, et rien de son contenu ne reste après sa fin. [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md#ce-qui-est-vérifié) dit comment en jouer des milliers d'autres.

La construction est reproductible : depuis le même commit, n'importe qui obtient exactement les mêmes octets. Le bas de page donne ce commit ; partez donc d'un clone du dépôt, pas d'une archive ZIP, qui ne le connaît pas. `dist/manifest.json` liste l'empreinte de chaque fichier servi, la CI publie la sienne à chaque commit, et `pnpm live-check https://<domaine>` compare un site en ligne à votre construction dans Google Chrome, fichier par fichier, en-têtes de sécurité compris, puis y crée deux secrets de test, un texte et un fichier, les ouvre et vérifie qu'ils ne s'ouvrent plus. `pnpm e2e` joue ce même contrôle sur un Worker local ; la CI le lance à chaque commit. Ce contrôle voit une erreur ou une modification grossière, pas un attaquant prudent : [docs/security.fr.md](docs/security.fr.md#les-limites) explique pourquoi. Pour vérifier ce que votre propre navigateur a reçu, lors d'une visite que rien ne distingue d'une autre, `pnpm live-check --har export.har` compare hors ligne l'export HAR de l'onglet Réseau à la construction ; [docs/security.fr.md](docs/security.fr.md#vérifier-sa-visite) explique comment faire l'export.

`pnpm e2e` fait aussi passer des textes et des fichiers entre l'outil en ligne de commande et le site, dans les deux sens, coupures de connexion comprises. `dist/cli-manifest.json` donne l'empreinte des fichiers de cet outil, à part de ceux du site.

Pour vérifier la version en ligne, construisez le dernier déploiement, pas `main`, qui peut avoir avancé depuis. Chaque déploiement porte une étiquette `deploy-…` signée ; la clé publique qui la vérifie est dans `.github/deploy-key.asc` :

```bash
tag=$(git describe --tags --match 'deploy-*' --abbrev=0)
gpg --import .github/deploy-key.asc && git verify-tag "$tag"
git checkout "$tag" && pnpm install --frozen-lockfile && pnpm live-check https://<domaine>
```

Pour le code seul, pas besoin de construire : GitHub signe l'empreinte de chaque fichier que la CI construit depuis `main`, et la page donne celles de son script et de sa feuille de style. Enregistrez la page depuis l'onglet Réseau, puis, avec la ligne de commande de GitHub et n'importe quel compte :

```bash
gh attestation verify index.html --repo ronael/secret-share --source-ref refs/heads/main
```

[docs/security.fr.md](docs/security.fr.md#vérifier-sa-visite) dit ce que cela prouve, et ce que cela ne prouve pas.

## Comment le code est rangé

Le chiffrement est dans `src/crypto` (WebCrypto seulement, aucune dépendance), le protocole partagé dans `src/shared`, le Worker et le Durable Object dans `src/worker`.

L'interface, dans `src/client`, est écrite en React, avec Motion pour les animations et Tailwind CSS pour le style. Le design system est dans `src/client/design-system` ; chaque écran (`landing`, `create`, `open`, `follow`, `ask`, `answer`) est une feature avec son adaptateur HTTP, ses cas d'usage, son état et ses composants. Seul `src/client/main.tsx` les assemble.

Le tableau de bord, dans `src/dashboard`, est une autre page et un autre Worker, construits à part dans `dist/dashboard`. Il suit les mêmes règles et reprend les pièces du site, jamais ses écrans. Il ne parle au service que par `src/worker/operations.ts`.

L'outil en ligne de commande, dans `src/cli`, reprend tels quels le chiffrement, le protocole et les cas d'usage du site : créer, ouvrir, suivre, demander, répondre. Il leur donne des adaptateurs faits pour Node, un terminal, un disque et le réseau, que seul `src/cli/main.ts` assemble. Une commande est un fichier de `src/cli/commands`. `scripts/build-cli.mjs` en fait un paquet npm dans `dist/cli`, et rien d'autre dans le dépôt n'en dépend.

Chaque feature range ses textes dans `messages/fr.ts` et `messages/en.ts`, côte à côte. Le français sert de référence : le typage refuse un dictionnaire anglais auquel il manque un texte. `src/client/i18n` choisit la langue, écrit les tailles, les dates et les durées à la manière du pays, et retient sur l'appareil la langue choisie avec le bouton.

`test/node/architecture.test.ts` fait respecter ces frontières : une feature n'en importe pas une autre, seuls les adaptateurs parlent au réseau, aucun HTML n'est inséré par chaîne de caractères, l'aléa et le chiffrement passent par WebCrypto. La politique de sécurité du contenu (CSP) interdit tout script ou style venu d'ailleurs.

Les pages publiques, l'accueil, la demande de secret, la comparaison et les mentions légales, se lisent aussi sans JavaScript : un moteur de recherche, un assistant ou un navigateur texte y trouve les mêmes textes, à une adresse par langue. La construction les écrit en HTML (`src/client/plain.tsx`), et la feuille de style les cache tant que le script peut démarrer, parce qu'un lien de secret s'ouvre à la même adresse que l'accueil. Pour ajouter une page, écrivez son adresse, son titre et son résumé dans `projectConfig.pages`, son composant dans une feature, et la ligne qui les relie dans `src/client/app/text-pages.tsx` : la construction, le plan du site et `pnpm live-check` la prennent d'eux-mêmes.

La comparaison avec d'autres services, sur `/compare` et `/fr/comparaison`, a ses réponses à part, dans `src/project/comparison.ts` : une par service et par question, dans les deux langues, avec l'adresse où elle a été lue. Les pages n'en répètent aucune, et un test refuse une réponse sans source.

Tout ce qui définit l'application (nom, langues, durées, limites, réglages du chiffrement) tient dans `src/project/config/index.ts`. Un test vérifie que les domaines y concordent avec ceux de `wrangler.jsonc` et de `wrangler.dashboard.jsonc`.

## Héberger votre instance

[docs/deploy.fr.md](docs/deploy.fr.md) met votre copie en ligne, sous votre nom et à votre adresse, avec l'offre gratuite de Cloudflare pour commencer. Tout part de votre poste, jamais de GitHub : un accès volé au dépôt ne suffit pas à changer le site. La même page présente le tableau de bord, les versions suivantes, et comment recevoir les corrections de ce dépôt.

## Contribuer

Les issues et les propositions de modification sont bienvenues, en français comme en anglais. [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md) explique comment préparer une modification et ce que la CI vérifie. Une faille se signale en privé, jamais dans une issue publique : la marche à suivre est dans [SECURITY.fr.md](SECURITY.fr.md). Les échanges suivent le [code de conduite](CODE_OF_CONDUCT.fr.md).

## Licence

Le code est sous licence MIT, voir [LICENSE](LICENSE). Les composants tiers livrés avec le site (React, Motion, les icônes Tabler, les polices Geist) et leurs licences sont listés dans [THIRD_PARTY_NOTICES.fr.md](THIRD_PARTY_NOTICES.fr.md).
