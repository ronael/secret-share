# Read Once Secret

[English](README.md) · Français

Read Once Secret sert à envoyer un mot de passe, un texte ou des fichiers par un lien qui ne s'ouvre qu'une fois. Le contenu est chiffré dans le navigateur de la personne qui l'envoie. La clé est dans le lien, après le `#`, et un navigateur n'envoie jamais cette partie au serveur. Le serveur ne garde donc que des données chiffrées, qu'il ne peut pas lire. Il les efface dès qu'elles ont été lues, ou à l'expiration.

Le service est en ligne, gratuit et sans compte : <https://readoncesecret.com>. Pour le lancer sur votre ordinateur, voyez [Essayer en local](#essayer-en-local). Pour ouvrir votre propre service, voyez [Héberger votre instance](#héberger-votre-instance).

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo-fr-fixe.webp">
  <img src="docs/images/demo-fr.webp" width="838" alt="Une personne écrit un mot de passe et copie le lien. Son destinataire l'ouvre sur son téléphone, sans rien installer, et lit le mot de passe. Quand quelqu'un rouvre le lien plus tard, il n'y a plus rien à lire.">
</picture>

Le site existe en français et en anglais. Il s'ouvre dans la langue du navigateur, et un bouton en haut de la page permet d'en changer. L'adresse `/fr` s'ouvre toujours en français.

## Comment le secret est protégé

Le navigateur tire une clé de 32 octets au hasard et chiffre le contenu en AES-256-GCM. Tout texte est complété jusqu'à 64 Kio, si bien qu'un code de quatre chiffres et une page entière ont la même taille chiffrée ; un fichier, ou l'archive ZIP qui en réunit plusieurs, est chiffré par blocs de 64 Kio, nom et taille compris. Le serveur ne connaît donc pas la longueur d'un texte, et ne connaît la taille d'un fichier qu'à 64 Kio près. De la même clé, le navigateur dérive un jeton d'ouverture (HKDF-SHA-256). Le serveur n'en garde que l'empreinte, et ne reçoit le jeton lui-même qu'à l'ouverture. Il peut ainsi refuser d'ouvrir le secret, mais il ne peut pas le déchiffrer.

Le serveur tire l'adresse d'un secret au hasard, et la personne qui crée le secret ne peut pas la choisir. Un lien qui a déjà servi ne peut donc pas resservir à livrer autre chose.

Une photo part sans le lieu, la date ni l'appareil qui y sont notés. On peut aussi lui mettre un filigrane, par exemple pour dire à qui est destinée la copie d'une pièce d'identité. Tout cela se passe dans le navigateur, avant le chiffrement.

On peut ajouter une phrase de passe, qui complète la clé (PBKDF2-SHA-256, 600 000 itérations). Quelqu'un qui n'a que le lien ne peut alors pas lire le secret, qui est détruit après 5 essais faux.

Quand on suit un lien, la page demande d'abord au serveur si le secret est toujours là. S'il a déjà été lu ou s'il a expiré, elle le dit tout de suite, sans qu'on ait à cliquer. Si la connexion lâche pendant l'ouverture, la même page peut réessayer pendant 15 minutes, davantage pour un gros fichier (27 minutes pour 100 Mo). Sur toute autre page, le secret est déjà ouvert. Le serveur efface le contenu dès que la page confirme l'avoir reçu, ou au bout de ce délai. Un texte ouvert se masque dès que la page n'est plus à l'écran, et il faut un clic pour le revoir.

On peut copier le lien, le partager, ou l'afficher en QR code pour passer d'un ordinateur à un téléphone. Le QR code est calculé dans la page, sans bibliothèque ni service extérieur.

La personne qui envoie le secret reçoit aussi un lien de suivi. Ce lien dit si le secret a été ouvert, et permet de l'effacer avant, par exemple s'il est parti à la mauvaise personne. Comme il ne contient pas la clé, il ne permet pas de lire le secret.

Côté serveur, tout tourne sur Cloudflare : un Worker, un Durable Object par secret, qui compte les essais et efface le contenu au bon moment, et un stockage R2 situé dans l'Union européenne. [docs/security.fr.md](docs/security.fr.md) détaille ce qui reste lisible si une partie de la chaîne est compromise, les limites de l'approche et ce qu'il faut vérifier dans la durée. [docs/format.fr.md](docs/format.fr.md) décrit les liens, le chiffrement et l'API, pour qui veut écrire un programme compatible sans lire le code.

## Demander un secret

Sur la page `/request` (`/fr/demande` en français), on demande un mot de passe à quelqu'un au lieu de lui en envoyer un. La page donne deux liens. Le premier est à envoyer. Il permet de répondre une seule fois, et ne permet pas de lire la réponse. Le second, le lien privé, est à garder, et il ouvre la réponse. Si on craint de le perdre, on peut ajouter une passkey ou une phrase de passe à la demande, puis revenir par le lien envoyé.

La personne qui répond écrit un texte ou choisit des fichiers, sans compte et sans rien régler. Sa réponse est un secret ordinaire, effacé une fois lu, ou au bout de 7 jours. Le lien de ce secret est chiffré à son tour, pour la personne qui a demandé (HPKE, RFC 9180). Ni le service, ni quelqu'un qui n'a que le lien de la demande ne peuvent lire la réponse.

Le service ne sait ni qui demande, ni qui répond. [docs/security.fr.md](docs/security.fr.md#demander-un-secret) dit ce que cela change, et comment éviter qu'un lien remplacé en route livre la réponse à quelqu'un d'autre. La page n'existe que si tout le monde peut créer des secrets, puisque la personne qui répond en crée un.

## Depuis un terminal

`readonce` fait la même chose que le site, sans navigateur. Il chiffre et déchiffre sur votre ordinateur, avec le même code, et un lien créé d'un côté s'ouvre de l'autre.

```bash
readonce send                              # demande le texte, sans l'afficher
readonce send contrat.pdf -e 1h -p         # envoie un fichier, pour une heure, avec une phrase de passe
readonce open 'https://<domaine>/#v1…'     # affiche le texte, ou enregistre le fichier ici
readonce request --wait -o cle.txt         # demande un secret à quelqu'un, et écrit sa réponse dans ce fichier
```

Le résultat sort seul sur la sortie standard, un code de sortie dit ce qui s'est passé, et un secret donné en argument est refusé, parce qu'il resterait dans l'historique. [src/cli/README.fr.md](src/cli/README.fr.md) donne toutes les commandes, dont celle qui sert à [donner une clé à un agent d'IA](src/cli/README.fr.md#donner-une-clé-à-un-agent) sans la coller dans la conversation, et [docs/security.fr.md](docs/security.fr.md#depuis-un-terminal) ce qui change par rapport à la page.

Installez-le avec `npm install -g readonce`. C'est un seul fichier JavaScript, sans dépendance, pour Node 22.18 ou plus récent. Pour vérifier d'abord qu'il vient bien de ce dépôt, suivez [docs/security.fr.md](docs/security.fr.md#depuis-un-terminal). Vous pouvez aussi le construire vous-même : après `pnpm build`, lancez `node dist/cli/readonce.mjs`.

## Essayer en local

Il faut Node 22.19, 24.2 ou plus récent (`.nvmrc` donne la version de la CI), et pnpm par Corepack (`corepack enable`), qui prend la version épinglée dans `package.json`. Depuis sa version 25, Node ne fournit plus Corepack : installez-le d'abord avec `npm install -g corepack`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

Le site s'ouvre sur <http://localhost:8787>, avec le formulaire de création en haut de la page d'accueil. Si vous réservez la création (voir [docs/deploy.fr.md](docs/deploy.fr.md)), elle passe sur <http://localhost:8787/new> ; en local seulement, `.dev.vars` lève alors la vérification Cloudflare Access, et le Worker ne l'accepte que pour une adresse localhost.

`pnpm dev:dashboard` ouvre en plus le tableau de bord privé de la personne qui tient le service, sur <http://localhost:8788>. Pour le voir rempli sans attendre de vrais chiffres, <http://localhost:8788/example> en montre d'inventés ; la fin de l'adresse choisit la situation (`#alerte`, `#nouveau`, `#panne`…). Le vrai demande une passkey, même en local : le terminal affiche le lien qui en crée une d'essai.

## Vérifier

`pnpm check` lance les contrôles que la CI fait à chaque commit, sauf le parcours dans Chrome (`pnpm e2e`, plus bas) : les types, le linter, les tests du chiffrement et des parcours de création et d'ouverture sous Node, les tests du Worker dans le runtime de Cloudflare, et la construction.

L'un de ces tests invente ses cas. Des suites d'actions tirées au hasard, à plusieurs en même temps, pendant une panne du stockage ou à l'instant de l'échéance, sont jouées sur le vrai Worker et comparées à un modèle du service (`test/worker/model/`) : un secret ne se donne qu'à une seule page, et rien de son contenu ne reste après sa fin. [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md#ce-qui-est-vérifié) dit comment en jouer des milliers d'autres.

La construction est reproductible : depuis le même commit, n'importe qui obtient exactement les mêmes octets. Le bas de page donne ce commit ; partez donc d'un clone du dépôt, pas d'une archive ZIP, qui ne le connaît pas. `dist/manifest.json` liste l'empreinte de chaque fichier servi, la CI publie la sienne à chaque commit, et `pnpm live-check https://<domaine>` compare un site en ligne à votre construction dans Google Chrome, fichier par fichier, en-têtes de sécurité compris, puis y crée deux secrets de test, un texte et un fichier, les ouvre et vérifie qu'ils ne s'ouvrent plus. `pnpm e2e` joue ce même contrôle sur un Worker local ; la CI le lance à chaque commit. Ce contrôle détecte une erreur ou une modification grossière, mais un attaquant prudent peut lui échapper. [docs/security.fr.md](docs/security.fr.md#les-limites) explique pourquoi. Pour vérifier ce que votre propre navigateur a reçu, lors d'une visite ordinaire, `pnpm live-check --har export.har` compare hors ligne l'export HAR de l'onglet Réseau à la construction ; [docs/security.fr.md](docs/security.fr.md#vérifier-sa-visite) explique comment faire l'export.

`pnpm e2e` fait aussi passer des textes et des fichiers entre l'outil en ligne de commande et le site, dans les deux sens, coupures de connexion comprises. `dist/cli-manifest.json` donne l'empreinte des fichiers de cet outil, à part de ceux du site.

Pour vérifier la version en ligne, construisez le dernier déploiement, pas `main`, qui peut avoir avancé depuis. Chaque déploiement laisse une étiquette `deploy-…`, posée une fois le site contrôlé, et son lancement du workflow « Deploy », dans l'onglet Actions, dit qui l'a approuvé. Pour comparer le site au dernier déploiement :

```bash
tag=$(git describe --tags --match 'deploy-*' --abbrev=0)
git checkout "$tag" && pnpm install --frozen-lockfile && pnpm live-check https://<domaine>
```

Si vous ne voulez vérifier que le code, vous n'avez pas besoin de le construire. GitHub signe l'empreinte de chaque fichier que la CI construit depuis `main`, et la page donne celles de son script et de sa feuille de style. Enregistrez la page depuis l'onglet Réseau, puis, avec la ligne de commande de GitHub, en version 2.102.0 ou plus récente, et n'importe quel compte :

```bash
gh attestation verify index.html --repo ronael/secret-share --source-ref refs/heads/main
```

[docs/security.fr.md](docs/security.fr.md#vérifier-sa-visite) dit ce que cela prouve, et ce que cela ne prouve pas.

## Comment le code est rangé

Le chiffrement est dans `src/crypto` (WebCrypto seulement, aucune dépendance), le protocole partagé dans `src/shared`, le Worker et les Durable Objects dans `src/worker`.

L'interface, dans `src/client`, est écrite en React, avec Motion pour les animations et Tailwind CSS pour le style. Le design system est dans `src/client/design-system` ; chaque écran (`landing`, `create`, `open`, `follow`, `ask`, `answer`) est une feature avec son adaptateur HTTP, ses cas d'usage, son état et ses composants. Seul `src/client/main.tsx` les assemble.

Le tableau de bord, dans `src/dashboard`, est une autre page et un autre Worker, construits à part dans `dist/dashboard`. Il suit les mêmes règles et reprend les pièces du site, jamais ses écrans. Il ne parle au service que par `src/worker/operations.ts`.

L'outil en ligne de commande, dans `src/cli`, reprend tels quels le chiffrement, le protocole et les cas d'usage du site : créer, ouvrir, suivre, demander, répondre. Il leur donne des adaptateurs faits pour Node, un terminal, un disque et le réseau, que seul `src/cli/main.ts` assemble. Une commande est un fichier de `src/cli/commands`. `scripts/build-cli.mjs` en fait un paquet npm dans `dist/cli`, et rien d'autre dans le dépôt n'en dépend.

L'hôte sans Cloudflare, dans `src/server`, donne au même Worker ce que Cloudflare lui fournit : ses objets, son stockage et les fichiers du site, avec Node, SQLite et un dossier. `scripts/build-server.mjs` les réunit dans `dist/server`, et rien d'autre dans le dépôt n'en dépend.

Chaque feature range ses textes dans `messages/fr.ts` et `messages/en.ts`, côte à côte. Le français sert de référence : le typage refuse un dictionnaire anglais auquel il manque un texte. `src/client/i18n` choisit la langue, écrit les tailles, les dates et les durées à la manière du pays, et retient sur l'appareil la langue choisie avec le bouton.

`test/node/architecture.test.ts` fait respecter ces frontières : une feature n'en importe pas une autre, seuls les adaptateurs parlent au réseau, aucun HTML n'est inséré par chaîne de caractères, l'aléa et le chiffrement passent par WebCrypto. La politique de sécurité du contenu (CSP) interdit tout script ou style venu d'ailleurs.

Les pages publiques se lisent aussi sans JavaScript : un moteur de recherche, un assistant ou un navigateur texte y trouve les mêmes textes, à une adresse par langue. La construction les écrit en HTML (`src/client/plain.tsx`). Celles qui se lisent (la comparaison, les guides, les mentions légales) n'ont aucun script. L'accueil et la page de demande en ont un, et la feuille de style cache leur texte tant qu'il peut démarrer, parce qu'un lien de secret s'ouvre à la même adresse que l'accueil. Pour ajouter une page, écrivez son adresse, son titre et son résumé dans `projectConfig.pages`, son composant dans une feature, et la ligne qui les relie dans `src/client/app/text-pages.tsx` : la construction, le plan du site et `pnpm live-check` la prennent d'eux-mêmes.

La comparaison avec d'autres services, sur `/compare` et `/fr/comparaison`, a ses réponses à part, dans `src/project/comparison.ts` : une par service et par question, dans les deux langues, avec l'adresse où elle a été lue. Les pages n'en répètent aucune, et un test refuse une réponse sans source.

Tout ce qui définit l'application (nom, langues, durées, limites, réglages du chiffrement) tient dans `src/project/config`. `instance.ts` dit ce qui distingue un site d'un autre (son nom, son adresse, qui en répond), `index.ts` tout le reste. Un test vérifie que les domaines y concordent avec ceux de `wrangler.jsonc` et de `wrangler.dashboard.jsonc`.

## Héberger votre instance

Votre copie porte votre nom et votre adresse. Elle s'installe de deux façons.

Sur une machine à vous, avec Docker et sans compte chez personne : un fichier de quatre réglages, puis une commande, la même ensuite pour mettre à jour. [docs/self-hosting.fr.md](docs/self-hosting.fr.md) la donne, et permet d'abord d'essayer sur votre ordinateur.

Chez Cloudflare, avec son offre gratuite pour commencer : [docs/deploy.fr.md](docs/deploy.fr.md). La mise en ligne tourne sur GitHub, une fois que vous l'avez approuvée, depuis votre téléphone si vous voulez. La même page présente le tableau de bord, les versions suivantes, et comment recevoir les corrections de ce dépôt.

## Contribuer

Les issues et les propositions de modification sont bienvenues, en français comme en anglais. [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md) explique comment préparer une modification et ce que la CI vérifie. Signalez une faille en privé, et non dans une issue publique. La marche à suivre est dans [SECURITY.fr.md](SECURITY.fr.md). Tout le monde est tenu de respecter le [code de conduite](CODE_OF_CONDUCT.fr.md). Si le service vous est utile, vous pouvez aussi [offrir un café](https://buymeacoffee.com/ronael) à la personne qui le tient.

## Licence

Le code est sous licence MIT, voir [LICENSE](LICENSE) : vous pouvez l'installer, le modifier et le redistribuer, même dans une entreprise. Le nom « Read Once Secret » et son logo, l'œil fermé à clé, restent ceux du site officiel, pour que personne ne prenne une copie pour lui.

Les composants tiers livrés avec le site (React, Motion, les icônes Tabler, les polices Geist) et leurs licences sont listés dans [THIRD_PARTY_NOTICES.fr.md](THIRD_PARTY_NOTICES.fr.md).
