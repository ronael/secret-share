# Le format : liens, chiffrement et API

[English](format.md) · Français

Cette page suffit pour écrire un programme qui ouvre ce qu'envoie le site, ou qui crée ce que le site ouvre, sans lire le code. Tout ce qui suit est la version 1. Elle ne change jamais sur place : les liens déjà envoyés doivent continuer de marcher, et un changement incompatible annoncerait une autre version au début du lien. L'en-tête d'un fichier et les réponses de l'API peuvent un jour gagner un membre : ignorez ceux que vous ne connaissez pas.

[`format/vectors.json`](format/vectors.json) contient des exemples de tout ce qui est décrit ici, les uns à ouvrir, les autres à refuser. [`test/node/format.test.ts`](../test/node/format.test.ts) vérifie que le site ouvre les premiers et refuse les autres, et [la dernière partie](#les-exemples) dit comment s'en servir.

## Notations

- `‖` met des octets bout à bout. `u32(n)` et `u64(n)` sont des entiers non signés de 4 et 8 octets, l'octet de poids fort devant.
- Les textes sont en UTF-8. Les étiquettes, entre guillemets, sont en ASCII simple, sans octet final.
- **base64url** est celui de la RFC 4648, section 5, sans remplissage. Une valeur a une seule écriture : refusez un caractère hors de l'alphabet, un `=`, ou des bits inutilisés qui ne seraient pas nuls.
- `HKDF(clé, étiquette, n)` est HKDF-SHA-256 (RFC 5869), avec un sel vide et l'étiquette comme `info`, et donne `n` octets.
- `SEAL(clé, étiquette, clair)` est `iv ‖ AES-256-GCM(clé, iv, clair)`, avec 12 octets au hasard pour `iv`, l'étiquette comme donnée authentifiée, et les 16 octets du code d'authentification à la fin.

## Les liens

Un lien est l'adresse du site (`https://`, l'hôte, et le port s'il y en a un), puis `/#`, puis un fragment, que les navigateurs n'envoient jamais. Il y en a quatre sortes.

| Fragment | Qui l'a | Ce qu'il permet |
| --- | --- | --- |
| `v1.<id>.<M>.<contrôle>` ou `v1.<id>.<M>.p.<contrôle>` | le destinataire | ouvrir le secret ; `.p` dit qu'il faut aussi une phrase de passe |
| `s1.<id>.<jeton>.<contrôle>` | la personne qui l'a envoyé | savoir ce qu'est devenu le secret, ou l'effacer avant qu'il soit lu |
| `d1.<id>.<K>.<contrôle>` | la personne à qui on demande | répondre à une demande de secret |
| `r1.<id>.<S>.<contrôle>` | la personne qui demande | lire la réponse, ou annuler la demande |

Les valeurs d'un fragment sont en base64url. `id` fait 16 octets, tirés au hasard par le serveur (22 caractères). `M`, `jeton`, `K` et `S` font 32 octets (43 caractères).

`contrôle` est le CRC-24 d'OpenPGP (RFC 9580, section 6.1 : valeur initiale `0xB704CE`, générateur `0x1864CFB`, bit de tête compris), calculé sur les caractères du fragment qui précèdent son dernier point, donc ni sur l'adresse, ni sur le `#`. Il s'écrit sur trois octets, celui de poids fort devant, soit quatre caractères. Un lecteur doit le vérifier, et refuser le lien, **avant de demander quoi que ce soit au serveur** : chaque jeton faux compte pour un essai, et le cinquième efface le secret.

Un lecteur doit aussi refuser, même quand `contrôle` est juste, tout ce qui n'a pas exactement l'une de ces formes : une version, une lettre ou une marque qu'il ne connaît pas, un `id` qui ne fait pas 16 octets, une clé qui n'en fait pas 32. Il ne devine jamais.

Autour d'un lien collé, un programme peut retirer les espaces, les guillemets et les chevrons, et lire `%23` comme le `#` que certains logiciels récrivent ainsi. Il doit refuser `http://`, sauf pour l'ordinateur où il tourne (`localhost`, `127.0.0.1`, `[::1]`).

## Un secret

`M` fait 32 octets, que le navigateur de la personne qui crée tire au hasard, et qui ne sont jamais envoyés. Tout en découle. Tirez-le de nouveau pour chaque secret, et pour chaque envoi repris à zéro : les nonces d'un fichier ne sont pas tirés au hasard, et le même `M` sur d'autres octets laisserait donc le serveur en apprendre sur les deux contenus, et fabriquer de faux blocs.

### Phrase de passe

S'il y en a une, elle est mise en forme de composition Unicode C (NFC), puis débarrassée des espaces de ses deux bouts : les caractères que retire `trim` en JavaScript, soit U+0009 à U+000D, U+0020, U+00A0, U+1680, U+2000 à U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 et U+FEFF. S'il n'en reste rien, ce n'est pas une phrase de passe : refusez-la à la création, et à l'ouverture avant de demander quoi que ce soit au serveur. Puis :

```text
sel     = HKDF(M, "secret-share/v1/passphrase-salt", 16)
étirée  = PBKDF2-HMAC-SHA-256(phrase, sel, 600 000 itérations, 32 octets)
ikm     = M ‖ étirée
```

Sans phrase de passe, `ikm = M`.

### Clés

```text
openToken = HKDF(ikm, "secret-share/v1/open-token", 32)
textKey   = HKDF(ikm, "secret-share/v1/text-key", 32)
fileKey   = HKDF(ikm, "secret-share/v1/file-key", 32)
```

Le serveur reçoit `SHA-256(openToken)` à la création, et `openToken` à l'ouverture seulement. Il ne peut remonter ni à `M`, ni aux clés.

### Texte

64 000 octets au plus, et peut-être aucun. Il est cadré, puis complété de zéros jusqu'à 65 536 octets, pour que tous les textes fassent la même taille une fois chiffrés : 65 564 octets.

```text
SEAL(textKey, "secret-share/v1/text", u32(longueur) ‖ texte ‖ zéros)
```

Un lecteur doit refuser toute autre taille, une longueur qui sort du cadre (plus de 65 532), et de l'UTF-8 invalide. La limite de 64 000 vaut pour qui écrit, pas pour qui lit. Le texte se rend exactement comme il a été écrit, avec ses fins de ligne et le U+FEFF du début s'il y en a un. Ce qui le suit ne se regarde pas.

### Fichier

100 000 000 octets au plus, et peut-être aucun. Le flux en clair est coupé en blocs de 65 536 octets, le dernier complété de zéros :

```text
flux    = u32(longueur de l'en-tête) ‖ en-tête ‖ contenu ‖ zéros
en-tête = {"name":"rapport.pdf","type":"application/pdf","size":12345}     JSON, 4 096 octets au plus
```

L'en-tête est un objet JSON de trois membres, chacun écrit une seule fois : deux textes, `name` et `type`, qui peuvent être vides, et `size`, le nombre d'octets du contenu, un entier de 0 à 100 000 000. Un lecteur doit refuser un en-tête de plus de 4 096 octets, ou à qui manque l'un des trois. Un nom peut contenir la moitié d'un caractère, un emoji coupé par exemple : écrivez U+FFFD à sa place, sans quoi un lecteur strict refuserait tout l'en-tête.

Chaque bloc est chiffré à part, et les résultats se suivent : 65 552 octets par bloc, un bloc au moins.

```text
bloc i = AES-256-GCM(fileKey, nonce, bloc en clair), donnée authentifiée "secret-share/v1/file"
nonce  = 3 octets nuls ‖ u64(i) ‖ 0x01 pour le dernier bloc, 0x00 pour les autres
```

`i` part de 0. Un lecteur doit vérifier que le nombre de blocs vaut `ceil((4 + longueur de l'en-tête + size) / 65 536)`, avec le `size` écrit dans l'en-tête. Le contenu, ce sont les `size` octets qui suivent l'en-tête ; le reste ne se regarde pas. La marque du dernier bloc fait échouer un fichier tronqué, mais seulement une fois ce bloc atteint : jusque-là, le fichier ne doit ni s'ouvrir, ni prendre son nom définitif.

`name` et `type` ont été écrits par un inconnu. Le site retire du nom les caractères qui cachent ou déplacent les autres (U+0000 à U+001F, U+007F à U+009F, U+061C, U+200B, U+200E, U+200F, U+202A à U+202E, U+2060, U+2066 à U+2069 et U+FEFF), puis les points et les espaces de la fin, dans n'importe quel ordre : les navigateurs les enlèvent en enregistrant, et `facture.exe.` redeviendrait `facture.exe`. Un programme qui écrit sur le disque doit en faire autant, et plus encore : ne rien laisser dans le nom qui mène à un autre dossier (`/`, `\`), changer un point au début (un shell exécute `.zshenv` de lui-même), prendre un autre nom s'il n'en reste rien ou si le système se le réserve (`CON` sous Windows), et ne jamais remplacer un fichier déjà là. Une page ne doit jamais afficher le contenu sous ce `type` à sa propre adresse : le site le propose toujours comme `application/octet-stream`.

## Suivre un secret

Le jeton d'un lien `s1` fait 32 octets tirés au hasard, sans rapport avec `M`. Le serveur en reçoit le SHA-256 à la création, et le jeton lui-même seulement pour effacer le secret. Pour savoir ce que le secret est devenu, `id` suffit.

## Une demande de secret

Quelqu'un demande, envoie un lien, et reçoit en retour le lien d'un secret ordinaire. La personne qui répond crée ce secret comme d'habitude, sans phrase de passe, puis laisse son lien dans la demande, chiffré pour qui l'a demandé.

La personne qui demande tire, pour cette demande seulement, une paire de clés P-256 et 32 octets au hasard, `S`. `d` est la clé privée (32 octets, celui de poids fort devant) et `P` la clé publique, non compressée (65 octets, le premier vaut `0x04`).

```text
K           = SHA-256("secret-share/request/v1/link-key" ‖ P)
invitation  = SEAL(HKDF(K, "secret-share/request/v1/invitation-key", 32), "secret-share/request/v1/invitation", P)
keyring     = SEAL(HKDF(S, "secret-share/request/v1/keyring-key", 32), "secret-share/request/v1/keyring", d ‖ P)
answerToken = HKDF(K, "secret-share/request/v1/answer-token", 32)
ownerToken  = HKDF(S, "secret-share/request/v1/owner-token", 32)
```

Le serveur reçoit `invitation` (93 octets), `keyring` (125 octets) et le SHA-256 des deux jetons. Le lien `d1` porte `K`, le lien `r1` porte `S`. Malgré son nom, la clé publique n'est pas publique : `K` se calcule à partir de `P`, et qui a `K` peut répondre à la place de la personne à qui on demande. N'envoyez jamais `P` en clair, et ne l'écrivez dans aucun journal.

**Pour répondre**, déchiffrez `invitation`, puis vérifiez que `SHA-256("secret-share/request/v1/link-key" ‖ P)` vaut `K` et que `P` est un point de la courbe, et arrêtez-vous sinon : quelqu'un d'autre lirait la réponse. Chiffrez ensuite les 74 caractères du fragment du secret (`v1.<id>.<M>.<contrôle>`, sans `#`) pour la clé `P` avec HPKE (RFC 9180), en un seul message :

```text
mode    PSK (0x01)
suite   DHKEM(P-256, HKDF-SHA256) 0x0010, HKDF-SHA256 0x0001, AES-256-GCM 0x0002
info    "secret-share/request/v1/answer"
psk     K
psk_id  l'identifiant de la demande, sous la forme de ses 22 caractères
aad     vide
answer  = enc ‖ message chiffré                                         155 octets
```

**Pour lire la réponse**, déchiffrez `keyring` avec `S`, calculez `K` à partir de `P`, puis ouvrez `answer` avec `d`. Ce qu'elle contient a été écrit par un inconnu : n'acceptez qu'un fragment `v1` valide, sans phrase de passe.

### Revenir par le lien `d1`

La personne qui demande peut ne pas garder son lien `r1`. Elle laisse alors au serveur un double de `S`, ou deux : l'un s'ouvre avec une passkey, l'autre avec une phrase de passe qu'elle choisit, préparée comme celle d'un secret. Il lui suffit ensuite de rouvrir le lien qu'elle a envoyé.

```text
avec une passkey
spareKey        = SEAL(HKDF(K ‖ V, "secret-share/request/v1/passkey-key", 32), "secret-share/request/v1/passkey-spare", S)

avec une phrase de passe
sel             = HKDF(K, "secret-share/request/v1/passphrase-salt", 16)
étirée          = PBKDF2-HMAC-SHA-256(phrase, sel, 600 000 itérations, 32 octets)
spareKey        = SEAL(HKDF(K ‖ étirée, "secret-share/request/v1/passphrase-key", 32), "secret-share/request/v1/passphrase-spare", S)
passphraseToken = HKDF(K ‖ étirée, "secret-share/request/v1/passphrase-token", 32)
```

Chacun fait 60 octets. `V` en fait 32, tirés au hasard à la création de la passkey : c'est le `user.id` de WebAuthn, que son gestionnaire garde avec elle et rend dans `userHandle`. Une même passkey sert à toutes les demandes d'une personne. Le serveur donne le double de la passkey à qui a l'`id`, puisque personne ne devine `V`. Celui de la phrase ne sort que contre `passphraseToken`.

## L'API

Du JSON sur HTTPS, à l'adresse même du site. Un corps en JSON demande `Content-Type: application/json` et fait 262 144 octets au plus. Dans le JSON et dans les en-têtes, les octets sont en base64url ; les fichiers chiffrés sont envoyés en octets bruts. Dès qu'il a un `id`, le secret, ou la demande, est désigné par un en-tête `Secret-Id: <id>`, jamais dans l'adresse. Toute méthode autre que GET demande un en-tête `Origin` égal à l'adresse du site, sans `/` à la fin : un navigateur le pose de lui-même, un programme doit l'ajouter. Ne suivez jamais une redirection : l'API n'en fait aucune, et elle emporterait un jeton ailleurs.

| Requête | Corps | Réponse |
| --- | --- | --- |
| `POST /api/new/text` | `{tokenHash, followHash?, ttlSeconds, ciphertext}` | 201 `{id, expiresAt}` |
| `POST /api/new/file` | `{tokenHash, followHash?, ttlSeconds, size, partCount}` | 201 `{id}` |
| `PUT /api/new/file/parts/<n>` | les octets chiffrés du morceau `n` | 204 |
| `POST /api/new/file/complete` | aucun | 201 `{id, expiresAt}` |
| `GET /api/status` | aucun | `{state: "sealed", kind, expiresAt, size}` ou `{state: "gone", reason?}` |
| `POST /api/open` | `{token: openToken, readerToken}` | `{kind: "text", ciphertext}` ou `{kind: "file", size}` |
| `GET /api/download` | aucun, avec `Authorization: Bearer <readerToken>` | le fichier chiffré, en `application/octet-stream` |
| `POST /api/received` | `{readerToken}` | `{erased}` |
| `POST /api/withdraw` | `{followToken}` | `{state: "gone", reason?}` |
| `POST /api/new/request` | `{ownerHash, answerHash, invitation, keyring}` | 201 `{id, expiresAt}` |
| `GET /api/request/status` | aucun | `{state: "waiting", expiresAt, invitation}`, `{state: "answered"}` ou `{state: "gone", reason?}` |
| `POST /api/request/answer` | `{token: answerToken, answer}` | `{state: "answered"}` ou `{state: "gone", reason?}` |
| `POST /api/request/collect` | `{token: ownerToken}` | `{state: "waiting", expiresAt, keyring, pauseSeconds?}`, `{state: "answered", expiresAt, keyring, answer}` ou `{state: "gone", reason?}` |
| `POST /api/request/cancel` | `{token: ownerToken}` | `{state: "gone", reason?}`, ou `{state: "answered"}` s'il est trop tard |
| `POST /api/request/spare-key` | `{token: ownerToken, kind: "passkey", spareKey}` ou `{token: ownerToken, kind: "passphrase", spareKey, tokenHash}` | `{state: "kept"}` ou `{state: "gone", reason?}` |
| `POST /api/request/unlock` | `{token: passphraseToken}` | `{state: "unlocked", spareKey}` ou `{state: "gone", reason?}` |
| `GET /api/service` | aucun, et sans `Secret-Id` | `{state: "ready"}`, `{state: "limited"}` ou `{state: "full"}` |

`tokenHash`, `followHash`, `ownerHash` et `answerHash` sont les SHA-256 d'`openToken`, du jeton de suivi, d'`ownerToken` et d'`answerToken` ; pour `spare-key`, `tokenHash` est celui de `passphraseToken`. `expiresAt` est en millisecondes depuis 1970. `size` est toujours le nombre d'octets chiffrés, et `null` pour un texte.

`service` ne parle d'aucun secret : il dit ce que le site accepte encore avant minuit UTC. Tout (`ready`), tout sauf les plus gros fichiers (`limited`), ou rien de nouveau (`full`) ; ce qui attend déjà s'ouvre dans les trois cas. S'il répond `unavailable`, le site est en panne.

### Créer

`ttlSeconds` vaut 3600, 86400 ou 604800. Prenez 604800 pour le secret qui répond à une demande : il doit être encore là quand la réponse est lue. Sans `followHash`, le secret ne pourra pas être retiré.

Un fichier fait 100 032 352 octets chiffrés au plus. Il s'envoie en `partCount` morceaux de 8 390 656 octets (128 blocs), numérotés à partir de 1 ; le dernier contient ce qui reste, de 1 à 128 blocs. Chaque `PUT` donne la taille de son morceau dans `Content-Length`, et ne demande aucun jeton, pas plus que `complete`. Les morceaux partent dans n'importe quel ordre, et peuvent repartir quand la connexion lâche : les mêmes octets, jamais chiffrés de nouveau à partir d'un fichier qui a pu changer. `complete` fait alors exister le secret, dont la durée part de là ; rappelé après une réponse perdue, il donne la même. Tout cela dispose de 60 minutes après `POST /api/new/file`, et de `(partCount + 1) × 5` appels, ceux qui échouent et `complete` compris. Au-delà, la réponse est `gone`.

### Ouvrir

`status` dit si le secret est encore là, et ne coûte rien. Pour l'ouvrir, tirez 32 octets au hasard, `readerToken`, et gardez-les jusqu'au bout : dès l'ouverture, eux seuls donnent accès au contenu. Tout autre `readerToken` reçoit `gone`, avec la raison `opened`.

Si une réponse se perd ou si la connexion lâche, rappelez `open` avec les deux mêmes jetons, puis `download`. Ce n'est pas un essai de plus, et cela marche pendant 15 minutes après la première ouverture, ou plus longtemps pour un gros fichier : le temps de le télécharger à 500 000 bits par seconde, arrondi à la minute au-dessus, soit 27 minutes au plus. `download` rend chaque fois le fichier entier. Comparez le nombre d'octets avec `size` : une connexion peut se couper sans erreur.

N'appelez `received` que lorsque plus rien ne peut se perdre : tout est déchiffré, et un fichier est écrit sur le disque sans erreur. Le serveur efface alors le contenu. `erased` vaut `true` si c'est fait, et `false` si le serveur doit encore le faire, ce qu'il fera de lui-même. Si personne n'appelle `received`, le contenu s'efface à la fin de ce délai.

Un `openToken` faux reçoit `bad-token` avec `attemptsLeft` : 4, 3, 2, 1, puis 0, quand le secret est effacé. Chacun ne compte qu'une fois : renvoyé avec le même `readerToken` après une réponse perdue, il reçoit le nombre d'essais qui restent. Une fois le secret ouvert, ils repartent de cinq pour la page qui l'a ouvert, et le dernier efface le contenu : la raison est alors `opened`. Sans `.p`, un jeton refusé une fois le sera toujours : ne le renvoyez pas.

### Suivre

`withdraw` efface un secret que personne n'a encore ouvert. Sa réponse dit ce que le secret est devenu, comme celle de `status` : `withdrawn`, ou par exemple `opened` s'il est trop tard.

### Demander

Une demande attend une réponse pendant 7 jours, puis la réponse attend 7 jours d'être lue. Un jeton faux n'y coûte rien, pas plus qu'un jeton de suivi faux : `bad-token` vient alors sans `attemptsLeft`. `unlock` est la seule exception.

Seule la première réponse est gardée. La même, renvoyée à l'octet près, est acceptée ; une autre reçoit `conflict`, et mieux vaut effacer avec `withdraw` le secret qu'elle annonçait, puisque personne ne le lira. `collect` s'appelle autant de fois qu'on veut, et n'efface rien. Espacez pourtant ces appels, de plus en plus : l'outil commence par cinq secondes, puis laisse passer un quart du temps déjà attendu, une minute au plus. Un jour où les requêtes que Cloudflare accorde au service risquent de manquer, `pauseSeconds` accompagne `waiting` : c'est, en secondes, la nouvelle limite à ces pauses. Relisez-la à chaque réponse ; quand elle n'y est plus, ou si votre question reste sans réponse, reprenez votre rythme. `cancel` met fin à une demande qui attend encore ; une réponse déjà là y reste.

`spare-key` dépose un double, à tout moment ; un nouveau remplace celui de la même sorte, sauf pour la phrase déjà là, qui garde son double et les essais qui lui restent. Une phrase qui revient après une autre retrouve aussi les essais qui lui restaient. Tant que la demande est là, `status` et `collect` ont deux membres de plus s'il y en a : `passkey`, qui est ce double, et `passphrase`, qui vaut `true`. `unlock` rend l'autre. Chaque jeton faux y compte, même le même renvoyé après une réponse perdue : `bad-token` vient avec `attemptsLeft`, et à 0 ce double est effacé, mais pas la demande. `passphrase` vaut alors `false`, jusqu'à ce qu'un double soit déposé pour une autre phrase, la même recevant `conflict`, même plus tard : dites à la personne que la sienne n'ouvre plus rien. Une demande permet 140 dépôts et essais, bons compris. Quand il n'en reste pas assez pour une phrase, `spare-key` reçoit `conflict` ; après le dernier, `passphrase` vaut `false`.

### Erreurs

Une erreur a le corps `{error, attemptsLeft?, reason?}`. Fiez-vous à `error` : deux codes peuvent partager un statut.

| `error` | Statut | Ce qui s'est passé |
| --- | --- | --- |
| `invalid-request` | 400 | un corps, un en-tête ou une taille n'est pas ce que dit cette page ; renvoyer la même chose ne sert à rien |
| `unauthorized` | 401 | la personne qui tient ce site s'est réservé la création |
| `bad-token` | 403 | le jeton n'est pas le bon |
| `forbidden` | 403 | `Origin` manque, ou n'est pas l'adresse du site |
| `gone` | 404 | le secret, ou l'envoi, n'est pas là ou n'y est plus |
| `not-found` | 404 | l'API n'a pas cette adresse |
| `conflict` | 409 | la demande a déjà une autre réponse, ou n'accepte pas ce double ; ou il manque un morceau du fichier |
| `too-large` | 413 | le fichier ou le corps est trop gros |
| `rate-limited` | 429 | trop de créations en une minute depuis cette connexion internet ; attendez `Retry-After`, en secondes |
| `line-limit` | 429 | trop de créations aujourd'hui depuis cette connexion internet, un jour où le site approche de ce qu'il accepte ; attendez `Retry-After`, en secondes, ou passez par une autre connexion |
| `daily-limit` | 503 | le site a atteint ce qu'il accepte en un jour ; attendez `Retry-After`, en secondes |
| `unavailable` | 503 | quelque chose a échoué sur le serveur, et rien n'est perdu : réessayez un peu plus tard |

`status`, `withdraw` et les routes d'une demande disent `gone` dans `state`, avec le statut 200 ; `open`, `download` et les routes d'un envoi le disent comme une erreur. `reason`, pour un secret, vaut `opened`, `expired`, `attempts` (cinq jetons faux), `withdrawn` ou `unreceived`. Cette dernière raison n'est dite qu'à qui a ouvert le secret : le temps de le recevoir est passé, et personne d'autre ne l'a lu. Pour une demande, elle vaut `cancelled` ou `expired`. Sans raison, le serveur n'en sait rien : le lien est faux, le fichier n'est jamais arrivé en entier, ou tout s'est terminé il y a plus de 30 jours.

Une erreur qui n'est pas du JSON ne vient pas du service, mais de ce qui se trouve devant lui, un pare-feu ou une panne. Elle ne dit rien du secret : réessayez plus tard.

## Les exemples

Les membres de `vectors.json` portent les noms de cette page, sauf `master` pour `M`, `requestKey` pour `K`, `ownerKey` pour `S`, `privateKey` pour `d`, `publicKey` pour `P`, `requestLink` pour le lien `d1`, `privateLink` pour le lien `r1` et `passkeyValue` pour `V` ; `passkeySpareKey` et `passphraseSpareKey` sont les deux doubles, et `passphraseHash` le SHA-256 de `passphraseToken`. `ciphertext` nomme le fichier, à côté, qui contient les octets chiffrés.

`text`, `emptyText`, `windowsText`, `file`, `emptyFile`, `fullRecordFile`, `follow` et `request` sont à lire. Le contenu d'un fichier est `content.line`, écrit `content.repeated` fois. `windowsText` commence par U+FEFF, que certaines bibliothèques retirent, même d'un texte dans un fichier JSON : comparez des octets. Rien n'est tiré au hasard dans un fichier chiffré : avec le même `M`, le même contenu et le même en-tête, écrit sans espace ni échappement, un programme qui crée doit trouver les mêmes octets. `names` dit ce que le site garde d'un nom.

Les autres sont à refuser. Les liens de `refusedLinks` sont abîmés ; ceux de `refusedLinksWithGoodCheck` ont un `contrôle` juste, et manquent à une autre règle. `refusedRecords` donne les blocs de `file.bin`, le premier étant 0, dans l'ordre où les mettre. `refusedTexts` et `refusedFiles` sont à chiffrer d'abord, avec un `M` quelconque : `u32(length) ‖ bytes`, complété de zéros jusqu'à 65 536 octets, et `u32(headerLength) ‖ header`, complété de zéros pour remplir `records` blocs.

[`reader.swift`](format/reader.swift) est un second lecteur, écrit d'après cette page seule, dans un autre langage et avec d'autres bibliothèques que le site. Il relit tous ces exemples et refuse ceux qui doivent l'être. Son en-tête dit ce que cela prouve, et ce que cela ne prouve pas.
