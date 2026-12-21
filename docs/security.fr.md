# Sécurité : ce qui est protégé, ce qui ne l'est pas

[English](security.md) · Français

## Le principe

Le navigateur de l'expéditeur tire une clé de 32 octets au hasard, chiffre le contenu (AES-256-GCM, fichiers par blocs de 64 Kio) et n'envoie au serveur que le chiffré. Le serveur le range à une adresse qu'il tire au hasard, et la donne en retour. Le lien porte cette adresse et la clé dans son fragment, après le `#` : les navigateurs ne transmettent jamais cette partie, et la page la retire de la barre d'adresse dès son chargement. Pour ouvrir le secret, elle envoie l'adresse et un jeton dérivé de la clé, jamais la clé. De ce jeton, le serveur ne garde que l'empreinte, reçue à la création : de quoi le reconnaître à l'ouverture, jamais de quoi déchiffrer. Un secret ne s'ouvre que pour une seule page. Quand elle a tout reçu et tout déchiffré, elle le dit, et le serveur efface le contenu ; sans ouverture, il l'efface à l'expiration.

Si la connexion lâche entre les deux, rien n'est perdu : la page qui a ouvert le secret peut le redemander pendant 15 minutes (`limits.receiveWindowSeconds`), même si l'expiration tombe entre-temps, puis le serveur l'efface. Elle se fait reconnaître par un jeton tiré au hasard à son chargement, qui reste dans sa mémoire et dont le serveur ne garde que l'empreinte. Pour toute autre page, même avec le lien, le secret est déjà ouvert. La page ne dit « Le serveur l'a effacé » que si le serveur l'a confirmé. Si le stockage ne répond pas au moment d'effacer, l'accès est déjà fermé : le serveur recommence une minute plus tard, puis toutes les heures. En dernier recours, le stockage supprime de lui-même tout ce qui a plus de 8 jours.

Une phrase de passe facultative s'ajoute à la clé du lien (PBKDF2-SHA-256, 600 000 itérations). Le serveur détruit le secret après 5 essais faux, si bien qu'un lien intercepté ne suffit pas.

La page ne garde rien d'un secret sur l'appareil. Elle ne retient qu'une chose : la langue, quand on la choisit avec le bouton du haut de page. Elle demande aussi au navigateur de ne rien traduire, corriger ni suggérer dans ce qu'on y écrit, parce que ces aides envoient parfois le texte à leur éditeur. Une extension autorisée à lire les pages, elle, voit le texte.

Le service ne dépend d'aucun serveur que vous administrez : le Worker, les Durable Objects et le stockage sont chez Cloudflare, dans un compte réservé au service. Si l'un de vos serveurs est compromis, ou si quelqu'un d'autre y a accès, le service n'en est pas affecté.

## Selon ce qui est compromis

| Compromis | Ce que l'attaquant obtient | Ce qui reste protégé |
| --- | --- | --- |
| Un autre de vos serveurs (un VPS, par exemple) | Rien qui concerne ce service | Tout |
| Le stockage Cloudflare (R2, Durable Objects) | Du chiffré (tous les textes à la même taille, les fichiers à 64 Kio près), des dates, des empreintes de jetons | Tous les contenus, passés et futurs |
| Le compte Cloudflare ou le jeton de déploiement | La possibilité de servir un code modifié qui volerait les secrets créés ou ouverts ensuite | Les secrets déjà lus ou expirés. Le contrôle quotidien voit une version modifiée servie à tout le monde, pas une version réservée à certains visiteurs |
| Le compte GitHub | La possibilité de pousser du code | La production : rien n'est déployé sans votre poste, votre clé GPG et votre « oui » après relecture. Le script de mise en ligne vient toutefois du même dépôt : relisez ce que vous récupérez avant de lancer la moindre commande |
| Le canal où passe le lien (messagerie, courriel) | Le lien, donc le contenu s'il l'ouvre en premier | Rien, sauf avec une phrase de passe transmise par un autre canal ; le destinataire verra « déjà ouvert » et saura que le lien a fuité |
| L'appareil de l'expéditeur ou du destinataire | Ce que cet appareil voit | Rien : aucun chiffrement ne protège d'un appareil infecté |

## Les limites

Le code qui chiffre est servi par le site à chaque visite. Quelqu'un qui contrôlerait le compte Cloudflare pourrait servir une version piégée ; c'est la limite de toute application de chiffrement dans un navigateur. La construction reproductible, les empreintes publiées par la CI et le contrôle quotidien rendent visible une version piégée servie à tout le monde. Ils ne voient pas une version réservée à certains visiteurs, choisis par exemple d'après leur adresse IP, et ils n'empêchent rien. Le compte dédié avec passkey et le jeton rangé dans le trousseau sont donc les deux protections qui comptent le plus.

Le contrôle quotidien vérifie d'abord la signature de la dernière étiquette `deploy-…` avec la clé publique de `.github/deploy-key.asc`, puis la reconstruit et la compare au site. Une étiquette poussée par quelqu'un d'autre, sans la clé, le fait échouer, et leur disparition aussi. Le script de mise en ligne vérifie la même signature, montre ce qui a changé depuis, puis attend votre « oui » avant de lancer les tests et la construction : ce sont aussi du code, qui tournerait sur votre poste.

La page n'est jamais gardée en cache, et elle désigne son script par l'empreinte de son contenu. Une correction s'applique donc dès la visite suivante, y compris dans un onglet que le téléphone restaure. Seule une page déjà ouverte garde l'ancien script, jusqu'à ce qu'on la recharge.

Cloudflare voit les métadonnées : adresses IP, heures, tailles arrondies et, quand la création est réservée, l'identité Access de la personne qui crée. Les journaux par requête du Worker sont désactivés, mais ceux de Cloudflare existent.

Toute personne qui a le lien peut savoir, sans l'ouvrir, si le secret attend encore, s'il s'agit d'un texte ou d'un fichier, sa taille chiffrée (la même pour tous les textes, arrondie à 64 Kio pour un fichier) et son échéance. C'est ce qui permet à la page de dire tout de suite qu'un lien a déjà servi. L'adresse du secret suffit pour cela, sans la clé. Elle suffit aussi pour épuiser les essais et le faire effacer, jamais pour le lire. Elle ne se devine pas : 16 octets, tirés au hasard par le serveur. Et la page l'envoie dans un en-tête, pas dans l'URL de ses requêtes, qui finit dans des journaux.

D'un secret détruit, le serveur garde pendant 30 jours (`limits.tombstoneSeconds`) une pierre tombale : l'adresse, la raison (ouvert, expiré sans avoir été lu, trop d'essais) et le jour où elle s'effacera à son tour, sans taille ni contenu. Elle évite une fausse alerte : un lien expiré ne dit pas « quelqu'un l'a lu avant vous ». Si la page qui a ouvert le secret n'a jamais confirmé avoir tout reçu, la pierre tombale garde aussi l'empreinte de son jeton, pour dire à cette page, et à elle seule, que personne d'autre ne l'a lu.

Au bout de ces 30 jours, la pierre tombale disparaît, et le lien répond comme s'il n'avait jamais existé : qui l'ouvre à ce moment-là n'apprend plus s'il a été lu. Il ne resservira pas pour autant. Chaque secret reçoit une adresse neuve, que personne ne choisit, pas même la personne qui le crée : garder un vieux lien ne permet pas d'y déposer autre chose. Visiter un lien inconnu n'écrit rien non plus, sans quoi un script remplirait le stockage avec de faux liens.

Cloudflare conserve de son côté l'historique des Durable Objects pendant 30 jours : qui contrôle le compte pourrait y retrouver l'état passé d'un secret, c'est-à-dire une empreinte, une taille et des dates. Le contenu n'y est jamais : il est dans R2, où une suppression est définitive.

Le lien reste dans la messagerie où il a été collé. Le navigateur qui le visite peut aussi le garder dans son historique, clé comprise, et le synchroniser avec d'autres appareils : la page le retire de la barre d'adresse, elle ne peut pas l'effacer de là. Une fenêtre de navigation privée ne garde rien. Le lien ne sert plus après l'ouverture, mais il ouvre le secret tant que personne ne l'a lu.

Une fois ouvert, le secret ne reste affiché que pendant qu'on regarde la page. Changer d'onglet ou d'application, ou verrouiller l'écran, le masque : le texte quitte la page, du bruit prend sa place, et « Afficher le secret » le fait revenir. Sur un ordinateur, une fenêtre passée derrière une autre ne le masque pas, pour qu'on puisse le recopier de l'une à l'autre. Un téléphone le masque aussi dans l'aperçu de ses onglets, et dès qu'on touche la barre d'adresse.

Un cas échappe à la page : un iPhone prend l'image de son sélecteur d'applications avant de la prévenir qu'on s'en va (mesuré sur iOS 27). Sur un téléphone ou une tablette, « Copier le secret » masque donc le texte aussitôt, puisqu'on part en général le coller ailleurs. Mais si vous le lisez sans le copier, puis quittez le navigateur, cette image montre le secret jusqu'à votre retour ; et si vous verrouillez l'écran, elle reparaît une fraction de seconde au déverrouillage, avant que la page masquée ne prenne sa place. Sur un appareil partagé, masquez-le avant de partir, ou fermez l'onglet.

La page se vide quand on passe à une autre adresse, et « Retour » ne remontre rien. Safari fait exception : il photographie une page au moment où on part, et le geste de retour laisse voir cette image. Sur un iPhone, elle ne montre que du bruit, puisque toucher la barre d'adresse a déjà masqué le secret. Sur un iPad ou un Mac, où la page ne se masque pas pour si peu, elle peut encore le montrer : seule la fermeture de l'onglet l'efface. Les liens du site évitent le problème, parce qu'ils ouvrent un nouvel onglet ou prennent la place de la page.

Une phrase de passe faible se devine hors ligne par quelqu'un qui aurait à la fois le lien et le chiffré stocké. Les 5 essais ne limitent que les essais en ligne.

Le chiffrement n'utilise aucune cryptographie à clé publique : AES-256 et SHA-256 restent sûrs face aux ordinateurs quantiques connus. La connexion HTTPS vers Cloudflare utilise l'échange de clés hybride post-quantique quand le navigateur le propose.

## Création ouverte à tous

Avec `projectConfig.creation` à `"public"`, n'importe qui peut déposer un secret depuis la page d'accueil, sans compte. Le Worker limite chaque adresse IP à 10 créations par minute (`limits.creationsPerMinute`) ; en IPv6, la limite porte sur le bloc /64 que le fournisseur attribue à l'abonné, qui peut y changer d'adresse à volonté. L'adresse sert seulement de clé à ce compteur, tenu par Cloudflare ; le service ne l'enregistre nulle part. Le compteur est tenu séparément dans chaque centre de Cloudflare et reste approximatif : il freine un script lancé depuis une machine, il n'arrête pas un abus réparti sur beaucoup d'adresses.

Un plafond vaut pour tout le service, quelle que soit l'adresse : 3 000 secrets par jour UTC, dont 20 Go de fichiers (`limits.daily`), comptés par un Durable Object qui ne reçoit que des tailles. Au-delà, la création est refusée jusqu'à minuit UTC, et la page le dit ; une fois les 20 Go atteints, les textes passent encore. Avec 7 jours de conservation au plus, le stockage ne garde jamais les fichiers de plus de neuf journées, soit 180 Go. L'envoi d'un morceau de fichier et l'assemblage final ne se recommencent que quelques fois (`limits.sendsPerPart`), parce que chacun est une opération facturée. Au pire, le stockage coûte donc quelques dollars par mois. Le revers : un script peut épuiser ce plafond et bloquer la création jusqu'au lendemain. Depuis une seule adresse, il lui faut vingt minutes pour les fichiers, s'il en annonce de gros, et cinq heures pour tout le reste. Le plafond ne touche jamais l'ouverture des secrets déjà créés.

L'offre gratuite de Cloudflare suffit pour commencer. Au plafond de 3 000 secrets, les Durable Objects restent dans ses 100 000 écritures par jour et ses 5 Go de stockage, pierres tombales comprises ; un test le vérifie, en comptant un seul envoi par morceau de fichier. Deux choses échappent aux réglages. R2 facture ce qui dépasse 10 Go stockés, même avec l'offre gratuite. Et le compte entier a droit à 100 000 requêtes par jour, alors qu'un texte en demande une quinzaine, de sa création à son ouverture. Une fois ces requêtes épuisées, par le succès ou par un script, le site répond par une erreur jusqu'à minuit UTC, ouvertures comprises, et un secret qui expire entre-temps est perdu. L'offre payante lève cette limite et facture les requêtes au-delà de celles qu'elle comprend.

Les risques sont ceux de tout service de dépôt anonyme. Le domaine peut servir à diffuser des fichiers malveillants, puisque personne, pas même vous, ne peut lire ce qui est déposé. C'est ce qui a fait fermer Firefox Send en 2020. Les fichiers sont donc limités à 100 Mo (`limits.fileMaxBytes`), assez pour un document ou une archive, trop peu pour en faire un hébergeur de vidéos. Le destinataire est prévenu quand un fichier est d'un type dangereux (programme, script, document à macros, page web, image SVG), et son nom est débarrassé des caractères qui déguisent une extension. Une adresse de signalement est obligatoire (`contact.abuse`) : le script de mise en ligne refuse la création ouverte sans elle, et chaque page l'affiche. Un lien signalé qui n'a pas encore servi se neutralise en l'ouvrant soi-même : il est alors détruit, et s'il demande une phrase de passe, cinq essais faux suffisent. Réglez aussi une alerte de facturation sur le compte Cloudflare. Pour revenir en arrière, passez `creation` à `"private"` et suivez l'étape Access du README.

## À vérifier régulièrement

Chaque mois, relisez puis fusionnez les mises à jour proposées par Dependabot, après une CI verte, et redéployez. Regardez le journal d'audit du compte Cloudflare et celui d'Access : toute connexion ou modification que vous ne reconnaissez pas est un incident. Vérifiez que le contrôle d'intégrité tourne encore (GitHub le suspend après 60 jours sans activité sur un dépôt public).

Chaque année, prolongez la clé GPG avant son expiration, puis exportez de nouveau sa clé publique dans `.github/deploy-key.asc` : son empreinte ne change pas, mais sa date d'expiration, si. Le script de mise en ligne donne la commande et refuse tant que le fichier n'est pas à jour. Renouvelez le jeton Cloudflare avant sa date de fin. Avancez `compatibility_date` dans `wrangler.jsonc` après lecture des changements de Cloudflare. Comparez le nombre d'itérations PBKDF2 aux recommandations de l'OWASP du moment. Ce nombre est fixé par la version 1 du format de lien : l'augmenter demande une version 2, la lecture de la version 1 restant possible pendant les 7 jours où d'anciens liens peuvent encore servir.

Si le contrôle d'intégrité échoue, n'utilisez plus le service jusqu'à comprendre pourquoi : soit une option de la zone réécrit les pages, soit quelqu'un a déployé à votre place. Si un destinataire voit « déjà ouvert » sans l'avoir ouvert, considérez le contenu comme connu d'un tiers et changez-le à la source.
