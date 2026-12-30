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
      body: "Sans lui, votre navigateur ne peut ni protéger ni ouvrir un secret. Activez JavaScript, puis rechargez la page.",
      link: "Vous avez reçu un lien\u00a0? Cette page ne l'a pas ouvert. Ouvrez-\u2060le quand JavaScript sera activé, ou dans un autre navigateur.",
    },
    late: {
      title: "La page tarde à s'ouvrir.",
      body: "Rechargez-la, ou ouvrez votre lien dans un navigateur plus récent. Rien n'a été ouvert.",
    },
  },
  en: {
    needed: {
      title: "This page needs JavaScript.",
      body: "Without it, your browser can't protect or open a secret. Turn JavaScript on, then reload the page.",
      link: "Did someone send you a link? This page hasn't opened it. Open it with JavaScript turned on, or in another browser.",
    },
    late: {
      title: "The page is slow to open.",
      body: "Reload it, or open your link in a more recent browser. Nothing was opened.",
    },
  },
};
