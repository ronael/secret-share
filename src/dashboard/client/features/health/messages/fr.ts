import { projectConfig } from "../../../../../project/config/index";
import type { CheckLine, CheckState } from "../../../core/check";
import type { BoardFormat } from "../../../i18n/format";
import type { CheckedDay, HealthCheck } from "../usecases/health-checks";

type Problem = Extract<HealthCheck, { state: "problem" }>;
type Integrity = Exclude<Extract<HealthCheck, { name: "integrity" }>, Problem>;
type Words = Pick<CheckLine, "label" | "detail" | "explain"> & { readonly link?: string };

/** Ce qui peut échouer, en plus des fichiers : si la création est réservée, le contrôle n'essaie pas de secret, il regarde si elle l'est toujours. */
const TRIAL = projectConfig.creation === "public" ? "Un secret de test n'est pas passé" : "La page où l'on crée s'ouvre à tout le monde";

/** La santé du site et de son code. */
export function healthFr(format: BoardFormat) {
  const many = (value: number, one: string, more: string) => `${format.count(value)}\u00a0${value > 1 ? more : one}`;

  function site(state: CheckState): Words {
    if (state === "fine") return { label: "Le site répond" };
    return { label: "Le site", detail: state === "later" ? "à partir de la mise en ligne" : undefined };
  }

  function integrity(asked: Integrity): Words {
    if (asked.state === "fine") return { label: "Les fichiers servis sont ceux du code publié", detail: `contrôlé ${format.moment(asked.at)}` };
    if (asked.state !== "later") return { label: "Contrôle quotidien" };
    return { label: "Contrôle quotidien", detail: asked.online ? "premier passage d'ici demain" : "à partir de la mise en ligne" };
  }

  function tests(state: CheckState): Words {
    if (state === "fine") return { label: "Les tests du code passent" };
    return { label: "Tests du code", detail: state === "later" ? "jamais lancés" : undefined };
  }

  function problem(found: Problem): Words {
    if (found.name === "site") {
      return {
        label: "Le site ne répond pas",
        explain: found.status === null ? "Sa page d'accueil n'a rien renvoyé." : `Sa page d'accueil renvoie l'erreur ${found.status}.`,
        link: "Ouvrir le site",
      };
    }
    if (found.name === "tests") return { label: "Les tests du code échouent", explain: "Rien ne peut être mis en ligne tant qu'ils ne passent pas.", link: "Lire le rapport" };
    if (found.name === "contact") {
      return {
        label: "L'adresse où signaler une faille va expirer",
        explain: `Le fichier security.txt n'est valable que jusqu'au ${format.date(found.expires)}. Repoussez sa date dans la configuration, puis remettez le site en ligne.`,
      };
    }
    if (found.kind === "failed") {
      return {
        label: "Le contrôle quotidien a échoué",
        explain: `C'était ${format.moment(found.at)}. ${TRIAL}, ou les fichiers servis ne sont pas ceux du code publié\u00a0: n'utilisez plus le site avant de savoir pourquoi.`,
        link: "Lire le rapport",
      };
    }
    const last = found.at === null ? "Aucun passage depuis la mise en ligne" : `Dernier passage\u00a0: ${format.moment(found.at)}`;
    return {
      label: "Le contrôle quotidien n'a plus lieu",
      explain: `${last}. GitHub l'arrête de lui-même quand le code ne change pas pendant 60\u00a0jours.`,
      link: "Voir les passages",
    };
  }

  function check(asked: HealthCheck): Words {
    if (asked.state === "problem") return problem(asked);
    if (asked.name === "integrity") return integrity(asked);
    return asked.name === "site" ? site(asked.state) : tests(asked.state);
  }

  return {
    check,
    title: "Le site et son code",
    unavailable: "Rien reçu de GitHub.",
    retry: "Réessayer",
    strip: {
      label: "Contrôle quotidien, jour par jour",
      title: "Contrôle quotidien",
      explain: "Chaque jour, GitHub reconstruit le site à partir du code publié et le compare à ce qui est servi.",
      states: { passed: "Contrôle réussi", failed: "Contrôle en échec", absent: "Aucun contrôle", before: "Rien à contrôler" } satisfies Record<CheckedDay["state"], string>,
      to: "aujourd'hui",
      /** Ce que dit la frise, en mots : ce qui a échoué ou manqué d'abord. */
      summary({ passed, failed, absent }: { passed: number; failed: number; absent: number }): string {
        if (passed + failed + absent === 0) return "Il commencera après la mise en ligne.";
        const parts = [
          failed > 0 ? many(failed, "échec", "échecs") : null,
          absent > 0 ? many(absent, "jour sans contrôle", "jours sans contrôle") : null,
          many(passed, "réussi", "réussis"),
        ];
        return parts.filter((part) => part !== null).join(", ");
      },
    },
    version: { title: "En ligne", none: "Rien pour l'instant", since: (at: number) => `depuis le ${format.shortDate(at)}` },
    waiting: { title: "Reste à mettre en ligne", none: "Rien, tout y est", count: (value: number) => many(value, "modification", "modifications") },
    tests: { title: "Tests du code", passed: "Réussis", failed: "En échec", never: "Jamais lancés" },
  };
}

export type HealthMessages = ReturnType<typeof healthFr>;
