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
      body: "Le chiffrement et le déchiffrement se font dans votre navigateur. Activez JavaScript, puis rechargez la page.",
      link: "Vous avez reçu un lien\u00a0? Il n'a pas été ouvert. Rouvrez-le une fois JavaScript activé, ou dans un autre navigateur.",
    },
    late: {
      title: "La page tarde à s'ouvrir.",
      body: "Rechargez-la, ou ouvrez votre lien dans un navigateur plus récent. Aucun secret n'a été ouvert.",
    },
  },
  en: {
    needed: {
      title: "This page needs JavaScript.",
      body: "Encryption and decryption happen in your browser. Turn JavaScript on, then reload the page.",
      link: "Were you sent a link? It hasn't been opened. Open it again once JavaScript is on, or in another browser.",
    },
    late: {
      title: "The page is slow to open.",
      body: "Reload it, or open your link in a more recent browser. No secret has been opened.",
    },
  },
};
