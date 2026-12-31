# readonce

*[English version](https://github.com/ronael/secret-share/blob/main/src/cli/README.md)*

`readonce` envoie ou demande un mot de passe, un texte ou un fichier depuis un terminal, par un lien qui ne sert qu'une fois. Votre ordinateur chiffre tout avant l'envoi. La clé reste dans le lien, et le serveur ne la reçoit jamais. C'est l'outil en ligne de commande de [readoncesecret.com](https://readoncesecret.com) : un lien créé ici s'ouvre dans n'importe quel navigateur, et inversement.

## Installer

```sh
npm install -g readonce
```

Il lui faut Node 22.18 ou plus récent. C'est un seul fichier JavaScript, sans dépendance. Pour vérifier d'abord que le paquet vient bien du dépôt public, suivez [docs/security.fr.md](https://github.com/ronael/secret-share/blob/main/docs/security.fr.md#depuis-un-terminal).

## Envoyer

```sh
readonce send                              # demande le texte, sans l'afficher
readonce send contrat.pdf -e 1h -p         # envoie un fichier, pour une heure, avec une phrase de passe
readonce send photos/*.jpg                 # en envoie plusieurs, réunis dans une archive .zip
vault read -field=key db | readonce send   # envoie ce qu'une commande affiche
```

L'outil envoie chaque fichier tel quel : une photo garde donc le lieu, la date et l'appareil qui y sont notés, alors que le site les retire avant l'envoi.

La sortie standard reçoit le lien et rien d'autre : sur un Mac, `readonce send contrat.pdf | pbcopy` le copie. La sortie d'erreur reçoit un second lien, celui de suivi. Gardez-le, car `readonce status` s'en sert pour dire si le secret a été ouvert, et `readonce erase` pour l'effacer avant.

Ne tapez jamais un secret en argument. Il resterait dans l'historique du terminal, et tout programme de l'ordinateur pourrait le lire pendant que la commande tourne. L'outil le refuse, comme il refuse `--passphrase=…`.

## Ouvrir

```sh
readonce open 'https://readoncesecret.com/#v1…'            # affiche le texte, ou enregistre le fichier ici
readonce open 'https://readoncesecret.com/#v1…' -o .env    # l'écrit dans ce fichier
```

Avant d'ouvrir quoi que ce soit, l'outil vérifie que le secret attend toujours et qu'il y a la place de l'écrire. Il ne remplace aucun fichier sans votre accord, ou sans `--force`. Un fichier reçu garde le nom que lui a donné son expéditeur, sans rien de ce qui pourrait le faire sortir du dossier. Le serveur n'efface sa copie d'un fichier qu'une fois qu'il est sur votre disque. Si la connexion lâche en route, l'outil attend et reprend.

Seul votre compte peut lire le fichier que l'outil écrit, même s'il en remplace un que d'autres comptes lisaient. L'outil refuse aussi d'écrire dans un fichier ou un tube qui appartient à un autre compte. Si ce compte doit bien le lire, comme depuis un conteneur lancé en root, donnez un autre nom, puis recopiez : `readonce open '…' -o nouveau && cat nouveau > fichier && rm nouveau`. N'envoyez pas la sortie de l'outil droit dans ce fichier : le terminal le vide avant même de savoir si le lien s'ouvre encore. Sous Linux ou dans WSL, une clé USB ou un disque de Windows ne gardent pas toujours les droits : l'outil vous prévient alors, une fois le secret enregistré. Sur un Mac, un disque externe laisse d'habitude tous les comptes le lire, et l'outil ne le voit pas : enregistrez plutôt dans votre dossier personnel. Sous Windows, l'outil ne sait ni à qui est un fichier, ni en changer les droits : un nouveau fichier a ceux de son dossier, et un fichier remplacé garde les siens. Choisissez-y un dossier que vous seul pouvez lire, comme votre dossier personnel.

## Demander un secret

```sh
readonce request                      # donne un lien à envoyer, et un lien privé à garder
readonce open '<lien privé>'          # ouvre la réponse, une fois qu'elle est là
readonce request --wait -o cle.txt    # attend la réponse, et l'écrit dans ce fichier
readonce answer '<lien reçu>'         # répond à une demande, comme « send »
```

Si quelqu'un a le mot de passe qu'il vous faut, envoyez-lui le lien que donne `readonce request`. Cette personne l'ouvre dans son navigateur, ou avec `readonce answer`, et y met un texte ou des fichiers, chiffrés pour vous. Le lien ne sert qu'une fois, et expire au bout de 7 jours. Le lien privé, sur la sortie d'erreur, ouvre la réponse. Avec lui, `readonce status` dit si elle est là, et `readonce erase` annule la demande tant que personne n'a répondu.

Le service ne sait pas qui a répondu : toute personne qui avait le lien a pu le faire. Si c'est un numéro de compte, par exemple, appelez la personne pour vérifier.

Avec `--wait`, la commande reste ouverte jusqu'à la réponse, puis l'ouvre comme `readonce open`. La sortie standard est alors pour la réponse, et le lien à envoyer s'affiche tout de suite sur la sortie d'erreur. Ctrl+C arrête l'attente sans annuler la demande. L'outil donne alors le lien privé, et `readonce open --wait` reprend l'attente. Si vous fermez la fenêtre, ce lien est perdu, et la réponse avec lui. La réponse s'ouvre une minute au plus après son arrivée. Les jours où le service est très demandé, cela peut prendre jusqu'à une heure, et l'outil vous le dit. Pour ajouter la réponse à un fichier `.env` sans l'afficher :

```sh
cle=$(readonce request --wait -o -) &&
  [ "$cle" = "$(printf %s "$cle" | tr -cd 'A-Za-z0-9._~+/=:@-')" ] &&
  printf 'API_KEY=%s\n' "$cle" >> .env
```

`-o -` demande le contenu, même si la personne répond par un fichier. La deuxième ligne n'accepte qu'une clé, faite de lettres, de chiffres et de quelques signes. Toute personne qui a le lien peut répondre, et un retour à la ligne ou un `$(…)` mettrait dans `.env` une autre variable, ou une commande. Si la réponse contient autre chose, rien n'est écrit, et `$cle` la garde.

## Donner une clé à un agent

Un agent d'IA qui travaille dans votre terminal a parfois besoin d'une clé d'API ou d'un mot de passe. Si vous collez la clé dans la conversation, elle y reste, et part avec elle chez l'entreprise qui fait tourner l'agent. Demandez-lui plutôt de lancer `readonce request --wait -o cle.txt`, et de vous transmettre le lien qui s'affiche. Vous l'ouvrez dans votre navigateur et y collez la clé : elle arrive chiffrée et s'écrit dans `cle.txt`, que seul votre compte peut lire (sous Windows, cela dépend du dossier), sans s'afficher dans le terminal. Dans un dépôt git, choisissez un fichier que git ignore.

La clé n'est alors pas dans la conversation, mais l'agent peut quand même la lire dans ce fichier, car il a les mêmes droits que vous sur cet ordinateur. Sans `-o`, la clé sort sur la sortie standard, donc dans la conversation. Donnez-lui une clé limitée à ce qu'il doit faire, et retirez-la quand il a fini.

Certains agents ne peuvent pas laisser une commande ouverte. Ils peuvent lancer `readonce request`, vous donner le premier lien, puis essayer de temps en temps `readonce open -o cle.txt '<lien privé>'`, qui finit par le code 11 tant que vous n'avez pas répondu. Le lien privé est alors dans la conversation, mais il ne sert plus une fois la réponse ouverte.

## Sous Windows

PowerShell et l'invite de commandes laissent `photos/*.jpg` tel quel, et l'outil ne trouve aucun fichier de ce nom. Dans PowerShell, faites d'abord la liste, puis donnez-la avec un `@` :

```powershell
$photos = @((Get-ChildItem photos/*.jpg).FullName)
readonce send @photos
```

PowerShell réécrit aussi ce qui passe par `|` ou `>`, et celui que Windows installe change même les accents en points d'interrogation. Pour envoyer, tapez donc le texte quand l'outil le demande, ou donnez-lui un fichier. Pour recevoir, enregistrez avec `-o`.

Si PowerShell répond que l'exécution de scripts est désactivée, écrivez `readonce.cmd` au lieu de `readonce`. Renommez d'abord un fichier dont le nom contient `&` : Windows y lirait la fin comme une autre commande. Dans un Git Bash plus ancien que la version 2.54 de Git, l'outil peut ne pas voir le clavier : il ne demande rien, et ce que vous tapez s'affiche. Mettez Git à jour, ou passez par PowerShell.

## Dans un script

`READONCE_PASSPHRASE` donne la phrase de passe au lieu de la taper. Ne l'écrivez pas vous-même devant la commande, dans un terminal : elle resterait dans son historique, alors que `-p` la demande sans l'afficher. `READONCE_SITE` donne l'adresse d'une autre instance, si vous hébergez la vôtre ; `--site` fait de même pour une seule commande. La phrase de passe de la variable ne part que vers cette instance : un lien à phrase de passe qui mène ailleurs est refusé. Le code de sortie dit ce qui s'est passé :

| Code | Sens |
| ---: | --- |
| 0 | c'est fait |
| 1 | l'outil lui-même est tombé en panne |
| 2 | la commande est mal écrite, ou il lui manque quelque chose |
| 3 | le lien a déjà servi : quelqu'un a ouvert le secret, ou répondu à la demande |
| 4 | le secret ou la demande a expiré |
| 5 | le secret a été effacé sans être lu, par son expéditeur ou après cinq essais ratés, ou la demande a été annulée |
| 6 | le lien ou son contenu est abîmé, ou le lien ne mène à rien |
| 7 | la phrase de passe est fausse, ou absente |
| 8 | le serveur ne répond pas, ou il est en panne |
| 9 | le service a refusé : trop gros, ou trop de secrets à la fois |
| 10 | un fichier n'a pas pu être lu ou écrit |
| 11 | personne n'a encore répondu à la demande |
| 130 | interrompu par Ctrl+C |

`readonce status` finit toujours par 0 quand le serveur a répondu, et affiche un mot : `waiting` (il attend), `opened` (ouvert), `expired` (expiré), `attempts` (effacé après trop d'essais), `withdrawn` (effacé par la personne qui l'a envoyé) ou `unknown` (inconnu). Pour une demande, c'est `waiting`, `answered` (on y a répondu), `cancelled` (annulée), `expired` ou `unknown`.

Un secret est un texte ou un fichier, selon ce qu'a choisi qui l'envoie. Sans `-o`, la sortie standard reçoit le texte, ou bien le nom du fichier enregistré dans le dossier courant. Dans un script, donnez `-o -` pour avoir le contenu dans les deux cas, ou `-o chemin` pour l'écrire à cet endroit.

## Confiance

L'outil ne collecte et ne garde rien. Il ne parle qu'à une instance du service, en HTTPS, la vôtre ou celle où mène un lien. Si ce n'est pas celle qu'il attend, il vous le dit d'abord. Son code est dans le [même dépôt](https://github.com/ronael/secret-share/tree/main/src/cli) que le site, et il chiffre avec exactement le même. `readonce --version` donne le commit d'où il vient : `pnpm build` sur ce commit redonne le même fichier, octet pour octet. Ce dont le service protège, et ce dont il ne protège pas, est écrit dans [docs/security.fr.md](https://github.com/ronael/secret-share/blob/main/docs/security.fr.md).

L'outil vérifie toujours le certificat de l'instance, même si la variable `NODE_TLS_REJECT_UNAUTHORIZED` dit à Node de tout accepter. Si vous hébergez la vôtre avec un certificat signé par votre propre autorité, donnez à Node celui de cette autorité : `NODE_EXTRA_CA_CERTS=/chemin/autorite.pem`.

Si votre réseau impose un proxy, dites à Node de le suivre : `NODE_USE_ENV_PROXY=1`, avec l'adresse du proxy dans `HTTPS_PROXY`. Il faut Node 22.21, ou 24.5 et plus récent.

Licence MIT.
