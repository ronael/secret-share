import { projectConfig } from "../../../../project/config/index";

const DAY = 24 * 3600;
const { limits, ttl, legal, free } = projectConfig;

/**
 * Les mentions légales, en français : la version de référence. « {email} » et « {policy} »
 * marquent la place d'un lien. Un changement de fond change aussi la date de `updated`.
 *
 * Deux choses changent d'un site à l'autre : qui en répond (`legal.operator`, ou personne de nommé
 * sur le site officiel), et où il tourne (`legal.host`, ou la machine de qui en répond). Ce que
 * promet le site officiel, comme de lire chaque signalement, ne se promet pas au nom d'un autre.
 */
export function legalFr() {
  const named = legal.operator !== null;
  return {
    lead: "Mentions légales",
    soft: "et règles du service",
    publisher: {
      label: "Éditeur",
      name: legal.operator ?? "Un particulier, à titre non professionnel",
      body: named ? null : "La loi lui permet de rester anonyme. Il a donné son identité à l'hébergeur, qui ne la communique qu'à la justice.",
      contact: named ? "Adresse de contact" : "Le joindre",
      own: legal.url === null ? null : "Ses mentions légales",
    },
    /** Sur un site que tient quelqu'un d'autre : le logiciel a des auteurs, qui n'ont rien à voir avec ce site. */
    software: named
      ? {
          label: "Logiciel",
          name: "Un logiciel libre, sous licence MIT",
          body: "L'éditeur l'a installé et le fait tourner. Les auteurs du logiciel n'ont pas accès à ce site et n'en répondent pas.",
          source: "Son code source",
        }
      : null,
    host:
      legal.host === null
        ? null
        : {
            label: "Hébergeur",
            country: "États-Unis",
            storage: "Les secrets et les demandes sont gardés, chiffrés, dans l'Union européenne.",
          },
    rules: {
      title: "Ce qui est interdit",
      body: [
        "Tout ce que la loi interdit, par exemple un logiciel malveillant, une page d'hameçonnage, des données volées, des menaces ou un contenu pédocriminel.",
        "Sans le lien, l'éditeur ne peut pas lire ce qui est envoyé par ce site. Il ne peut donc agir que si on lui signale un lien.",
      ],
    },
    report: {
      title: "Signaler un lien",
      write: `Écrivez à {email}${named ? "" : ", en français ou en anglais"}. Donnez le lien entier, ce qui vous semble illégal et pourquoi, votre nom (sauf pour un contenu pédocriminel), et dites que vous le signalez de bonne foi.`,
      how: `${
        named
          ? "L'éditeur peut effacer ce que le lien contient encore, sans l'ouvrir ni se servir de sa clé."
          : "Une personne lit chaque signalement, puis efface ce que le lien contient encore, sans l'ouvrir ni se servir de sa clé. Vous recevez une réponse quand c'est fait."
      } L'éditeur ne sait pas qui a créé ce lien, et ne peut donc pas prévenir cette personne.`,
      answered:
        "Si vous avez déjà répondu à une demande que vous voulez signaler, l'éditeur ne peut pas retrouver votre réponse. Changez les mots de passe qu'elle contenait et, si personne ne l'a encore ouverte, effacez-\u2060la avec votre lien de suivi.",
      authorities: "Les autorités peuvent écrire à la même adresse.",
    },
    data: {
      title: "Ce que le service garde",
      items: [
        {
          term: "Votre secret",
          text: `Votre navigateur le chiffre avant de l'envoyer, et n'envoie pas la clé au serveur, qui ne peut donc pas le lire. Le secret est effacé une fois lu. Si personne ne le lit, il est effacé à la date prévue (${Math.max(...ttl.optionsSeconds) / DAY}\u00a0jours au plus), après ${limits.openAttempts}\u00a0essais ratés, si vous l'effacez vous-\u2060même, ou si l'éditeur l'efface après un signalement.`,
        },
        {
          term: "Votre demande de secret",
          text: `Elle attend une réponse pendant ${limits.requestSeconds / DAY}\u00a0jours au plus, ou jusqu'à ce que vous l'annuliez. La réponse est un secret comme un autre, effacé une fois lu. Pendant ${limits.requestSeconds / DAY}\u00a0jours, la demande garde aussi, sous une forme chiffrée, de quoi ouvrir cette réponse. Si vous ajoutez une passkey (une clé que votre appareil débloque avec votre visage, votre empreinte ou son code) ou une phrase de passe, la demande garde aussi une copie chiffrée de la clé de votre lien privé, effacée en même temps qu'elle. Le serveur ne reçoit ni la passkey, ni la phrase de passe. Il ne peut rien lire de tout cela, et ne sait pas qui demande ni qui répond.`,
        },
        {
          term: `Une trace de ${limits.tombstoneSeconds / DAY}\u00a0jours`,
          text: `Pendant ${limits.tombstoneSeconds / DAY}\u00a0jours, le serveur retient pourquoi un lien ne marche plus (déjà ouvert, expiré, effacé, annulé, trop d'essais), pour pouvoir l'expliquer à la personne qui l'ouvre. Ensuite, cette raison est effacée aussi.`,
        },
        {
          term: "Des totaux par jour",
          text: `${
            legal.host === null
              ? "Combien de secrets et de demandes de secret sont créés, ce que deviennent les secrets (ouverts, expirés, effacés), le volume des fichiers et le nombre d'erreurs du service."
              : "Combien de secrets et de demandes de secret sont créés, et depuis quels pays, ce que deviennent les secrets (ouverts, expirés, effacés), le volume des fichiers, le nombre d'erreurs du service et, à peu près, le trafic qu'il reçoit."
          } Ces nombres sont gardés ${limits.totalsDays}\u00a0jours, et aucun ne désigne un secret ni une personne.`,
        },
        {
          term: "Votre adresse IP",
          text: `${
            legal.host === null
              ? `Elle sert à limiter chacun à ${limits.creationsPerMinute}\u00a0secrets ou demandes par minute. Le service garde ce décompte en mémoire, une minute au plus, et n'écrit votre adresse nulle part.`
              : `Elle sert à limiter chacun à ${limits.creationsPerMinute}\u00a0secrets ou demandes par minute, et à freiner pendant quelques secondes une connexion d'où viennent trop de visites. Cloudflare garde ces décomptes une minute au plus, et le service n'écrit votre adresse nulle part. Cloudflare déduit aussi le pays de votre adresse, et le service le compte dans les totaux du jour quand vous créez un secret ou une demande.`
          } Les jours où il est très utilisé, le service garde jusqu'à minuit (UTC) un numéro calculé à partir de votre adresse, pour qu'une seule connexion n'épuise pas la limite du jour. Des milliers d'adresses ont le même numéro, et il change chaque jour.`,
        },
        {
          term: "Dans votre navigateur",
          text: "Le site n'y garde que la langue que vous avez choisie, le fait que vous y avez déjà utilisé une passkey (mais rien de la passkey elle-\u2060même) et, le temps d'ouvrir un secret ou d'attendre une réponse, le lien et ce qu'il faut pour reprendre dans le même onglet. Votre navigateur, lui, peut garder dans son historique l'adresse d'un lien que vous avez ouvert.",
        },
        {
          term: "Rien d'autre",
          text: "Il n'y a ni compte, ni cookie, ni traceur, et le service ne tient pas de journal des visites.",
        },
      ],
      host:
        legal.host === null
          ? "Comme tout site, celui-ci reçoit l'adresse IP de chaque visiteur. Le service ne l'enregistre pas, mais l'éditeur, ou l'hébergeur de sa machine, peut la voir et la garder."
          : "Comme tout hébergeur, Cloudflare voit l'adresse IP de chaque visiteur, et la traite selon {policy}. Il en tire des statistiques sur les visites (pages vues, pays, navigateurs, adresses IP), que l'éditeur peut consulter pour les 30\u00a0derniers jours environ. Cloudflare garde aussi, pendant 30\u00a0jours, un historique technique qui permet de réparer le service après une panne. On y trouve donc encore des traces de ce que le service a effacé, mais jamais le contenu des secrets.",
      policy: "sa politique de confidentialité",
      rights: `La loi vous permet de demander à voir vos données personnelles, ou à les faire effacer. Le service ne garde rien qui dise qui vous êtes, et l'éditeur ne pourra donc sans doute pas retrouver ce qui vous concerne. Pour toute question, écrivez à {email}. Vous pouvez aussi vous adresser à ${named ? "l'autorité qui protège ces données dans votre pays" : "la CNIL"}.`,
    },
    warranty: {
      title: "Sans garantie",
      body: `Le service est ${free ? "gratuit, sans compte, et fourni" : "fourni"} tel quel. Il peut refuser un secret quand la limite du jour est atteinte, et pourrait s'arrêter un jour.`,
    },
    /** La date de ce texte, sur le site officiel. Un autre site a pu le reprendre un autre jour. */
    updated: named ? null : "Mis à jour le 31\u00a0décembre 2026.",
  };
}

export type LegalMessages = ReturnType<typeof legalFr>;
