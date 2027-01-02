# Threat model: Read Once Secret
<!-- threat-model-format: 1 -->

Les promesses du service, une par ligne, pour qui modifie ou relit ce code, personne ou agent. `docs/security.fr.md` les explique ([in English](docs/security.md)). Aucune ne se casse en passant : `AGENTS.md` dit comment en changer une.

Chaque promesse (I…, G…) nomme le code qui la tient, et `test/sabotages/` contient au moins une faute qui la casse. `pnpm sabotage` vérifie que chaque faute est refusée ; `test/node/threat-model.test.ts`, que rien ici ne parle d'un code disparu. Les numéros ne changent pas : une promesse retirée garde le sien, marqué « (retirée) ».

## System

Read Once Secret transmet un mot de passe, un texte ou des fichiers par un lien qui ne s'ouvre qu'une fois, et permet d'en demander un à quelqu'un. Le navigateur, ou l'outil en ligne de commande `readonce`, chiffre ; le serveur ne garde que du chiffré, qu'il efface après lecture ou à l'échéance.
Un Worker Cloudflare exposé à tout Internet, sans compte ; un Durable Object SQLite par secret ; les contenus dans R2, dans l'Union européenne ; une page React sans aucun tiers ; un tableau de bord privé, dans un Worker à part, derrière une passkey.
Une seule personne tient le service. Le code est public, et des agents y travaillent.
D'autres l'installent chez eux, sous leur nom : le même Worker, sur Node, SQLite et un dossier, derrière leur proxy HTTPS, sans tableau de bord.
Ne partent pas en ligne : `test/`, `docs/`, `scripts/`, `src/dashboard/client/example/`. Une copie emporte pourtant `scripts/instance-pages.mjs` et ce qu'il emploie, qui écrivent ses pages.

## Principals

- P1 N'importe qui sur Internet : sans compte ni connexion. Controls: ses requêtes à l'API, leur nombre et leur ordre. Trusted for: rien.
- P2 La personne qui envoie : Controls: le contenu, le nom et le type d'un fichier, une archive, le lien qu'elle donne. Trusted for: rien, vis-à-vis de qui reçoit.
- P3 La personne qui reçoit, ou qui demande : Controls: sa page, sa phrase de passe, sa passkey. Trusted for: lire ce que son lien ouvre.
- P4 Qui voit passer un lien : Controls: ce lien, et parfois les messages qui le portent. Trusted for: rien.
- P5 Le serveur, son stockage et Cloudflare : Controls: tout ce que le service garde et répond. Trusted for: être disponible et n'ouvrir qu'une fois ; jamais pour garder un contenu secret.
- P6 L'auteur d'une dépendance, d'une action GitHub ou d'un outil de construction : Controls: le code qu'il publie. Trusted for: rien avant relecture.
- P7 Un contributeur ou un agent : Controls: le changement qu'il propose, et les textes qu'il lit en chemin. Trusted for: proposer, jamais fusionner ni mettre en ligne.
- P8 Le propriétaire : Controls: les comptes GitHub, Cloudflare et npm. Trusted for: fusionner, approuver une mise en ligne, que suit l'image Docker, publier l'outil, changer un réglage.
- P9 Un autre compte de l'ordinateur où tourne l'outil : Controls: ses fichiers, ses tubes, ce qu'il pose dans un dossier partagé. Trusted for: rien.
- P10 Qui installe une copie : Controls: sa machine, ses réglages, son proxy, les pages qu'il sert. Trusted for: la même chose que P5, auprès de ses propres visiteurs ; jamais pour parler au nom du site officiel.

## Assets

- A1 Le contenu des secrets et des réponses : des mots de passe et des fichiers réels.
- A2 Les clés et les jetons des liens, les phrases de passe : de quoi lire A1.
- A3 L'anonymat : qui envoie, qui lit, quand, depuis quelle adresse.
- A4 Le code servi aux visiteurs, l'outil que donne npm et l'image que donne GitHub : une version piégée lit tout ce qui passe ensuite.
- A5 Le jeton Cloudflare, l'approbation d'une mise en ligne, le droit d'écrire dans le dépôt GitHub et le compte npm : de quoi remplacer A4.
- A6 La passkey du tableau de bord : les totaux, et l'effacement d'un secret dont on a déjà le lien.
- A7 Les quotas de l'offre Cloudflare : une fois épuisés, plus rien ne s'ouvre jusqu'au lendemain.
- A8 Le nom et le logo du site officiel : la confiance qu'on lui fait.

## Wanted

- W1 Lire un secret, ou la réponse à une demande, sans son lien. Where: S1, S2, S3, S4. Why: c'est la promesse du service.
- W2 Faire donner un contenu à deux pages, ou deux fois. Where: S3. Why: « ne s'ouvre qu'une fois ».
- W3 Une clé, une phrase ou un contenu en clair qui sort du navigateur ou de l'outil, par une requête, une adresse, un journal, un stockage ou un tiers. Where: S1, S2, S6. Why: le serveur ne doit jamais pouvoir lire.
- W4 Un contenu qui survit à sa lecture ou à son échéance. Where: S3. Why: l'effacement est promis.
- W5 Essayer une phrase de passe plus de cinq fois en ligne. Where: S3, S4. Why: un lien intercepté ne doit pas suffire.
- W6 Mettre un code en ligne, publier une version de l'outil ou faire signer une image au nom de `main` sans l'accord du propriétaire, ou changer le site sans que le contrôle quotidien voie l'écart. Where: S7, S12. Why: ce code voit tout.
- W7 Entrer dans le tableau de bord, ou en tirer autre chose que des totaux. Where: S5. Why: il ne doit rien savoir des secrets.
- W8 Apprendre d'un secret ou d'une personne plus que ce qu'annonce `docs/security.fr.md`. Where: S1, S3, S5. Why: l'anonymat est promis.
- W9 Une copie, installée sans toucher au code, qui passe pour le site officiel, appelle quelqu'un, ou redonne un secret après un arrêt. Where: S11. Why: qui l'installe et qui la visite comptent sur les mêmes promesses.

## Not wanted

- N1 Ce que voit un appareil infecté, ou une extension autorisée à lire les pages. Reason: aucun chiffrement n'en protège. Source: `SECURITY.fr.md`.
- N2 Qui a le lien avant son destinataire l'ouvre, sans phrase de passe. Reason: c'est ce que fait un lien. Source: `SECURITY.fr.md`.
- N3 Qui peut changer les messages remplace un lien par le sien. Reason: le service ne sait pas qui est de l'autre côté. Source: `docs/security.fr.md`.
- N4 Une phrase de passe faible se devine hors ligne, par qui a le lien et le chiffré. Reason: annoncé. Source: `docs/security.fr.md`.
- N5 Cloudflare voit les adresses IP, les heures et les tailles arrondies. Reason: c'est l'hébergeur. Source: `docs/security.fr.md`.
- N6 Qui contrôle le compte Cloudflare, ou le compte GitHub et son approbation, peut servir un code piégé ; qui contrôle le compte npm, publier un outil piégé. Reason: annoncé ; un chemin qui se passe de ces comptes, lui, nous intéresse. Source: `docs/security.fr.md`.
- N7 User les cinq essais d'un secret dont on a l'identifiant, ou le plafond du jour avec des centaines de connexions. Reason: mesuré et annoncé. Source: `docs/security.fr.md`.
- N8 L'historique du navigateur, l'image du sélecteur d'applications d'un iPhone. Reason: aucune page ne peut l'empêcher. Source: `docs/security.fr.md`.
- N9 Un texte reçu qui agit sur un terminal resté hors de l'UTF-8, où certaines lettres passent pour des commandes. Reason: tout programme qui les affiche y fait de même, et les écrire en toutes lettres abîmerait les émojis et d'autres langues partout où `LANG` manque. Source: `docs/security.fr.md`.
- N10 Épuiser les 100 000 requêtes par jour de l'offre gratuite, même depuis une seule connexion ; fermer la création vers 90 000, et retarder avant cela, d'une heure au plus, qui attend une réponse ; savoir, en créant une demande, que la journée est chargée. Reason: Cloudflare les compte avant que le Worker réponde ; seule une règle de débit de la zone, ou l'offre payante, l'arrête. La pause conseillée ne donne aucun nombre. Source: `docs/security.fr.md`.

- N11 Qui peut fusionner dans `main` écrit aussi la page qu'on lit avant d'approuver. Reason: GitHub lance le workflow de la version à approuver ; la comparaison qu'il dessine lui-même n'en dépend pas, et le guide y renvoie. Source: `docs/deploy.fr.md`.
- N12 Ce que garde une photo nettoyée : les couleurs propres à l'écran d'une capture, sans son nom ni son numéro, les autres images d'un HEIC, les quelques points que son encodeur cache au bord pour arrondir sa taille, ce qu'un logiciel a laissé sous une partie transparente, et une date sans heure dans le nom du fichier, que quelqu'un a peut-être écrite. Une vidéo, un PDF ou un TIFF, qui partent tels quels. Un filigrane qu'un logiciel de retouche efface. Un fichier que Firefox laisse réenregistrer avant que la page l'ait lu, ce qu'elle remet à plus tard quand l'envoi est trop lourd. Reason: annoncé. Source: `docs/security.fr.md`.
- N13 Qui tient une copie peut en changer les pages, et lire ce qui y passe ensuite. Reason: c'est sa machine ; les mentions légales de la copie disent qui la tient. Source: `docs/self-hosting.fr.md`.
- N14 Une sauvegarde des données d'une copie, remise en place, rouvre des secrets déjà lus. Reason: annoncé ; le service ne peut pas le savoir. Source: `docs/self-hosting.fr.md`.
- N15 Qui peut écrire dans le dépôt publie une image sans l'approbation, depuis un workflow de sa propre branche, ou remet une ancienne des nôtres sous « latest ». Reason: GitHub ne réserve ce droit ni à une branche, ni à un environnement ; la signature dit de quelle branche et de quel commit vient une image, le guide montre comment la lire, et le contrôle de chaque jour la lit aussi (I72). Source: `docs/deploy.fr.md`.

## Validation

- V1 Un constat nomme qui agit (P…), ce qu'il envoie, le chemin dans le code jusqu'à l'effet, et la promesse cassée (I…, G…).
- V2 Un déni de service ne compte que si une personne seule l'obtient, depuis peu de connexions, malgré les plafonds de `projectConfig.limits`.
- V3 Un test se joue seul : `pnpm vitest run --config vitest.node.config.ts <fichier>`, `vitest.worker.config.ts` pour `test/worker/`, ou `vitest.server.config.ts` pour `test/server/`, après `pnpm build`. Jamais d'essai sur le site en ligne.
- V4 Une correction arrive avec le test qui l'aurait attrapée, et sa faute dans `test/sabotages/`.

## Surfaces

### S1 La page
- paths: `src/client/**`, `public/**`, `src/shared/security-headers.ts`
- reached by: P2, P3, P4, P5
- input: le fragment du lien, le texte et les fichiers choisis ou reçus, les réponses du serveur
- invariants:
  - I1 Un lien qui permet de lire quitte la barre d'adresse et l'historique de l'onglet dès le chargement. Enforced: `src/client/app/arrival.ts` `readArrival`.
  - I2 Le navigateur ne garde que la langue choisie et le fait qu'une passkey a déjà servi : jamais un secret, un lien, une phrase ni la valeur d'une passkey. Enforced: `src/client/main.tsx` `localStorage`.
  - I3 L'onglet oublie le lien et le jeton de lecture dès que tout est arrivé ; revenu par le lien envoyé, il ne retient que lui et, le temps que la réponse arrive, ce jeton, qui seul n'ouvre rien. Enforced: `src/client/main.tsx` `forget`.
  - I4 Un texte ouvert se masque dès que la page n'est plus à l'écran ou, sur un téléphone, dès qu'elle perd le focus, même s'il n'était pas encore arrivé ; il sort alors de la page. Enforced: `src/client/core/use-leaving.ts` `useLeaving`.
  - I5 La page se vide quand on la quitte : « Retour » ne remontre rien. Enforced: `src/client/app/mount.tsx` `pagehide`.
  - I6 Un champ où l'on écrit un secret refuse correction, suggestion, traduction et mémorisation ; un secret ou un lien affiché ne se traduit pas. Enforced: `src/client/design-system/Field.tsx` `SECRET_FIELD`.
  - I7 Un fichier reçu perd les caractères qui déguisent son nom, et prend une forme que tous les disques acceptent avant d'être jugé et montré ; il s'enregistre toujours sous un type neutre, et la page prévient s'il est dangereux, ou si elle ne voit pas tout d'une archive. Enforced: `src/client/core/save-file.ts` `application/octet-stream`.
  - I8 Rien n'est reçu, donc effacé du serveur, avant d'avoir été déchiffré et, pour un fichier, relu là où le navigateur le garde ; un fichier trop gros pour l'appareil se refuse avant l'ouverture, quand la page peut le savoir ; elle ne dit « effacé », ou le service disponible, que si le serveur vient de le confirmer, et ne dit plus qu'un secret attend dès qu'un essai perdu en route a pu l'ouvrir ; ce qu'un filtre ou un Wi-Fi envoie à la place d'un fichier ne passe pas pour un fichier abîmé, et se redemande. Enforced: `src/client/features/open/usecases/open-secret.ts` `received`.
  - I9 La politique de sécurité n'admet ni autre origine, ni code en ligne, ni politique Trusted Types, ni base, ni formulaire, ni cadre. Enforced: `src/shared/security-headers.ts` `contentSecurityPolicy`.
  - I10 Avant de laisser répondre à une demande, la page dit qu'elle ne sait pas qui demande ; ouverte par un lien privé, elle dit que la personne qui l'a donné lira aussi la réponse. Enforced: `src/client/features/answer/components/Writing.tsx` `t.caution`.
- sinks: requêtes à l'API, stockage du navigateur, adresse, presse-papiers, fichier enregistré

### S2 Le chiffrement et le format
- paths: `src/crypto/**`, `src/shared/**`, `docs/format/**`, `docs/format.md`, `docs/format.fr.md`
- reached by: P2, P4, P5
- input: des octets chiffrés, un fragment de lien, un en-tête de fichier, une clé publique
- invariants:
  - I11 Chaque secret a sa propre clé de 32 octets, tirée au hasard et jamais réemployée. Enforced: `src/crypto/keys.ts` `newMasterSecret`.
  - I12 Un nonce ne sert qu'une fois avec une clé : au hasard pour un message, numéro du bloc pour un fichier. Enforced: `src/crypto/file.ts` `recordNonce`.
  - I13 Chaque usage a sa clé, tirée par HKDF sous sa propre étiquette ; les clés AES ne se relisent pas. Enforced: `src/crypto/hkdf.ts` `hkdfAesKey`.
  - I14 Une phrase de passe s'étire par PBKDF2-SHA-256, 600 000 itérations, avec un sel propre au lien, partout pareil. Enforced: `src/crypto/keys.ts` `stretchPassphrase`.
  - I15 Un contenu altéré, tronqué ou réordonné est refusé en entier. Enforced: `src/crypto/file.ts` `finish`.
  - I16 Tous les textes chiffrés ont la même taille, un fichier ne montre la sienne qu'à 64 Kio près, et une archive ne date ses fichiers que du jour de l'envoi, en UTC. Enforced: `src/crypto/text.ts` `TEXT_PADDED_BYTES`.
  - I17 Un lien abîmé se reconnaît sur place, sans rien demander au serveur. Enforced: `src/crypto/link.ts` `checkCode`.
  - I18 L'identifiant d'un secret est tiré par le serveur, 16 octets au hasard qui ne disent rien, et voyage dans un en-tête, jamais dans une adresse. Enforced: `src/shared/protocol.ts` `newSecretId`.
- sinks: `crypto.subtle`

### S3 L'API et les objets
- paths: `src/worker/**`, `wrangler.jsonc`, `r2-lifecycle.json`
- reached by: P1, P2, P3, P4
- input: méthode, chemin, en-têtes, corps JSON, morceaux de fichier, et l'ordre où tout cela arrive
- invariants:
  - I19 Un contenu ne se donne qu'à une seule page, même si plusieurs l'ouvrent au même instant. Enforced: `src/worker/secret-box.ts` `open`.
  - I20 Cinq jetons faux détruisent le secret, arrivés un par un ou ensemble, avant qu'il s'ouvre comme après ; celui que la même page redonne, faute de réponse, ne compte qu'une fois, et ne laisse rien où chercher la phrase tapée, même avec le lien ; tant qu'il attend, un objet qui ne peut plus écrire, donc plus compter, refuse tous les jetons pareil, le bon comme les faux. Enforced: `src/worker/secret-box.ts` `attemptsLeft`.
  - I21 Passé l'échéance ou le délai de réception, rien ne s'ouvre ni ne se télécharge, que l'alarme ait sonné ou non. Enforced: `src/worker/secret-box.ts` `authorizeDownload`.
  - I22 Un contenu lu ou échu quitte R2, même après une panne ; R2 efface de lui-même ce qui a plus de huit jours. Enforced: `src/worker/secret-box.ts` `alarm`.
  - I23 Le contenu, même chiffré, n'entre jamais dans un Durable Object, dont Cloudflare garde l'historique. Enforced: `src/worker/secret-box.ts` `BLOBS`.
  - I24 D'un secret détruit ou d'une demande finie, il ne reste que la raison et un jour, pendant 30 jours ; ce que l'alarme n'a pas pu effacer s'efface au premier appel suivant. Enforced: `src/worker/tombstone.ts` `tombstone`.
  - I25 Un identifiant inconnu n'écrit rien dans l'objet qu'il désigne. Enforced: `src/worker/secret-box.ts` `status`.
  - I26 Le service ne garde aucune adresse IP : seulement un numéro de 14 bits, qui change chaque jour, tiré de l'adresse que donne Cloudflare ; le pays qu'il en déduit, deux lettres, ne s'ajoute qu'aux totaux du jour, jamais à un secret ni à une demande. Enforced: `src/worker/line.ts` `lineNumber`.
  - I27 Les plafonds de `projectConfig.limits` tiennent, même quand les requêtes arrivent ensemble ; se dire contrôle automatique n'en dispense pas, et ne cache rien aux alertes du tableau de bord ; compteur en panne, rien ne se crée. Enforced: `src/worker/daily-budget.ts` `reserve`.
  - I28 Une écriture venue de la page d'un autre site est refusée, création comprise, et rien n'est accepté en clair. Enforced: `src/worker/http.ts` `isSameOrigin`.
  - I29 L'API n'a que les adresses de `apiPaths` ; aucune n'efface sans jeton, ni ne montre les totaux ; celle qui dit si le service est disponible n'écrit rien de plus qu'une autre (I60) et ne donne aucun chiffre. Enforced: `src/shared/protocol.ts` `apiPaths`.
  - I30 Objets et fichiers restent dans l'Union européenne. Enforced: `src/worker/objects.ts` `inJurisdiction`.
  - I31 Un secret ou une demande déposés avant une mise en ligne se lisent et s'effacent après elle, comme après un retour à la version précédente. Enforced: `src/worker/secret-box.ts` `RECORD_KEY`.
- sinks: R2, stockage des objets, alarmes, journaux

### S4 Les demandes de secret
- paths: `src/worker/request-desk.ts`, `src/worker/request-routes.ts`, `src/crypto/request.ts`, `src/crypto/hpke.ts`, `src/crypto/spare-key.ts`, `src/client/features/ask/**`, `src/client/features/answer/**`
- reached by: P1, P3, P4, P5
- input: l'invitation, la réponse chiffrée, un double de clé, la valeur d'une passkey
- invariants:
  - I32 Le lien envoyé permet de répondre une fois, jamais de lire ni d'annuler ; la première réponse reste. Enforced: `src/worker/request-desk.ts` `answer`.
  - I33 La clé du lien privé est tirée au hasard, sans rapport avec le lien envoyé, et ne part jamais au serveur. Enforced: `src/crypto/request.ts` `newRequest`.
  - I34 Qui répond vérifie, en entier, que la clé présentée est celle du lien, et s'arrête sinon. Enforced: `src/crypto/request.ts` `acceptInvitation`.
  - I35 Un double de la clé ne s'ouvre qu'avec sa passkey ou sa phrase, qui n'a que cinq essais, même redéposée après une autre. Enforced: `src/worker/request-desk.ts` `unlock`.
- sinks: `crypto.subtle`, stockage des objets

### S5 Le tableau de bord
- paths: `src/dashboard/**`, `src/worker/operations.ts`, `wrangler.dashboard.jsonc`
- reached by: P1, P8
- input: les échanges WebAuthn, un cookie, un lien signalé
- invariants:
  - I36 Sans session ouverte par la passkey, rien : ni chiffre, ni effacement. Enforced: `src/dashboard/worker/entrance.ts` `isAdmitted`.
  - I37 Une signature n'ouvre que si elle vient de la passkey enregistrée, pour l'origine exacte du tableau, sur un défi à nous, de moins de cinq minutes, une seule fois. Enforced: `src/dashboard/worker/passkey.ts` `signedChallenge`.
  - I38 Un lien de création ne crée qu'une passkey, dans l'heure, jamais après un lien plus récent, et ferme toutes les sessions ; rien d'asynchrone entre ce contrôle et l'écriture. Enforced: `src/dashboard/worker/doorkeeper.ts` `create`.
  - I39 Une session dure sept jours au plus, finit côté serveur, et son cookie n'est lisible ni par la page, ni par le site. Enforced: `src/dashboard/worker/entrance.ts` `__Host-`.
  - I40 Le tableau n'a que deux opérations, des totaux sans identifiant et un effacement, qui arrête aussi un envoi en cours ; ni R2, ni objets des secrets. Enforced: `src/worker/operations.ts` `Operations`.
  - I41 D'un lien signalé, seul l'identifiant quitte la page, dans le corps d'une requête. Enforced: `src/shared/reported.ts` `findReported`.
- sinks: `Operations.neutralize`, stockage du portier

### S6 L'outil en ligne de commande
- paths: `src/cli/**`, `scripts/build-cli.mjs`
- reached by: P2, P4, P5, P9
- input: arguments, saisie au clavier, variables `READONCE_…`, réponses d'une instance, noms et textes reçus
- invariants:
  - I42 Un secret ou une phrase donnés en argument sont refusés, et jamais répétés ; au clavier, rien ne s'affiche. Enforced: `src/cli/commands/sending.ts` `askHidden`.
  - I43 Les arguments, donc un lien et sa clé, quittent la liste des programmes dès le démarrage. Enforced: `src/cli/main.ts` `process.title`.
  - I44 L'outil ne parle qu'à l'instance choisie, en HTTPS vérifié, sans suivre de redirection, et dit quand un lien mène ailleurs. Enforced: `src/cli/adapters/http.ts` `httpsRequest`.
  - I45 `READONCE_PASSPHRASE` ne part que vers l'instance attendue, comparée par son origine entière. Enforced: `src/cli/commands/shared.ts` `origin`.
  - I46 Un fichier reçu n'écrit que dans le dossier voulu, ne remplace rien sans accord, et n'est lisible que par la personne, même à la place d'un ancien ; rien ne s'écrit dans un fichier ou un tube d'un autre compte. Sous Windows, les droits sont ceux du dossier ; ailleurs, l'outil prévient quand le disque montre qu'il ne les garde pas, ce qu'un disque externe ne montre pas sur un Mac. Enforced: `src/cli/adapters/node-files.ts` `0o600`.
  - I47 Un fichier part entier, ou pas du tout. L'outil redemande un secret ouvert tant que le serveur le garde, même si autre chose répond à sa place, et ne dit « reçu » qu'une fois le fichier sur le disque ; si l'endroit prévu refuse un secret déjà ouvert, il en demande un autre à la personne, quand elle est là ; une perte se dit, même seulement possible, et finit par un code d'erreur, comme une sortie cassée. Enforced: `src/cli/commands/opening.ts` `received`.
  - I48 Rien de reçu n'agit sur un terminal en UTF-8, et l'outil n'écrit rien d'autre que ce qu'on lui demande. Enforced: `src/cli/visible-text.ts` `visibleText`.
- sinks: disque, terminal, réseau

### S7 La construction, la CI et la mise en ligne
- paths: `scripts/**`, `.github/**`, `.githooks/**`, `.claude/**`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `oxlint.config.ts`, `vitest.*.config.ts`, `tsconfig*.json`
- reached by: P6, P7
- input: un commit, une pull request, une dépendance, une étiquette, l'approbation d'une mise en ligne
- invariants:
  - I49 Une mise en ligne attend l'approbation du propriétaire, qui voit d'abord chaque commit depuis la précédente ; elle part de `main`, qui en descend, n'envoie que des fichiers identiques, un à un, à ceux de la CI, et ne revient en arrière que vers une version approuvée. Enforced: `scripts/deploy.mjs` `checkSameFiles`.
  - I50 Le jeton Cloudflare n'est donné qu'à wrangler et à l'API de Cloudflare, sur une machine où rien ne se construit ni ne s'installe par script, et ne s'affiche jamais. Enforced: `scripts/cloudflare.mjs` `cloudflareEnv`.
  - I51 Chaque jour, un écart entre le site et la dernière mise en ligne approuvée fait échouer le contrôle, qui dit lequel, et ne se déclare au site qu'une fois sa page reçue ; le tableau de bord n'en compte que les passages lancés sur main, par l'horloge ou à la main. Enforced: `scripts/live-check.mjs` `checkLiveSite`.
  - I52 La CI teste une proposition sans droit d'écrire, sans secret, avec des actions épinglées par empreinte et les paquets exacts du verrou. Enforced: `.github/workflows/ci.yml` `--frozen-lockfile`.
  - I53 Seuls les jobs de signature ont le droit de signer, et ils ne lancent ni code du dépôt, ni paquet. Enforced: `.github/workflows/ci.yml` `attest`.
  - I54 Le même commit donne partout les mêmes octets. Enforced: `scripts/build.mjs` `commitOf`.
  - I55 Aucun paquet ne lance de script à l'installation hors d'une courte liste ; pnpm ne choisit pas une version de moins de sept jours, et un verrou qui change se relit paquet par paquet. Enforced: `pnpm-workspace.yaml` `minimumReleaseAge`.
- sinks: `wrangler deploy`, étiquettes `deploy-…`, attestations, paquet `readonce` sur npm

### S8 Les photos
- paths: `src/client/features/create/photo/**`, `src/client/features/create/usecases/prepare-files.ts`
- reached by: P2, P3
- input: une photo choisie, son nom, ce qu'un appareil ou une application y a écrit, le texte d'un filigrane
- invariants:
  - I56 Une photo part sans ce qu'elle dit sans le montrer (le lieu, la date, l'appareil, l'écran d'une capture), jusque dans son nom, à moins que la personne ne choisisse de le laisser ; on n'en garde que ce qui dessine l'image, et la taille d'impression d'un scan : un morceau inconnu s'en va aussi. Aucun fichier, photo ou non, ne part s'il a été modifié depuis qu'on l'a choisi. Enforced: `src/client/features/create/photo/read-photo.ts` `assembled`.
  - I57 Une photo que la page n'a pas su nettoyer ne part jamais comme si elle l'était : la page la nomme, et rien ne part. À plusieurs, elle prévient que désactiver l'option vaut pour toutes. Une photo dont le recadrage n'a fait que cacher une partie ne reçoit pas non plus de filigrane : un navigateur la redessinerait entière. Enforced: `src/client/features/create/photo/leaving.ts` `obstacleTo`.
  - I58 Un filigrane demandé est sur chaque photo, ou rien ne part ; la page relit l'image qu'elle a dessinée avant de l'envoyer, et le texte doit s'y voir. Enforced: `src/client/features/create/photo/redraw.ts` `isMarked`.
- sinks: le fichier à chiffrer

### S9 Les requêtes du jour
- paths: `src/worker/calls.ts`, `src/worker/daily-budget.ts`, `src/shared/pace.ts`, `src/client/core/repeat.ts`
- reached by: P1, P3, P4
- input: le nombre et le rythme des requêtes, la pause que conseille le serveur
- invariants:
  - I59 Les requêtes que l'offre de Cloudflare permet chaque jour se ménagent d'elles-mêmes : quand elles s'accumulent, qui attend une réponse la demande moins souvent, sans qu'une question perdue lui coûte une longue pause de plus ; vers 90 %, rien de nouveau ne se crée, et ce qui est déjà parti s'ouvre encore. Enforced: `src/worker/daily-budget.ts` `closesAt`.
  - I60 Elles se comptent à peu près, sans rien garder de qui les fait : une sur 250 tirée au sort, y compris la question que le Worker pose au compteur, et d'avance celles que seuls les objets recevront ; ce compte muet ou en panne, chaque réponse arrive quand même. Enforced: `src/worker/calls.ts` `isDrawn`.
- sinks: stockage du compteur du jour

### S10 Le lien pour offrir un café
- paths: `src/client/features/landing/components/Footer.tsx`, `src/client/app/App.tsx`, `src/client/app/PlainPage.tsx`
- reached by: P2, P3, P4
- input: l'adresse de `projectConfig.supportUrl`, qu'aucun visiteur ne choisit
- invariants:
  - I61 L'écran d'un lien (ouvrir, suivre, demander, répondre) ne demande jamais d'argent : la personne croirait devoir payer, ou quelqu'un le lui ferait croire. Sur les autres pages, rien ne part vers le site de dons tant qu'on ne clique pas. Enforced: `src/client/features/landing/components/Footer.tsx` `support = false`.
- sinks: un autre site, dans un nouvel onglet

### S11 Le service installé chez quelqu'un
- paths: `src/server/**`, `Dockerfile`, `.dockerignore`, `compose.yaml`, `scripts/build-server.mjs`, `scripts/instance-pages.mjs`, `docs/self-hosting.md`, `docs/self-hosting.fr.md`
- reached by: P1, P2, P3, P4, P10
- input: les réglages, une requête entière et l'en-tête du proxy, un lien signalé tapé au clavier, un arrêt à n'importe quel instant, la place qui reste
- invariants:
  - I62 Une copie porte le nom, l'adresse et l'éditeur de la personne qui l'installe, jamais ceux du site officiel, et ne démarre pas sans eux. Enforced: `src/server/settings.ts` `isOfficial`.
  - I63 Elle n'appelle personne, ni pour compter, ni pour chercher une mise à jour ; avec Docker et le proxy livré, aucune route ne mène dehors. Enforced: `compose.yaml` `internal: true`.
  - I64 Tuée à n'importe quel instant, ou lancée deux fois sur les mêmes données, elle ne donne rien deux fois, et garde ce qu'elle a annoncé. Enforced: `src/server/objects.ts` `locking_mode = EXCLUSIVE`.
  - I65 Un effacement interrompu se finit au démarrage suivant. Enforced: `src/server/objects.ts` `ringDueAlarms`.
  - I66 L'adresse d'un visiteur est celle qu'a vue le service ou le proxy déclaré, jamais celle qu'il se donne ; la création réservée à un réseau se juge sur elle. Enforced: `src/server/front.ts` `visitorAddress`.
  - I67 Ses journaux et ceux du proxy livré ne citent ni adresse IP, ni identifiant, ni jeton, ni chemin, même quand une visite est coupée. Enforced: `src/server/log.ts` `errorName`.
  - I68 Ses données ne se lisent que par le compte qui la lance ; avec Docker, ce n'est pas root, il n'a aucun privilège, et n'écrit que dans leur volume. Enforced: `src/server/main.ts` `umask`.
  - I69 Un lien signalé s'efface sans s'ouvrir, depuis la machine seulement, et n'y laisse pas sa clé. Enforced: `src/server/erasures.ts` `answerErasures`.
  - I70 Quand il reste moins d'un gigaoctet, rien de nouveau ne se dépose, et ce qui attend s'ouvre encore. Enforced: `src/server/disk.ts` `budgetWithin`.
- sinks: SQLite, dossier des données, journaux du service et du proxy

### S12 L'image Docker que donne GitHub
- paths: `scripts/image.mjs`, `scripts/evidence.mjs`, `.github/workflows/image.yml`
- reached by: P6, P7
- input: les images dont part la nôtre, ce que rend la construction dans Docker, une étiquette, l'événement qui lance la publication, un vieux lancement qu'on rejoue
- invariants:
  - I71 L'image ne part que de la version en ligne : celle dont quelqu'un a approuvé la mise en ligne, qui en porte l'étiquette `deploy-…`, et qu'aucune autre mise en ligne n'a suivie dans l'histoire du dépôt. Si l'image contient autre chose que les fichiers de la CI et les licences, par-dessus l'image nommée dans `Dockerfile`, ou si elle ne démarre pas sur l'une des deux sortes de processeurs, rien ne part. Dans un dépôt public, un lancement qui la publie sans la faire signer échoue. Enforced: `scripts/image.mjs` `deployedTag`.
  - I72 Chaque jour, une image `latest` qu'`image.yml` n'a pas signée, sur main, pour la dernière mise en ligne, fait échouer le contrôle, qui laisse une heure à celle d'une nouvelle version. Enforced: `.github/workflows/protections.yml` `attestation verify`.
- sinks: registre d'images de GitHub, sous l'étiquette `deploy-…` et `latest`

## Global invariants

- G1 Une clé, une phrase de passe ou un contenu en clair ne part jamais au serveur : il ne reçoit que du chiffré et des empreintes. Enforced: `src/client/features/create/usecases/create-secret.ts` `encryptText`.
- G2 Ni clé, ni lien, ni identifiant, ni adresse IP, ni contenu n'entre dans une console ou un journal ; Cloudflare ne garde pas de ligne par requête. Enforced: `wrangler.jsonc` `invocation_logs`.
- G3 Aucun tiers : la page, le Worker et l'outil ne parlent qu'au service, et personne d'autre ne reçoit ses requêtes. Enforced: `test/node/architecture.test.ts` `réserve le réseau aux adaptateurs`.
- G4 Tout le chiffrement passe par WebCrypto, tout le hasard par `crypto.getRandomValues`, sans bibliothèque. Enforced: `src/crypto/bytes.ts` `getRandomValues`.
- G5 Ce qui a été envoyé en v1 s'ouvre toujours : ni le format, ni l'API, ni les exemples publiés ne changent en place. Enforced: `test/node/format.test.ts` `vectors`.
- G6 Le navigateur ne reçoit que React, React DOM et Motion, à des versions exactes. Enforced: `package.json` `dependencies`.
- G7 Aucun texte, reçu ou non, n'est inséré comme HTML. Enforced: `test/node/architecture.test.ts` `n'insère jamais de HTML par chaîne de caractères`.
- G8 Aucun contrôle ne se desserre en silence : règles de lint, types, tests joués, exceptions, étapes de la CI, réglages d'agents. Enforced: `test/node/guards.test.ts` `garde-fous`.
