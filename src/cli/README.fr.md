# readonce

*[English version](https://github.com/ronael/secret-share/blob/main/src/cli/README.md)*

Envoyer un mot de passe, un texte ou un fichier depuis un terminal, par un lien qui ne s'ouvre qu'une fois. Votre ordinateur chiffre tout avant l'envoi. La clé reste dans le lien, et le serveur ne la reçoit jamais. C'est l'outil en ligne de commande de [readoncesecret.com](https://readoncesecret.com) : un lien créé ici s'ouvre dans n'importe quel navigateur, et inversement.

Il lui faut Node 22.18 ou plus récent, et rien d'autre : un seul fichier JavaScript, sans dépendance.

## Envoyer

```sh
readonce send                              # demande le texte, sans l'afficher
readonce send contrat.pdf -e 1h -p         # envoie un fichier, pour une heure, avec une phrase de passe
readonce send photos/*.jpg                 # en envoie plusieurs, réunis dans une archive .zip
vault read -field=key db | readonce send   # envoie ce qu'une commande affiche
```

La sortie standard reçoit le lien et rien d'autre : `readonce send contrat.pdf | pbcopy` le copie. La sortie d'erreur reçoit un second lien, celui de suivi. Gardez-le : avec lui, `readonce status` dit si le secret a été ouvert, et `readonce erase` l'efface avant qu'il le soit.

Un secret n'est jamais un argument. Il resterait dans l'historique du terminal, et tout programme de l'ordinateur pourrait le lire pendant que la commande tourne. L'outil le refuse, comme il refuse `--passphrase=…`.

## Ouvrir

```sh
readonce open 'https://readoncesecret.com/#v1…'            # affiche le texte, ou enregistre le fichier ici
readonce open 'https://readoncesecret.com/#v1…' -o .env    # l'écrit dans ce fichier
```

Avant d'ouvrir quoi que ce soit, l'outil vérifie que le secret attend toujours et qu'il y a la place de l'écrire. Il ne remplace aucun fichier sans votre accord, ou sans `--force`. Un fichier reçu garde le nom que lui a donné son expéditeur, sans rien de ce qui pourrait le faire sortir du dossier. Le serveur n'efface sa copie qu'une fois le fichier sur votre disque. Si la connexion lâche en route, l'outil attend et reprend.

## Dans un script

`READONCE_PASSPHRASE` donne la phrase de passe au lieu de la taper. `READONCE_SITE` donne l'adresse d'une autre instance, si vous hébergez la vôtre ; `--site` fait de même pour une seule commande. Le code de sortie dit ce qui s'est passé :

| Code | Sens |
| ---: | --- |
| 0 | c'est fait |
| 1 | l'outil lui-même est tombé en panne |
| 2 | la commande est mal écrite, ou il lui manque quelque chose |
| 3 | le lien a déjà servi : quelqu'un a ouvert le secret, ou répondu à la demande |
| 4 | le secret ou la demande a expiré |
| 5 | le secret a été effacé sans être lu, par son expéditeur ou après cinq phrases de passe fausses, ou la demande a été annulée |
| 6 | le lien ou son contenu est abîmé, ou le lien ne mène à rien |
| 7 | la phrase de passe est fausse, ou absente |
| 8 | le serveur ne répond pas |
| 9 | le service a refusé : trop gros, ou trop de secrets à la fois |
| 10 | un fichier n'a pas pu être lu ou écrit |
| 11 | personne n'a encore répondu à la demande |
| 130 | interrompu par Ctrl+C |

`readonce status` finit toujours par 0 quand le serveur a répondu, et affiche un mot : `waiting` (il attend), `opened` (ouvert), `expired` (expiré), `attempts` (effacé après trop d'essais), `withdrawn` (repris) ou `unknown` (inconnu).

## Confiance

L'outil ne collecte rien, ne garde rien, et ne parle qu'à l'instance dont vous vous servez, en HTTPS. Son code est dans le [même dépôt](https://github.com/ronael/secret-share/tree/main/src/cli) que le site, et il chiffre avec exactement le même. `readonce --version` donne le commit d'où il vient : `pnpm build` sur ce commit redonne le même fichier, octet pour octet. Ce dont le service protège, et ce dont il ne protège pas, est écrit dans [docs/security.fr.md](https://github.com/ronael/secret-share/blob/main/docs/security.fr.md).

Licence MIT.
