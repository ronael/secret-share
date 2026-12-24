import { projectConfig } from "../../../../project/config/index";

const DAY = 24 * 3600;
const { limits, ttl } = projectConfig;

/**
 * Les mentions légales, en français : la version de référence. « {email} » et « {policy} »
 * marquent la place d'un lien. Un changement de fond change aussi la date de `updated`.
 */
export function legalFr() {
  return {
    lead: "Mentions légales",
    soft: "et règles du service",
    publisher: {
      label: "Éditeur",
      name: "Un particulier, à titre non professionnel",
      body: "La loi lui permet de rester anonyme. Il a donné son identité à l'hébergeur, qui ne la communique qu'à la justice.",
      contact: "Le joindre",
    },
    host: {
      label: "Hébergeur",
      country: "États-Unis",
      storage: "Les secrets et les demandes sont gardés, chiffrés, dans l'Union européenne.",
    },
    rules: {
      title: "Ce qui est interdit",
      body: [
        "Tout ce que la loi interdit, par exemple un logiciel malveillant, une page d'hameçonnage, des données volées, des menaces ou un contenu pédocriminel.",
        "L'éditeur ne peut pas lire ce qui est déposé sans en avoir le lien. Il ne peut donc agir que sur un lien qu'on lui signale.",
      ],
    },
    report: {
      title: "Signaler un lien",
      write:
        "Écrivez à {email}, en français ou en anglais. Donnez le lien entier, ce qui vous semble illégal et pourquoi, votre nom (sauf pour un contenu pédocriminel), et dites que vous le signalez de bonne foi.",
      how: "Une personne lit chaque signalement. Elle détruit le lien sans l'ouvrir, avec son identifiant et sans se servir de sa clé. Vous recevez une réponse quand c'est fait. L'éditeur ne sait pas qui a créé ce lien, et ne peut donc pas prévenir cette personne.",
      answered:
        "Si vous avez déjà répondu à la demande que vous signalez, l'éditeur ne peut pas retrouver votre secret. Effacez-\u2060le avec votre lien de suivi, et changez les mots de passe qu'il contenait.",
      authorities: "Les autorités écrivent à la même adresse.",
    },
    data: {
      title: "Ce que le service garde",
      items: [
        {
          term: "Votre secret",
          text: `Il est chiffré dans votre navigateur, qui n'envoie pas la clé au serveur. Le serveur ne peut donc pas le lire. Il est effacé une fois lu, à son échéance (${Math.max(...ttl.optionsSeconds) / DAY}\u00a0jours au plus), après ${limits.openAttempts}\u00a0erreurs sur la phrase de passe, quand la personne qui l'a envoyé l'efface, ou quand l'éditeur l'efface après un signalement.`,
        },
        {
          term: "Votre demande de secret",
          text: `Elle attend une réponse ${limits.requestSeconds / DAY}\u00a0jours au plus, ou jusqu'à ce que vous l'annuliez. La réponse est un secret comme un autre, effacé une fois lu\u00a0; la demande en garde le lien, chiffré lui aussi, pendant ${limits.requestSeconds / DAY}\u00a0jours. Si vous ajoutez une passkey ou une phrase de passe, elle garde aussi une copie chiffrée de la clé de votre lien privé, qui est effacée avec elle. Le serveur ne reçoit ni la passkey ni la phrase de passe. Il ne peut rien lire de tout cela, et ne sait pas qui demande ni qui répond.`,
        },
        {
          term: `Une trace de ${limits.tombstoneSeconds / DAY}\u00a0jours`,
          text: "Pendant ce temps, le serveur retient pourquoi un lien ne marche plus (déjà ouvert, expiré, effacé, annulé, trop d'essais), pour pouvoir l'expliquer à la personne qui l'ouvre. Ensuite, cette raison est effacée aussi.",
        },
        {
          term: "Des totaux par jour",
          text: `Combien de secrets et de demandes de secret sont créés, et depuis quels pays, comment les secrets se terminent (ouverts, expirés, effacés), le volume des fichiers, et le nombre d'erreurs du service. Ces nombres sont gardés ${limits.totalsDays}\u00a0jours, et aucun ne désigne un secret ni une personne.`,
        },
        {
          term: "Votre adresse IP",
          text: `Elle ne sert que quand vous créez un secret ou une demande, pour limiter chacun à ${limits.creationsPerMinute}\u00a0créations par minute. Cloudflare garde ce décompte une minute, et le service n'écrit votre adresse nulle part. Cloudflare déduit aussi le pays de votre adresse, et le service le compte dans les totaux du jour. Les jours où il est très utilisé, le service garde jusqu'à minuit (UTC) un numéro calculé à partir de votre adresse, pour qu'une seule connexion n'épuise pas la limite du jour. Des milliers d'adresses ont le même numéro, et il change chaque jour.`,
        },
        {
          term: "Rien d'autre",
          text: "Il n'y a pas de compte, pas de cookie, pas de traceur, et le service ne tient pas de journal des visites. Dans votre navigateur, le site ne garde que la langue que vous avez choisie, le fait que vous y avez déjà utilisé une passkey (mais rien de la passkey elle-\u2060même) et, le temps d'ouvrir un secret ou d'attendre une réponse, le lien et ce qu'il faut pour reprendre dans le même onglet.",
        },
      ],
      host: "Comme tout hébergeur, Cloudflare voit les adresses qui se connectent, et les traite selon {policy}. Il en tire des statistiques sur les visites (pages vues, pays, navigateurs, adresses IP), que l'éditeur peut consulter pour les 30\u00a0derniers jours environ. Cloudflare garde aussi, pendant 30\u00a0jours, un historique technique qui permet de réparer le service après une panne. Ce que le service a effacé y reste donc pendant ce temps, sauf le contenu des secrets.",
      policy: "sa politique de confidentialité",
      rights:
        "Le service ne garde rien qui vous identifie, il n'y a donc rien à consulter ni à effacer. Pour toute question, écrivez à {email}. Vous pouvez aussi vous adresser à la CNIL.",
    },
    warranty: {
      title: "Sans garantie",
      body: "Le service est gratuit, sans compte, et fourni tel quel. Il peut refuser un secret quand la limite du jour est atteinte, et pourrait s'arrêter un jour.",
    },
    updated: "Mis à jour le 25\u00a0décembre 2026.",
  };
}

export type LegalMessages = ReturnType<typeof legalFr>;
