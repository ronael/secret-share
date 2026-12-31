# Politique de sécurité

[English](SECURITY.md) · Français

Ce service sert à transmettre des secrets : une faille peut exposer des mots de passe ou des fichiers réels. Merci de la signaler en privé, sans la publier.

## Signaler une faille

N'ouvrez pas d'issue, de discussion ni de proposition de modification publique. Utilisez le signalement privé de GitHub : onglet « Security » du dépôt, puis « Report a vulnerability ». Seul le mainteneur voit votre rapport. Vous pouvez écrire en français ou en anglais.

Indiquez ce qui est touché (chiffrement, Worker, interface, outil en ligne de commande, mise en ligne), comment le reproduire, ce qu'un attaquant obtiendrait, et si des secrets réels ont pu être exposés. Une preuve de concept contre votre propre instance, ou en local avec `pnpm dev`, suffit : ne testez jamais sur les secrets de quelqu'un d'autre.

Le projet est maintenu bénévolement. Vous recevrez une première réponse dès que possible, en général sous quelques jours. Une fois le correctif en ligne, l'avis de sécurité est publié sur GitHub, avec votre nom si vous le souhaitez.

## Ce qui nous intéresse

Tout ce qui permettrait de lire un secret sans le lien, de lire un secret plus d'une fois, de contourner la limite d'essais de la phrase de passe, de créer des secrets sans y être autorisé, de servir un code modifié sans que le contrôle d'intégrité le voie, de publier sous le nom de `readonce` un outil qui ne vienne pas de ce dépôt, ou d'apprendre sur un secret plus que ce que décrit [docs/security.fr.md](docs/security.fr.md).

## Ce qui est déjà connu

Ces limites sont documentées dans [docs/security.fr.md](docs/security.fr.md) et ne sont pas des failles : un appareil infecté voit ce qu'il affiche ; quelqu'un qui obtient le lien avant le destinataire peut l'ouvrir, sauf phrase de passe transmise à part ; quelqu'un qui peut modifier vos messages peut y remplacer un lien par le sien ; une phrase de passe faible se devine hors ligne par qui détient à la fois le lien et le chiffré ; Cloudflare voit les métadonnées (adresses IP, heures, tailles arrondies) ; qui contrôle le compte Cloudflare d'une instance peut y servir un code piégé, ce que le contrôle quotidien rend visible sans l'empêcher ; et qui contrôle le compte npm peut publier un outil piégé, ce que voit seulement une personne qui vérifie d'où vient le paquet avant de l'installer.

## Versions prises en charge

Seule la branche `main` est maintenue, avec l'instance construite à partir d'elle.

De l'outil en ligne de commande, seule la dernière version publiée sur npm est corrigée. Un outil déjà installé ne se met pas à jour seul : `readonce --version` dit laquelle vous avez, et `npm install -g readonce@latest` installe la dernière.
