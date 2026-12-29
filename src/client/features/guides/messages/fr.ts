/** Le jour où l'on a lu les pages citées par une ligne du tableau. En relire une seule : lui donner sa propre date. */
const READ = "Lu le 24\u00a0décembre 2026";

/**
 * Les textes des pages à lire, en français : la référence des autres langues. « {nom} » marque la place
 * d'un lien. Ce qu'on dit d'un service vient de ses pages officielles, citées à côté : pour le corriger,
 * rouvrir sa page dans les deux langues, puis changer la phrase et la date de lecture.
 */
export function guidesFr() {
  return {
    /** Le seul bouton d'une page, tout en bas : vers l'accueil. */
    create: "Créer un lien",

    sentPassword: {
      title: "Peut-\u2060on envoyer un mot de passe par mail, SMS ou WhatsApp\u00a0?",
      intro:
        "Il vaut mieux éviter. Le message reste chez vous et chez votre destinataire, souvent aussi sur les serveurs de la messagerie, et parfois dans des sauvegardes. En général, personne ne l'efface à votre place, et quand vous le supprimez chez vous, il reste souvent chez l'autre.",
      table: {
        caption: "D'après les pages officielles de chaque service",
        corner: "Envoyé par",
        columns: { where: "Où il reste", howLong: "Combien de temps", erase: "Comment l'effacer", sources: "Source" },
        rows: [
          {
            channel: "Gmail",
            where: "Dans vos messages envoyés et dans la boîte de l'autre, puis dans les sauvegardes de Google.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans la corbeille, environ deux mois en tout chez Google, et jusqu'à six mois dans ses sauvegardes.",
            erase: "Supprimez-\u2060le, puis videz la corbeille. Rien ne change chez l'autre.",
            sources: [
              { label: "Corbeille", href: "https://support.google.com/mail/answer/7401?hl=fr" },
              { label: "Durées", href: "https://policies.google.com/technologies/retention?hl=fr" },
            ],
            read: READ,
          },
          {
            channel: "Outlook.com",
            where: "Dans vos éléments envoyés et dans la boîte de l'autre.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans les éléments supprimés, puis se récupère encore pendant 30\u00a0jours. Au travail, l'administrateur choisit ces durées.",
            erase: "Supprimez-\u2060le, puis videz les éléments supprimés. Rien ne change chez l'autre.",
            sources: [{ label: "Éléments supprimés", href: "https://support.microsoft.com/fr-fr/outlook/mail/recover-and-restore-deleted-items-in-outlook" }],
            read: READ,
          },
          {
            channel: "SMS",
            where: "Dans les deux téléphones. Il n'est pas chiffré de bout en bout, et un tiers peut le lire en route.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans les suppressions récentes de l'iPhone, ou dans la corbeille de Google\u00a0Messages.",
            erase: "Supprimez-\u2060le, puis videz ce dossier. Rien ne change chez l'autre, car un SMS envoyé ne se reprend pas.",
            sources: [
              { label: "Chiffrement", href: "https://support.apple.com/fr-fr/104972" },
              { label: "iPhone", href: "https://support.apple.com/fr-fr/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Google\u00a0Messages", href: "https://support.google.com/messages/answer/16962293?hl=fr" },
            ],
            read: READ,
          },
          {
            channel: "iMessage",
            where: "Dans les appareils Apple de chacun. Avec la sauvegarde iCloud, Apple a aussi de quoi le lire, sauf si la protection avancée des données est activée.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans les suppressions récentes.",
            erase: "Annulez l'envoi dans les deux minutes. Il disparaît aussi chez l'autre, si son appareil a iOS\u00a016 ou plus récent. Après, vous n'effacez que votre copie.",
            sources: [
              { label: "Suppression", href: "https://support.apple.com/fr-fr/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Annulation", href: "https://support.apple.com/fr-fr/guide/iphone/iphe67195653/ios" },
              { label: "iCloud", href: "https://support.apple.com/fr-fr/102651" },
            ],
            read: READ,
          },
          {
            channel: "WhatsApp",
            where: "Dans les deux téléphones et dans leurs sauvegardes. Chez Apple ou Google, une sauvegarde n'est chiffrée de bout en bout que si on l'a demandé.",
            howLong: "Sans limite. Un message éphémère s'efface au bout de 24\u00a0heures, 7\u00a0jours ou 90\u00a0jours, sauf s'il a été gardé, transféré ou sauvegardé.",
            erase: "Choisissez «\u00a0Supprimer pour tout le monde\u00a0» dans les deux jours. L'autre l'a peut-\u2060être déjà lu, ou sauvegardé.",
            sources: [
              { label: "Suppression", href: "https://faq.whatsapp.com/1370476507114859/?lang=fr" },
              { label: "Éphémères", href: "https://faq.whatsapp.com/673193694148537/?lang=fr" },
              { label: "Sauvegarde", href: "https://faq.whatsapp.com/490592613091019/?lang=fr" },
            ],
            read: READ,
          },
          {
            channel: "Slack",
            where: "Sur les serveurs de Slack, pour toutes les personnes de la conversation.",
            howLong: "Sans limite avec un abonnement payant, sauf autre réglage. Avec la version gratuite, il est visible 90\u00a0jours et gardé un an au plus.",
            erase: "Supprimez le message, si l'entreprise le permet. Elle a pu choisir d'en garder une trace.",
            sources: [
              { label: "Durées", href: "https://slack.com/intl/fr-fr/help/articles/203457187" },
              { label: "Version gratuite", href: "https://slack.com/intl/fr-fr/help/articles/27204752526611" },
              { label: "Suppression", href: "https://slack.com/intl/fr-fr/help/articles/202395258" },
            ],
            read: READ,
          },
          {
            channel: "Teams",
            where: "Sur les serveurs de Microsoft, pour toutes les personnes de la conversation.",
            howLong: "Sans limite, sauf si l'entreprise en fixe une.",
            erase: "Supprimez le message, si l'entreprise le permet. Elle a pu choisir d'en garder une copie cachée.",
            sources: [
              { label: "Durée", href: "https://learn.microsoft.com/fr-fr/training/modules/implement-compliance-for-microsoft-teams/03-create-manage-retention-policies" },
              { label: "Copie cachée", href: "https://learn.microsoft.com/fr-fr/purview/retention-policies-teams" },
              { label: "Suppression", href: "https://support.microsoft.com/fr-fr/teams/chat/edit-or-delete-a-sent-message-in-microsoft-teams" },
            ],
            read: READ,
          },
        ],
      },
      already: {
        title: "Vous l'avez déjà envoyé\u00a0?",
        body: "Changez d'abord le mot de passe, et envoyez le nouveau par un autre chemin. L'ancien ne servira plus à personne, même s'il traîne quelque part. Effacez ensuite le message.",
      },
      instead: {
        title: "Comment l'envoyer autrement",
        steps: [
          "Dites-\u2060le au téléphone ou de vive voix. Rien ne reste écrit. Pour le mot de passe d'un fichier envoyé par mail, la {authority} conseille elle aussi de passer par un autre moyen, comme le téléphone.",
          "Si vous êtes plusieurs à vous en servir, ou si c'est pour longtemps, le mieux est un compte par personne, comme le conseille le {ncsc}. Sinon, mettez-\u2060le dans le coffre partagé d'un gestionnaire de mots de passe, une application faite pour ça. Quand vous le changez, tout le monde a le nouveau. Changez-\u2060le aussi quand quelqu'un s'en va.",
          "Dans les autres cas, envoyez un lien qui ne s'ouvre qu'une fois, comme ceux de ce site ou d'{others}. Après la lecture, il ne reste dans la messagerie qu'un lien qui ne marche plus. Choisissez la durée la plus courte qui laisse à la personne le temps de l'ouvrir, et si vous ajoutez une phrase de passe, donnez-\u2060la par téléphone.",
        ],
        /** `{others}` : le lien vers la comparaison, ou ces mots seuls si elle n'est pas publiée. */
        others: "un autre service",
        authority: { label: "CNIL", href: "https://www.cnil.fr/fr/securite-securiser-les-echanges-avec-lexterieur" },
        ncsc: { label: "centre britannique de cybersécurité", href: "https://www.ncsc.gov.uk/collection/passwords/updating-your-approach" },
      },
      useless: {
        title: "Quand un lien à usage unique ne sert à rien",
        cases: [
          "La personne aura encore besoin du mot de passe plus tard. Elle le recopiera ailleurs, souvent dans un message, et un coffre partagé convient mieux.",
          "Vous êtes déjà tous les deux sur Signal, avec des {signal}. Un message suffit.",
          "Quelqu'un d'autre lit la messagerie où part le lien. Il peut l'ouvrir le premier, et vous le saurez trop tard. Seule une phrase de passe donnée par téléphone l'en empêche.",
          "L'un des deux appareils est infecté. Un logiciel espion voit ce qui s'affiche.",
          "On vous réclame un mot de passe sans prévenir. N'envoyez rien, et appelez la personne à son numéro habituel. Aucune organisation sérieuse ne vous le demandera par messagerie ni par téléphone, rappelle {scams}.",
        ],
        signal: { label: "messages qui s'effacent tout seuls", href: "https://support.signal.org/hc/fr/articles/360007320771" },
        scams: { label: "Cybermalveillance.gouv.fr", href: "https://www.cybermalveillance.gouv.fr/tous-nos-contenus/bonnes-pratiques/mots-de-passe" },
      },
    },

    trust: {
      title: "Peut-\u2060on faire confiance à un site de liens à usage unique\u00a0?",
      answer: "En partie seulement.",
      intro:
        "Vous pouvez voir si un site reçoit votre secret ou sa clé et, parfois, s'il utilise bien le code qu'il publie. En revanche, rien ne garantit que ce code sera le même à votre prochaine visite. Voici comment regarder, et qui tient ce site.",
      imitators: {
        title: "Vérifiez d'abord l'adresse du site",
        /** `{domain}` : le nôtre. */
        body: "Ces services ont des imitateurs. En 2020, {fake} arrivait deuxième dans Google quand on cherchait Privnote. Quand un message contenait une adresse Bitcoin, il la remplaçait par une des siennes. Avant de coller un secret, lisez donc l'adresse de la page. Ici, c'est {domain}.",
        fake: { label: "un faux site", href: "https://krebsonsecurity.com/2020/06/privnotes-com-is-phishing-bitcoin-from-users-of-private-messaging-service-privnote-com/" },
      },
      address: {
        title: "Cherchez un «\u00a0#\u00a0» dans le lien",
        /** Un lien, coupé en deux : ce que le navigateur envoie, puis ce qu'il garde. */
        parts: { sent: "Reçu par le site", kept: "Gardé par votre navigateur" },
        body: [
          "Beaucoup de liens à usage unique en contiennent un. Votre navigateur envoie au site ce qui est avant, {rule}. Si la clé qui déchiffre le secret est après, le site garde un texte qu'il ne peut pas lire.",
          "Quand il n'y en a pas, le site reçoit le lien entier. Et si ce lien suffit à ouvrir le secret, le site a lui aussi de quoi le lire. {compare}",
          "Un «\u00a0#\u00a0» ne prouve pourtant pas tout, parce que le programme de la page peut lire ce qui est après et l'envoyer. Il faut donc aussi regarder ce qui part.",
        ],
        /** Dite seulement si la comparaison est publiée. */
        compare: { text: "{link} dit, service par service, qui a la clé.", label: "Notre comparaison" },
        rule: { label: "jamais ce qui est après", href: "https://developer.mozilla.org/fr/docs/Web/URI/Reference/Fragment" },
      },
      network: {
        title: "Regardez ce que la page envoie",
        intro: "Votre navigateur peut vous le montrer. Faites l'essai sur un ordinateur, dans Chrome ou Firefox, avec un mot de passe inventé.",
        steps: [
          "Ouvrez le site, puis les outils de développement, avec la touche F12 sous Windows, ou Option, Commande et I sur un Mac. Choisissez l'onglet «\u00a0Réseau\u00a0».",
          "Créez un secret.",
          "Cliquez sur chaque ligne qui vient d'apparaître, et lisez ce qui est envoyé. C'est sous «\u00a0Charge utile\u00a0» dans Chrome et sous «\u00a0Requête\u00a0» dans Firefox.",
        ],
        expected: "Vous ne devez y trouver ni votre texte, ni la clé du lien.",
        ours: "Sur ce site, l'envoi du secret est la ligne {row}. Elle contient votre texte chiffré, la durée choisie et deux empreintes dont on ne peut pas tirer la clé. Le texte chiffré a la même taille pour un mot et pour une page. La réponse donne l'identifiant du secret, que vous retrouvez dans le lien après «\u00a0#v1.\u00a0». La clé vient juste après, et n'est dans aucun envoi. Vous verrez peut-\u2060être aussi une ligne {service}, où la page demande seulement si le service est disponible.",
      },
      code: {
        title: "Comparez le site au code publié",
        body: [
          "Quand un site publie son code, chacun peut lire ce qu'il fait. Mais rien ne dit que c'est bien celui qu'il vous envoie.",
          "Le nôtre est {source}. Chaque jour, une machine de GitHub reconstruit la version en ligne et {daily}, fichier par fichier.",
          "Vous pouvez aussi {visit}. Votre navigateur enregistre ce qu'il a reçu, puis une commande le compare au code publié sans rien demander au site. Il faut un ordinateur, et l'habitude du terminal.",
        ],
        source: "sur GitHub",
        daily: "la compare à ce site",
        visit: "contrôler votre propre visite",
      },
      limits: {
        title: "Ce que ces contrôles ne montrent pas",
        body: [
          "Ils portent sur une visite passée. À la suivante, un site peut envoyer un autre code. Un pirate prudent pourrait même reconnaître la machine qui contrôle, lui donner la bonne version et réserver la version piégée aux autres.",
          "Vous ne voyez pas non plus ce que fait le serveur. S'il ne reçoit que du texte chiffré, il ne peut pas lire le secret, mais il pourrait en garder une copie ou le donner deux fois.",
          "Fin 2026, votre navigateur ne vérifie pas le code d'un site à votre place. Mozilla {mozilla}, et une extension expérimentale, {webcat}, le fait pour les sites qui s'y sont inscrits. Le nôtre n'y est pas.",
        ],
        mozilla: { label: "l'essaie dans une version de test de Firefox", href: "https://hacks.mozilla.org/2026/05/trustworthy-javascript-for-the-open-web/" },
        webcat: { label: "WEBCAT", href: "https://addons.mozilla.org/firefox/addon/webcat/" },
      },
      promises: {
        title: "Ce que nous ne pouvons pas vous promettre",
        items: [
          "Que ce site vous enverra toujours le bon programme. À chaque visite, nous, notre hébergeur ou un pirate pourrions en envoyer un autre, et lire les secrets qui passent par lui.",
          "Que des experts ont tout contrôlé. Personne d'indépendant n'a encore audité ce site.",
          "Que notre hébergeur ne voit rien. Cloudflare voit les adresses IP et les heures de connexion, et garde les secrets chiffrés dans l'Union européenne. C'est une entreprise américaine, qui {requests}. Elle pourrait leur remettre tout cela, mais pas la clé, puisqu'elle ne l'a pas.",
        ],
        requests: { label: "reçoit des demandes de gouvernements et de tribunaux", href: "https://www.cloudflare.com/fr-fr/transparency/" },
      },
      keeper: {
        title: "Qui tient ce site",
        /** `{legal}` : le lien vers les mentions légales. */
        body: "Derrière ce «\u00a0nous\u00a0», il y a un particulier, qui paie le site de sa poche. Il ne vend rien, et le site n'a ni publicité ni traceur. Les {legal} disent comment le joindre.",
        legal: "mentions légales",
      },
      otherwise: {
        title: "Si ces limites vous gênent",
        body: "Donnez votre secret de vive voix, ou par une application déjà installée des deux côtés. Contrairement à un site, elle n'est pas téléchargée de nouveau à chaque usage.",
      },
    },
  };
}

export type GuidesMessages = ReturnType<typeof guidesFr>;
