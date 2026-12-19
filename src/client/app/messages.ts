import type { Dictionary } from "../i18n/dictionary";

/** Le cadre commun à tous les écrans. */
function appFr() {
  return {
    source: "Code source",
    /** Annoncé avec le nom de l'autre langue : « Lire en English » serait incompréhensible. */
    switchLanguage: "Changer de langue",
  };
}

export type AppMessages = ReturnType<typeof appFr>;

function appEn(): AppMessages {
  return {
    source: "Source code",
    switchLanguage: "Change language",
  };
}

export const appMessages: Dictionary<AppMessages> = { fr: appFr, en: appEn };
