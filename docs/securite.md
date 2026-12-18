# Sécurité : ce qui est protégé, ce qui ne l'est pas

## Le principe

Le navigateur de l'expéditeur tire une clé de 32 octets au hasard, chiffre le contenu (AES-256-GCM, fichiers par blocs de 64 Kio) et n'envoie au serveur que le chiffré. La clé est placée dans le fragment du lien, après le `#` : les navigateurs ne transmettent jamais cette partie, et la page la retire de la barre d'adresse dès son chargement. Le serveur reçoit seulement une empreinte d'un jeton dérivé de la clé, qui lui permet de vérifier la demande d'ouverture sans pouvoir déchiffrer. À la première ouverture réussie, il efface le contenu ; sans ouverture, il l'efface à l'expiration.

Une phrase de passe facultative s'ajoute à la clé du lien (PBKDF2-SHA-256, 600 000 itérations). Le serveur détruit le secret après 5 essais faux, si bien qu'un lien intercepté ne suffit pas.

Le service ne dépend d'aucun serveur que vous administrez : le Worker, les Durable Objects et le stockage sont chez Cloudflare, dans un compte réservé au service. Si l'un de vos serveurs est compromis, ou si quelqu'un d'autre y a accès, le service n'en est pas affecté.

## Selon ce qui est compromis

| Compromis | Ce que l'attaquant obtient | Ce qui reste protégé |
| --- | --- | --- |
| Un autre de vos serveurs (un VPS, par exemple) | Rien qui concerne ce service | Tout |
| Le stockage Cloudflare (R2, Durable Objects) | Du chiffré, des tailles arrondies, des dates, des empreintes de jetons | Tous les contenus, passés et futurs |
| Le compte Cloudflare ou le jeton de déploiement | La possibilité de servir un code modifié qui volerait les secrets créés ou ouverts ensuite | Les secrets déjà lus ou expirés ; le contrôle quotidien signale le code modifié en moins de 24 heures |
| Le compte GitHub | La possibilité de pousser du code | La production : rien n'est déployé sans votre poste, votre clé GPG et votre « oui » après relecture |
| Le canal où passe le lien (messagerie, courriel) | Le lien, donc le contenu s'il l'ouvre en premier | Rien, sauf avec une phrase de passe transmise par un autre canal ; le destinataire verra « déjà ouvert » et saura que le lien a fuité |
| L'appareil de l'expéditeur ou du destinataire | Ce que cet appareil voit | Rien : aucun chiffrement ne protège d'un appareil infecté |

## Les limites

Le code qui chiffre est servi par le site à chaque visite. Quelqu'un qui contrôlerait le compte Cloudflare pourrait servir une version piégée ; c'est la limite de toute application de chiffrement dans un navigateur. La construction reproductible, les empreintes publiées par la CI et le contrôle quotidien la rendent visible, ils ne l'empêchent pas. Le compte dédié avec passkey et le jeton rangé dans le trousseau sont donc les deux protections qui comptent le plus.

Cloudflare voit les métadonnées : adresses IP, heures, tailles arrondies et, quand la création est réservée, l'identité Access de la personne qui crée. Les journaux par requête du Worker sont désactivés, mais ceux de Cloudflare existent.

Toute personne qui a le lien peut savoir, sans l'ouvrir, si le secret attend encore, s'il s'agit d'un texte ou d'un fichier, sa taille chiffrée (arrondie à 64 Kio pour un fichier) et son échéance. C'est ce qui permet à la page de dire tout de suite qu'un lien a déjà servi. Ces informations n'apprennent rien de plus à qui n'a pas le lien : l'identifiant du secret est tiré de la clé.

D'un secret détruit, le serveur garde une pierre tombale : l'identifiant et la raison (ouvert, expiré sans avoir été lu, trop d'essais), sans date, sans taille, sans contenu. Elle empêche de recréer un secret sous le même identifiant, et elle évite une fausse alerte : un lien expiré ne dit pas « quelqu'un l'a lu avant vous ».

Le lien reste dans la messagerie où il a été collé, et dans l'historique de celle-ci. Il ne sert plus après l'ouverture, mais il ouvre le secret tant que personne ne l'a lu.

Une phrase de passe faible se devine hors ligne par quelqu'un qui aurait à la fois le lien et le chiffré stocké. Les 5 essais ne limitent que les essais en ligne.

Le chiffrement n'utilise aucune cryptographie à clé publique : AES-256 et SHA-256 restent sûrs face aux ordinateurs quantiques connus. La connexion HTTPS vers Cloudflare utilise l'échange de clés hybride post-quantique quand le navigateur le propose.

## Création ouverte à tous

Avec `projectConfig.creation` à `"public"`, n'importe qui peut déposer un secret depuis la page d'accueil, sans compte. Le Worker limite chaque adresse IP à 10 créations par minute (`limits.creationsPerMinute`) ; en IPv6, la limite porte sur le bloc /64 que le fournisseur attribue à l'abonné, qui peut y changer d'adresse à volonté. L'adresse sert seulement de clé à ce compteur, tenu par Cloudflare ; le service ne l'enregistre nulle part. Le compteur est tenu séparément dans chaque centre de Cloudflare et reste approximatif : il freine un script lancé depuis une machine, il n'arrête pas un abus réparti sur beaucoup d'adresses.

Les risques sont alors ceux de tout service de dépôt anonyme. Le stockage se paie au volume : 500 Mo par fichier, gardés jusqu'à 7 jours. Le domaine peut servir à diffuser des fichiers malveillants, puisque personne, pas même vous, ne peut lire ce qui est déposé. C'est ce qui a fait fermer Firefox Send en 2020. Avant d'ouvrir la création, réglez une alerte de facturation sur le compte Cloudflare, publiez une adresse où signaler un lien abusif, et envisagez une taille de fichier plus basse dans `limits.fileMaxBytes`. Pour revenir en arrière, passez `creation` à `"private"` et suivez l'étape Access du README.

## À vérifier régulièrement

Chaque mois, relisez puis fusionnez les mises à jour proposées par Dependabot, après une CI verte, et redéployez. Regardez le journal d'audit du compte Cloudflare et celui d'Access : toute connexion ou modification que vous ne reconnaissez pas est un incident. Vérifiez que le contrôle d'intégrité tourne encore (GitHub le suspend après 60 jours sans activité sur un dépôt public).

Chaque année, prolongez la clé GPG avant son expiration (son empreinte ne change pas, le script de mise en ligne la reconnaît toujours) et renouvelez le jeton Cloudflare avant sa date de fin. Avancez `compatibility_date` dans `wrangler.jsonc` après lecture des changements de Cloudflare. Comparez le nombre d'itérations PBKDF2 aux recommandations de l'OWASP du moment. Ce nombre est fixé par la version 1 du format de lien : l'augmenter demande une version 2, la lecture de la version 1 restant possible pendant les 7 jours où d'anciens liens peuvent encore servir.

Si le contrôle d'intégrité échoue, n'utilisez plus le service jusqu'à comprendre pourquoi : soit une option de la zone réécrit les pages, soit quelqu'un a déployé à votre place. Si un destinataire voit « déjà ouvert » sans l'avoir ouvert, considérez le contenu comme connu d'un tiers et changez-le à la source.
