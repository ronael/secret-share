import type { Locale } from "../i18n/locale";

/** Ce que dit la page quand son script manque. Seule la construction lit ces textes : le script ne les contient pas. */
interface PlainMessages {
  /** JavaScript est coupé : la page reste lisible, mais on ne peut rien y créer ni ouvrir. */
  needed: { title: string; body: string; link: string };
  /** Le script n'arrive pas : réseau très lent, ou navigateur trop ancien. */
  late: { title: string; body: string };
}

export const plainMessages: Record<Locale, PlainMessages> = {
  fr: {
    needed: {
      title: "Cette page a besoin de JavaScript.",
      body: "Votre navigateur en a besoin pour chiffrer et déchiffrer. Activez JavaScript, puis rechargez la page.",
      link: "Vous avez reçu un lien\u00a0? Il n'a pas été ouvert. Ouvrez-\u2060le quand JavaScript sera activé, ou dans un autre navigateur.",
    },
    late: {
      title: "La page tarde à s'ouvrir.",
      body: "Rechargez-la, ou ouvrez votre lien dans un navigateur plus récent. Aucun secret n'a été ouvert.",
    },
  },
  en: {
    needed: {
      title: "This page needs JavaScript.",
      body: "Your browser needs it to encrypt and decrypt. Turn JavaScript on, then reload the page.",
      link: "Did someone send you a link? It hasn't been opened. Open it with JavaScript turned on, or in another browser.",
    },
    late: {
      title: "The page is slow to open.",
      body: "Reload it, or open your link in a more recent browser. No secret has been opened.",
    },
  },
};
