import { projectConfig } from "../../../../project/config/index";

const DAY = 24 * 3600;
const { limits, ttl } = projectConfig;

/**
 * Les mentions légales, en français : la version de référence. « {email} » et « {policy} »
 * marquent la place d'un lien. Un changement de fond change aussi la date de `updated`.
 */
export function legalFr() {
  return {
    lead: "Mentions légales.",
    soft: "Et les règles du service.",
    publisher: {
      label: "Éditeur",
      name: "Un particulier, à titre non professionnel",
      body: "Comme la loi le permet, il garde l'anonymat\u00a0: il a donné son identité à l'hébergeur, qui la garde secrète, sauf pour la justice.",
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
        "Personne ne peut lire ce qui est déposé, pas même l'éditeur\u00a0: il ne peut agir que sur un lien qu'on lui signale.",
      ],
    },
    report: {
      title: "Signaler un lien",
      write:
        "Écrivez à {email}, en français ou en anglais. Donnez le lien entier, ce qui vous semble illégal et pourquoi, votre nom (sauf pour un contenu pédocriminel), et dites que vous le signalez de bonne foi.",
      how: "Chaque signalement est lu par une personne. Le lien est détruit sans être ouvert\u00a0: seul son identifiant sert, jamais sa clé. Vous recevez une réponse quand c'est fait. L'éditeur ne sait pas qui a créé ce lien, et ne peut donc pas prévenir cette personne.",
      answered:
        "Si vous avez déjà répondu à la demande que vous signalez, l'éditeur ne peut pas retrouver votre secret\u00a0: effacez-\u2060le avec votre lien de suivi, et changez ce qu'il contenait.",
      authorities: "Les autorités écrivent à la même adresse.",
    },
    data: {
      title: "Ce que le service garde",
      items: [
        {
          term: "Votre secret",
          text: `Chiffré dans votre navigateur\u00a0: le serveur ne reçoit jamais la clé, et ne peut pas le lire. Il est effacé une fois lu, à son échéance (${Math.max(...ttl.optionsSeconds) / DAY}\u00a0jours au plus), après ${limits.openAttempts}\u00a0phrases de passe fausses, ou quand la personne qui l'a envoyé l'efface.`,
        },
        {
          term: "Votre demande de secret",
          text: `Elle attend une réponse ${limits.requestSeconds / DAY}\u00a0jours au plus, ou jusqu'à ce que vous l'annuliez. La réponse est un secret comme un autre, effacé une fois lu\u00a0; la demande en garde le lien, chiffré lui aussi, pendant ${limits.requestSeconds / DAY}\u00a0jours. Pour chaque moyen de la retrouver que vous ajoutez, passkey ou phrase de passe, elle garde aussi une copie chiffrée de la clé de votre lien privé, effacée avec elle. Le serveur ne peut rien lire de tout cela\u00a0; il ne reçoit ni la passkey, ni la phrase, et ne sait ni qui demande, ni qui répond.`,
        },
        {
          term: `Une trace de ${limits.tombstoneSeconds / DAY}\u00a0jours`,
          text: "Le serveur sait encore pourquoi un lien ne marche plus (déjà lu, expiré, effacé, annulé, trop d'essais), pour le dire à qui arrive tard. Ensuite, il n'en reste rien.",
        },
        {
          term: "Des totaux par jour",
          text: `Combien de secrets et de demandes de secret sont créés, comment les secrets se terminent (ouverts, expirés, effacés), le volume des fichiers, et le nombre d'erreurs du service. Ce ne sont que des nombres, gardés ${limits.totalsDays}\u00a0jours\u00a0: aucun ne désigne un secret, ni une personne.`,
        },
        {
          term: "Votre adresse IP",
          text: `À la création d'un secret ou d'une demande seulement, elle sert de clé au compteur qui limite chacun à ${limits.creationsPerMinute}\u00a0créations par minute. Cloudflare tient ce compteur une minute\u00a0; le service n'écrit cette adresse nulle part. Les jours chargés, il garde jusqu'à minuit (UTC) un numéro calculé à partir d'elle, pour qu'une seule connexion ne prenne pas toute la place. Des milliers d'adresses ont le même, et il change chaque jour.`,
        },
        {
          term: "Rien d'autre",
          text: "Aucun compte, aucun cookie, aucune mesure d'audience, aucun journal des visites. Dans votre navigateur, le site ne garde que la langue que vous avez choisie, une simple marque si vous y avez utilisé une passkey, sans rien de la passkey elle-même, et, le temps d'ouvrir un secret ou d'attendre une réponse, le lien et ce qu'il faut pour reprendre dans le même onglet.",
        },
      ],
      host: "Comme tout hébergeur, Cloudflare voit les adresses qui se connectent, et les traite selon {policy}. Il garde aussi, pendant 30\u00a0jours, un historique technique qui permet de réparer le service après une panne\u00a0: ce que le service a effacé y reste donc un temps, sauf le contenu des secrets.",
      policy: "sa politique de confidentialité",
      rights:
        "Le service ne garde rien qui vous identifie\u00a0: il n'y a rien à consulter ni à effacer. Pour toute question, écrivez à {email}. Vous pouvez aussi vous adresser à la CNIL.",
    },
    warranty: {
      title: "Sans garantie",
      body: "Le service est gratuit, sans compte, et fourni tel quel. Il peut refuser un secret quand la limite du jour est atteinte, et pourrait s'arrêter un jour.",
    },
    updated: "Mis à jour le 24\u00a0décembre 2026.",
  };
}

export type LegalMessages = ReturnType<typeof legalFr>;
