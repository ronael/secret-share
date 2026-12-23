import type { BoardDictionary } from "../i18n/dictionary";
import type { Problem } from "./problem";

/** Pourquoi une source n'a pas répondu, en une phrase. */
export const problemMessages: BoardDictionary<(problem: Problem) => string> = {
  fr: (format) => (problem) => {
    switch (problem.name) {
      case "network":
        return "Aucune réponse. Vérifiez votre connexion.";
      case "session":
        return "Votre session a expiré.";
      case "limited":
        return `Trop de demandes depuis cette connexion. Nouvel essai à partir de ${format.time(problem.until)}.`;
      case "refused":
        return problem.status === 0 ? "Réponse illisible." : `Réponse inattendue\u00a0: erreur ${problem.status}.`;
    }
  },
  en: (format) => (problem) => {
    switch (problem.name) {
      case "network":
        return "No answer. Check your connection.";
      case "session":
        return "Your session has expired.";
      case "limited":
        return `Too many requests from this connection. It will try again from ${format.time(problem.until)}.`;
      case "refused":
        return problem.status === 0 ? "Unreadable answer." : `Unexpected answer: error ${problem.status}.`;
    }
  },
};
