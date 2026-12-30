import { nextUtcDay } from "../../../../shared/day";
import type { Format } from "../../../i18n/format";
import type { ServiceStatus } from "../store";

/** Les textes du voyant, en français : la référence des autres langues. Quelques mots à chaque fois, qui se lisent d'un coup d'œil. */
export function serviceFr(f: Format) {
  /** L'heure où les compteurs du jour repartent de zéro. */
  const midnight = () => f.time(nextUtcDay(Date.now()));
  return {
    status(status: Exclude<ServiceStatus, "silent">): string {
      switch (status) {
        case "ready":
          return "Service disponible";
        case "limited":
          return `Envoi de fichiers limité jusqu'à ${midnight()}`;
        case "full":
          return `Envois suspendus jusqu'à ${midnight()}`;
        case "quota":
          return `Service indisponible jusqu'à ${midnight()}`;
        case "server":
          return "Service indisponible";
        case "network":
        case "blocked":
        case "throttled":
          return "État du service inconnu";
        case "checking":
          return "Vérification du service…";
      }
    },
  };
}

export type ServiceMessages = ReturnType<typeof serviceFr>;
