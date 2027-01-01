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
        "Il vaut mieux éviter. Le message reste chez vous et chez votre destinataire, souvent aussi sur les serveurs de la messagerie, et parfois dans des sauvegardes. En général, personne ne l'efface à votre place, et quand vous le supprimez, votre destinataire garde souvent sa copie.",
      table: {
        caption: "D'après les pages officielles de chaque service",
        corner: "Envoyé par",
        columns: { where: "Où il reste", howLong: "Combien de temps", erase: "Comment l'effacer", sources: "Source" },
        rows: [
          {
            channel: "Gmail",
            where: "Dans vos messages envoyés et dans la boîte de votre destinataire, puis dans les sauvegardes de Google.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans la corbeille. Google met environ deux mois à l'effacer de ses serveurs, et jusqu'à six mois de ses sauvegardes.",
            erase: "Supprimez-\u2060le, puis videz la corbeille. Votre destinataire garde sa copie.",
            sources: [
              { label: "Corbeille", href: "https://support.google.com/mail/answer/7401?hl=fr" },
              { label: "Durées", href: "https://policies.google.com/technologies/retention?hl=fr" },
            ],
            read: READ,
          },
          {
            channel: "Outlook.com",
            where: "Dans vos éléments envoyés et dans la boîte de votre destinataire.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans le dossier Éléments supprimés, puis on peut encore le récupérer pendant 30\u00a0jours de plus. Au travail, le service informatique choisit ces durées.",
            erase: "Supprimez-\u2060le, puis videz le dossier Éléments supprimés. Votre destinataire garde sa copie.",
            sources: [{ label: "Éléments supprimés", href: "https://support.microsoft.com/fr-fr/outlook/mail/recover-and-restore-deleted-items-in-outlook" }],
            read: READ,
          },
          {
            channel: "SMS",
            where: "Dans les deux téléphones. Il n'est pas chiffré de bout en bout, et un tiers peut le lire en route.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans les suppressions récentes de l'iPhone, ou dans la corbeille de Google\u00a0Messages.",
            erase: "Supprimez-\u2060le, puis videz les suppressions récentes ou la corbeille. Votre destinataire garde sa copie, car un SMS ne peut pas être annulé.",
            sources: [
              { label: "Chiffrement", href: "https://support.apple.com/fr-fr/104972" },
              { label: "iPhone", href: "https://support.apple.com/fr-fr/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Google\u00a0Messages", href: "https://support.google.com/messages/answer/16962293?hl=fr" },
            ],
            read: READ,
          },
          {
            channel: "iMessage",
            where: "Dans les appareils Apple de chacun. Avec la sauvegarde iCloud, Apple peut aussi le lire, sauf si la protection avancée des données est activée.",
            howLong: "Sans limite. Une fois supprimé, il reste 30\u00a0jours dans les suppressions récentes.",
            erase: "Annulez l'envoi dans les deux minutes. Il disparaît aussi chez votre destinataire, si son appareil a iOS\u00a016 ou plus récent. Après, vous n'effacez que votre copie.",
            sources: [
              { label: "Suppression", href: "https://support.apple.com/fr-fr/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Annulation", href: "https://support.apple.com/fr-fr/guide/iphone/iphe67195653/ios" },
              { label: "iCloud", href: "https://support.apple.com/fr-fr/102651" },
            ],
            read: READ,
          },
          {
            channel: "WhatsApp",
            where: "Dans les deux téléphones et dans leurs sauvegardes. Une sauvegarde sur iCloud ou Google n'est chiffrée de bout en bout que si la personne a activé cette option.",
            howLong: "Sans limite. Un message éphémère s'efface au bout de 24\u00a0heures, 7\u00a0jours ou 90\u00a0jours, sauf s'il a été gardé, transféré ou sauvegardé.",
            erase: "Choisissez «\u00a0Supprimer pour tout le monde\u00a0» dans les deux jours. Votre destinataire l'a peut-\u2060être déjà lu, ou sauvegardé.",
            sources: [
              { label: "Suppression", href: "https://faq.whatsapp.com/1370476507114859/?lang=fr" },
              { label: "Éphémères", href: "https://faq.whatsapp.com/673193694148537/?lang=fr" },
              { label: "Sauvegarde", href: "https://faq.whatsapp.com/490592613091019/?lang=fr" },
            ],
            read: READ,
          },
          {
            channel: "Slack",
            where: "Sur les serveurs de Slack, où toutes les personnes de la conversation peuvent le lire.",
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
            where: "Sur les serveurs de Microsoft, où toutes les personnes de la conversation peuvent le lire.",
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
        body: "Changez d'abord le mot de passe, et envoyez le nouveau par un autre moyen. L'ancien ne servira plus à personne, même s'il traîne quelque part. Effacez ensuite le message.",
      },
      instead: {
        title: "Comment l'envoyer autrement",
        steps: [
          "Dites-\u2060le au téléphone ou de vive voix. Rien ne reste écrit. Si ce mot de passe protège un fichier envoyé par mail, la {authority} conseille aussi de le donner autrement, par exemple par téléphone.",
          "Si vous êtes plusieurs à vous en servir, ou si c'est pour longtemps, le mieux est un compte par personne, comme le conseille le {ncsc}. Sinon, rangez-\u2060le dans un gestionnaire de mots de passe, une application qui garde les mots de passe et permet de les partager. Quand vous le changez, tout le monde a le nouveau. Changez-\u2060le aussi quand quelqu'un s'en va.",
          "Dans les autres cas, envoyez un lien qui ne s'ouvre qu'une fois, comme ceux de ce site ou d'{others}. Après la lecture, il ne reste dans la messagerie qu'un lien qui ne marche plus. Vous choisissez aussi combien de temps ce lien dure\u00a0: prenez la durée la plus courte qui laisse à la personne le temps de l'ouvrir. Si vous ajoutez une phrase de passe, qu'il faudra taper pour ouvrir le lien, donnez-\u2060la par téléphone.",
        ],
        /** `{others}` : le lien vers la comparaison, ou ces mots seuls si elle n'est pas publiée. */
        others: "un autre service",
        authority: { label: "CNIL", href: "https://www.cnil.fr/fr/securite-securiser-les-echanges-avec-lexterieur" },
        ncsc: { label: "centre britannique de cybersécurité", href: "https://www.ncsc.gov.uk/collection/passwords/updating-your-approach" },
      },
      useless: {
        title: "Quand un lien à usage unique ne sert à rien",
        cases: [
          "La personne aura encore besoin du mot de passe plus tard. Elle le recopiera ailleurs, souvent dans un message. Un gestionnaire de mots de passe convient mieux.",
          "Vous êtes déjà tous les deux sur Signal, et vous y avez activé les {signal}. Un message suffit.",
          "Quelqu'un d'autre a accès à la messagerie de votre destinataire. Cette personne peut ouvrir le lien la première, et vous le saurez trop tard. Seule une phrase de passe donnée par téléphone l'en empêche.",
          "Votre appareil ou celui de votre destinataire est infecté. Un logiciel espion voit ce qui s'affiche.",
          "On vous réclame un mot de passe sans prévenir. N'envoyez rien, et appelez la personne à son numéro habituel. Aucune organisation sérieuse ne vous demandera le mot de passe de votre compte par message ou par téléphone, rappelle {scams}.",
        ],
        signal: { label: "messages éphémères", href: "https://support.signal.org/hc/fr/articles/360007320771" },
        scams: { label: "Cybermalveillance.gouv.fr", href: "https://www.cybermalveillance.gouv.fr/tous-nos-contenus/bonnes-pratiques/mots-de-passe" },
      },
    },

    trust: {
      title: "Peut-\u2060on faire confiance à un site de liens à usage unique\u00a0?",
      answer: "En partie seulement.",
      intro:
        "Vous pouvez vérifier si un site reçoit de quoi lire votre secret et, parfois, si le programme qu'il vous envoie est bien celui qu'il publie. En revanche, rien ne garantit que ce programme sera le même à votre prochaine visite. Voici comment faire ces vérifications, et qui tient ce site.",
      imitators: {
        title: "Vérifiez d'abord l'adresse du site",
        /** `{domain}` : le nôtre. */
        body: "Ces services ont des imitateurs. En 2020, {fake} arrivait deuxième dans Google quand on cherchait Privnote, un service du même genre. Quand un message contenait une adresse Bitcoin, le faux site la remplaçait par une des siennes, pour détourner le paiement. Avant de coller un secret, lisez donc l'adresse de la page. Ici, c'est {domain}.",
        fake: { label: "un faux site", href: "https://krebsonsecurity.com/2020/06/privnotes-com-is-phishing-bitcoin-from-users-of-private-messaging-service-privnote-com/" },
      },
      address: {
        title: "Cherchez un «\u00a0#\u00a0» dans le lien",
        /** Un lien, coupé en deux : ce que le navigateur envoie, puis ce qu'il garde. */
        parts: { sent: "Reçu par le site", kept: "Gardé par votre navigateur" },
        body: [
          "Beaucoup de liens à usage unique contiennent un «\u00a0#\u00a0». Votre navigateur envoie au site ce qui est avant, {rule}. Si la clé qui déchiffre le secret est après, le site garde un texte qu'il ne peut pas lire.",
          "Sans «\u00a0#\u00a0», le site reçoit le lien entier. Si ce lien suffit à ouvrir le secret, le site peut donc le lire, lui aussi. {compare}",
          "Un «\u00a0#\u00a0» ne prouve pourtant pas tout, parce que le programme de la page peut lire ce qui est après et l'envoyer. Il faut donc aussi regarder ce qui part.",
        ],
        /** Dite seulement si la comparaison est publiée. */
        compare: { text: "{link} dit, service par service, qui peut lire ce que vous envoyez.", label: "Notre comparaison" },
        rule: { label: "jamais ce qui est après", href: "https://developer.mozilla.org/fr/docs/Web/URI/Reference/Fragment" },
      },
      network: {
        title: "Regardez ce que la page envoie",
        intro: "Votre navigateur peut vous le montrer. Faites l'essai sur un ordinateur, dans Chrome ou Firefox, avec un mot de passe inventé.",
        steps: [
          "Ouvrez le site, puis les outils de développement, avec la touche F12 sous Windows, ou Option, Commande et I sur un Mac. Choisissez l'onglet «\u00a0Réseau\u00a0».",
          "Tapez le mot de passe inventé, puis créez le lien.",
          "Cliquez sur chaque ligne qui vient d'apparaître, et lisez ce qui est envoyé. C'est sous «\u00a0Charge utile\u00a0» dans Chrome et sous «\u00a0Requête\u00a0» dans Firefox.",
        ],
        expected: "Vous ne devez y trouver ni votre texte, ni la clé du lien.",
        ours: "Sur ce site, l'envoi du secret est la ligne {row}. Elle contient votre texte chiffré, la durée choisie et deux codes de contrôle, dont on ne peut pas tirer la clé. Le texte chiffré a la même taille pour un mot et pour une page. En réponse, le serveur donne la référence du secret, que vous retrouvez dans le lien après «\u00a0#v1.\u00a0». La clé vient juste après, et n'est dans aucun envoi. Vous verrez peut-\u2060être aussi une ligne {service}, où la page demande seulement si le service est disponible.",
      },
      code: {
        title: "Comparez le site à son code source",
        body: [
          "Le code source d'un site est le texte de son programme. Quand il est public, chacun peut voir comment le site fonctionne. Encore faut-\u2060il que ce soit bien ce programme-\u2060là que vous recevez.",
          "Le nôtre est {source}. Chaque jour, une machine de GitHub reconstruit le site à partir de ce code source et {daily}, fichier par fichier.",
          "Si vous avez l'habitude du terminal, vous pouvez aussi {visit}. Sur un ordinateur, votre navigateur enregistre ce qu'il reçoit, puis une commande le compare au code source publié, sans rien demander au site.",
        ],
        source: "sur GitHub",
        daily: "compare le résultat à ce site",
        visit: "vérifier une de vos visites",
      },
      limits: {
        title: "Ce que ces contrôles ne montrent pas",
        body: [
          "Ces contrôles portent sur une visite passée. À la suivante, un site peut envoyer un autre code. Un pirate habile pourrait même reconnaître la machine qui contrôle, lui donner la bonne version et réserver la version piégée aux autres.",
          "Vous ne voyez pas non plus ce que fait le serveur. S'il ne reçoit que du texte chiffré, il ne peut pas lire le secret, mais il pourrait en garder une copie, ou laisser le lien s'ouvrir deux fois.",
          "Fin 2026, votre navigateur ne fait pas ces vérifications à votre place. Mozilla {mozilla}. Une extension expérimentale, {webcat}, les fait pour les sites qui s'y sont inscrits, mais le nôtre n'y est pas.",
        ],
        mozilla: { label: "y travaille dans une version de test de Firefox", href: "https://hacks.mozilla.org/2026/05/trustworthy-javascript-for-the-open-web/" },
        webcat: { label: "WEBCAT", href: "https://addons.mozilla.org/firefox/addon/webcat/" },
      },
      promises: {
        title: "Ce qu'il faut savoir avant de nous faire confiance",
        items: [
          "Le programme du site peut changer. À chaque visite, nous, notre hébergeur ou un pirate pourrions vous en envoyer un autre, et lire les secrets qui passent par lui.",
          "Aucun expert indépendant n'a encore contrôlé ce site.",
          "Notre hébergeur voit certaines choses. Cloudflare voit les adresses IP et les heures de connexion, et garde les secrets chiffrés dans l'Union européenne. C'est une entreprise américaine, qui {requests}. Elle pourrait leur remettre tout cela, mais pas la clé, puisqu'elle ne l'a pas.",
        ],
        requests: { label: "reçoit des demandes de gouvernements et de tribunaux", href: "https://www.cloudflare.com/fr-fr/transparency/" },
      },
      keeper: {
        title: "Qui tient ce site",
        /** `{legal}` : le lien vers les mentions légales. */
        body: "Derrière ce «\u00a0nous\u00a0», il y a un particulier, qui paie le site de sa poche. Il ne vend rien, et le site n'a ni publicité ni traceur. Les {legal} disent comment le joindre.",
        legal: "mentions légales",
        /** Dite à la suite, seulement si cette instance a une page de soutien. */
        support: "Vous pouvez lui offrir un café, mais le service reste le même pour tout le monde.",
      },
      otherwise: {
        title: "Si ces limites vous gênent",
        body: "Donnez votre secret de vive voix, ou par une messagerie chiffrée que vous utilisez déjà tous les deux, comme Signal. Une application installée ne change que quand on la met à jour, alors qu'un site vous est renvoyé à chaque visite.",
      },
    },
  };
}

export type GuidesMessages = ReturnType<typeof guidesFr>;
