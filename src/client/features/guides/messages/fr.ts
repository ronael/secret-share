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
    create: "Créer un secret",

    sentPassword: {
      lead: "Où reste un mot de passe envoyé par mail, SMS, WhatsApp, Slack ou Teams\u00a0?",
      soft: "Et combien de temps\u00a0?",
      intro:
        "Chez vous, chez l'autre, souvent sur les serveurs du service, et parfois dans des sauvegardes. En général, il y reste tant que personne ne l'efface. Et l'effacer chez vous ne l'efface pas toujours chez l'autre.",
      table: {
        caption: "D'après les pages officielles de chaque service",
        corner: "Envoyé par",
        columns: { where: "Où il reste", howLong: "Combien de temps", erase: "Comment l'effacer", sources: "Source" },
        rows: [
          {
            channel: "Gmail",
            where: "Dans vos messages envoyés et dans la boîte de l'autre, puis dans les sauvegardes de Google.",
            howLong: "Sans limite. Une fois supprimé\u00a0: 30\u00a0jours dans la corbeille, environ deux mois en tout chez Google, jusqu'à six mois dans ses sauvegardes.",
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
            howLong: "Sans limite. Une fois supprimé\u00a0: 30\u00a0jours dans les éléments supprimés, puis 30\u00a0jours où il se récupère encore. Au travail, l'administrateur choisit ces durées.",
            erase: "Supprimez-\u2060le, puis videz les éléments supprimés. Rien ne change chez l'autre.",
            sources: [{ label: "Éléments supprimés", href: "https://support.microsoft.com/fr-fr/outlook/mail/recover-and-restore-deleted-items-in-outlook" }],
            read: READ,
          },
          {
            channel: "SMS",
            where: "Dans les deux téléphones. En route, il n'est pas chiffré de bout en bout\u00a0: un tiers peut le lire.",
            howLong: "Sans limite. Une fois supprimé\u00a0: 30\u00a0jours dans les suppressions récentes de l'iPhone, ou dans la corbeille de Google\u00a0Messages.",
            erase: "Supprimez-\u2060le, puis videz ce dossier. Rien ne change chez l'autre\u00a0: un SMS envoyé ne se reprend pas.",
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
            howLong: "Sans limite. Une fois supprimé\u00a0: 30\u00a0jours dans les suppressions récentes.",
            erase: "Annulez l'envoi dans les deux minutes\u00a0: il disparaît aussi chez l'autre, avec iOS\u00a016 ou plus récent. Après, vous n'effacez que votre copie.",
            sources: [
              { label: "Suppression", href: "https://support.apple.com/fr-fr/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Annulation", href: "https://support.apple.com/fr-fr/guide/iphone/iphe67195653/ios" },
              { label: "iCloud", href: "https://support.apple.com/fr-fr/102651" },
            ],
            read: READ,
          },
          {
            channel: "WhatsApp",
            where: "Dans les deux téléphones, et dans leurs sauvegardes. Chez Apple ou Google, elles ne sont chiffrées de bout en bout que si on l'a demandé.",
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
            howLong: "Version payante\u00a0: sans limite, sauf autre réglage. Version gratuite\u00a0: visible 90\u00a0jours, gardé un an au plus.",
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
        title: "Déjà envoyé\u00a0?",
        body: "Changez d'abord le mot de passe\u00a0: l'ancien n'ouvre plus rien, où qu'il traîne. Effacez le message ensuite, et n'envoyez pas le nouveau par le même chemin.",
      },
      instead: {
        title: "Que faire à la place",
        steps: [
          "Appelez, ou dites-\u2060le de vive voix\u00a0: rien ne reste écrit. Pour le mot de passe d'un fichier envoyé par mail, la {authority} conseille elle aussi un autre moyen, comme le téléphone.",
          "Si l'accès doit durer ou servir à plusieurs, prenez un coffre partagé, dans un gestionnaire de mots de passe\u00a0: un changement arrive chez tous. Quand quelqu'un s'en va, changez le mot de passe. Mieux encore, quand c'est possible\u00a0: donnez l'accès au compte de chacun, sans rien partager. C'est aussi ce que conseille le {ncsc}.",
          "Sinon, envoyez un lien qui ne s'ouvre qu'une fois, comme ceux de ce site\u00a0: une fois lu, il ne reste qu'un lien mort dans la messagerie. Choisissez la durée la plus courte. Si vous ajoutez une phrase de passe, donnez-\u2060la par téléphone.",
        ],
        authority: { label: "CNIL", href: "https://www.cnil.fr/fr/securite-securiser-les-echanges-avec-lexterieur" },
        ncsc: { label: "centre britannique de cybersécurité", href: "https://www.ncsc.gov.uk/collection/passwords/updating-your-approach" },
      },
      useless: {
        title: "Quand un lien à usage unique ne sert à rien",
        cases: [
          "Le mot de passe doit resservir\u00a0: l'autre le recopiera ailleurs, souvent dans un message. Un coffre partagé convient mieux.",
          "Vous êtes déjà tous les deux sur Signal, avec des {signal}\u00a0: un message suffit.",
          "Quelqu'un d'autre lit la messagerie où part le lien\u00a0: il peut l'ouvrir le premier. Vous le saurez, mais trop tard. Seule une phrase de passe, donnée par téléphone, l'en empêche.",
          "L'un des deux appareils est infecté\u00a0: un logiciel espion voit ce qui s'affiche.",
          "Quelqu'un vous réclame un mot de passe sans que vous l'attendiez\u00a0: n'envoyez rien, par aucun moyen. Aucune organisation sérieuse ne vous le demandera, rappelle {scams}.",
        ],
        signal: { label: "messages qui s'effacent tout seuls", href: "https://support.signal.org/hc/fr/articles/360007320771" },
        scams: { label: "Cybermalveillance.gouv.fr", href: "https://www.cybermalveillance.gouv.fr/tous-nos-contenus/bonnes-pratiques/mots-de-passe" },
      },
    },

    trust: {
      lead: "Peut-\u2060on faire confiance à un site de liens à usage unique\u00a0?",
      soft: "En partie, et cela se vérifie.",
      intro:
        "Vous pouvez vérifier vous-\u2060même qu'il ne reçoit pas de quoi lire votre secret et, parfois, que son code est bien celui qu'il publie. Mais rien ne vous dit ce qu'il enverra à votre prochaine visite. Voici comment regarder, sur ce site comme sur un autre.",
      address: {
        title: "Ce qui suit le «\u00a0#\u00a0»",
        /** Un lien, coupé en deux : ce que le navigateur envoie, puis ce qu'il garde. */
        parts: { sent: "Reçu par le site", kept: "Gardé par votre navigateur" },
        body: [
          "Beaucoup de liens à usage unique ont un «\u00a0#\u00a0». Votre navigateur envoie au site ce qui le précède, {rule}. Si la clé qui déchiffre le secret se trouve là, le site garde un texte qu'il ne peut pas lire.",
          "Sans «\u00a0#\u00a0», le lien entier arrive au site. Si ce lien suffit à ouvrir le secret, le site a lui aussi de quoi le lire.",
          "Un «\u00a0#\u00a0» ne prouve pourtant pas tout\u00a0: le programme de la page peut lire ce qui le suit, et l'envoyer. Il faut donc regarder ce qui part.",
        ],
        rule: { label: "jamais ce qui le suit", href: "https://developer.mozilla.org/fr/docs/Web/URI/Reference/Fragment" },
      },
      network: {
        title: "Ce qui part vraiment",
        intro: "Votre navigateur peut vous montrer ce qu'une page envoie. Faites l'essai sur un ordinateur, dans Chrome ou Firefox, avec un mot de passe inventé.",
        steps: [
          "Ouvrez le site, puis les outils de développement\u00a0: la touche F12 sous Windows, Option, Commande et I sur un Mac. Choisissez l'onglet «\u00a0Réseau\u00a0».",
          "Créez un secret.",
          "Cliquez sur chaque ligne qui vient d'apparaître, et lisez ce qui est envoyé\u00a0: «\u00a0Charge utile\u00a0» dans Chrome, «\u00a0Requête\u00a0» dans Firefox.",
        ],
        expected: "Vous ne devez y trouver ni votre texte, ni la clé du lien.",
        ours: "Sur ce site, une seule ligne apparaît, {row}. Elle envoie votre texte chiffré, aussi long pour un mot que pour une page, la durée choisie, et deux empreintes dont on ne peut pas tirer la clé. La réponse donne l'identifiant du secret\u00a0: dans le lien, il suit «\u00a0#v1.\u00a0». La clé vient juste après, et n'est dans aucun envoi.",
      },
      code: {
        title: "Le code publié",
        body: [
          "Quand un site publie son code, chacun peut lire ce qu'il fait. Reste à savoir si c'est bien celui qu'il vous envoie.",
          "Le nôtre est {source}. Chaque jour, une machine de GitHub reconstruit la version en ligne et {daily}, fichier par fichier.",
          "Vous pouvez aussi {visit}\u00a0: votre navigateur enregistre ce qu'il a reçu, et une commande le compare au code publié, sans rien demander au site. Il faut un ordinateur, et l'habitude du terminal.",
        ],
        source: "sur GitHub",
        daily: "la compare à ce site",
        visit: "contrôler votre propre visite",
      },
      limits: {
        title: "Ce que cela ne prouve pas",
        body: [
          "Tout cela parle d'une visite passée. À la suivante, un site peut envoyer un autre code. Un attaquant prudent saurait même reconnaître la machine qui contrôle, lui donner la bonne version, et une version piégée aux autres.",
          "On ne voit pas non plus ce que fait le serveur. S'il ne reçoit que du chiffré, il ne peut pas lire le secret. Mais il pourrait en garder une copie, ou le donner deux fois.",
          "Fin 2026, votre navigateur ne vérifie pas à votre place le code d'un site. Mozilla {mozilla}, et une extension expérimentale, {webcat}, le fait pour les sites inscrits. Le nôtre ne l'est pas.",
        ],
        mozilla: { label: "l'essaie dans une version de test de Firefox", href: "https://hacks.mozilla.org/2026/05/trustworthy-javascript-for-the-open-web/" },
        webcat: { label: "WEBCAT", href: "https://addons.mozilla.org/firefox/addon/webcat/" },
      },
      promises: {
        title: "Ce que nous ne pouvons pas promettre",
        items: [
          "Que notre code sera toujours le bon. Il vous est envoyé à chaque visite\u00a0: nous, l'hébergeur ou un pirate pourrions en envoyer un autre, et lire les secrets qui passent par lui.",
          "Que des experts ont tout contrôlé. Personne d'indépendant n'a audité ce site.",
          "Que l'hébergeur ne voit rien. Cloudflare voit les adresses IP et les heures de connexion, et garde les secrets chiffrés dans l'Union européenne. C'est une entreprise américaine, qui {requests}. Elle pourrait leur remettre tout cela, mais pas la clé\u00a0: elle ne l'a pas.",
        ],
        requests: { label: "reçoit des demandes de gouvernements et de tribunaux", href: "https://www.cloudflare.com/fr-fr/transparency/" },
      },
      otherwise: {
        title: "Si ces limites vous gênent",
        body: "Donnez votre secret de vive voix, ou par une application déjà installée des deux côtés\u00a0: elle ne se télécharge pas de nouveau à chaque usage.",
      },
    },
  };
}

export type GuidesMessages = ReturnType<typeof guidesFr>;
