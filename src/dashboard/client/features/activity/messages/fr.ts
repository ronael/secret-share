import { projectConfig } from "../../../../../project/config/index";
import type { Ending } from "../../../../../shared/daily-totals";
import { nextUtcDay } from "../../../../../shared/day";
import type { CheckLine } from "../../../core/check";
import type { BoardFormat } from "../../../i18n/format";
import type { Measure } from "../choices";
import { type ActivityCheck, DAYS_TO_COMPARE } from "../usecases/activity-checks";

const { daily } = projectConfig.limits;

type Problem = Extract<ActivityCheck, { state: "problem" }>;

/** L'usage du service. Une espace insécable lie chaque nombre à son unité, et chaque deux-points à son mot. */
export function activityFr(format: BoardFormat) {
  const { count, size } = format;
  const many = (value: number, one: string, more: string) => `${count(value)}\u00a0${value > 1 ? more : one}`;
  const reset = () => format.time(nextUtcDay(Date.now()));
  // Le pluriel commence à deux : « 1 % utilisé », « 2 % utilisés ».
  const spent = (share: number) => `${format.percent(share)} ${Math.round(share * 100) > 1 ? "utilisés" : "utilisé"}`;

  function problem(found: Problem): Pick<CheckLine, "label" | "explain"> {
    if (found.name === "usage") {
      const when = found.when === "today" ? "aujourd'hui" : "hier";
      if (found.kind === "attempts") {
        return {
          label: "Des secrets détruits après trop d'essais",
          explain: `${count(found.destroyed)} ${when}. Quelqu'un essaie peut-être de deviner des phrases de passe. Les liens signalés que vous effacez comptent aussi.`,
        };
      }
      return {
        label: "Beaucoup plus de secrets que d'habitude",
        explain: `${many(found.creations, "créé", "créés")} ${when}, contre ${count(Math.round(found.ordinary))} un jour ordinaire. On parle peut-être du site quelque part, ou un script s'en sert.`,
      };
    }
    const files = found.budget === "bytes";
    if (found.when === "yesterday") {
      return {
        label: files ? "La limite de fichiers a été atteinte hier" : "La limite du jour a été atteinte hier",
        explain: `${files ? "Des fichiers ont été refusés" : "La création a été fermée"} jusqu'à minuit UTC. Si cela se répète, cherchez un abus, ou relevez la limite.`,
      };
    }
    if (found.kind === "reached") {
      return files
        ? { label: "La limite de fichiers est atteinte", explain: `Les gros fichiers sont refusés jusqu'à ${reset()}. Les textes passent encore.` }
        : { label: "La limite du jour est atteinte", explain: `La création est fermée jusqu'à ${reset()}. Les liens déjà envoyés s'ouvrent toujours.` };
    }
    return files
      ? { label: "La limite de fichiers est presque atteinte", explain: `${size(found.used)} reçus sur ${size(daily.bytes)}. Une fois la limite atteinte, les gros fichiers seront refusés jusqu'à ${reset()}.` }
      : { label: "La limite du jour est presque atteinte", explain: `${count(found.used)} secrets créés sur ${count(daily.creations)}. Une fois la limite atteinte, la création fermera jusqu'à ${reset()}.` };
  }

  function check(asked: ActivityCheck): Pick<CheckLine, "label" | "detail" | "explain"> {
    if (asked.state === "problem") return problem(asked);
    if (asked.name === "budget") return { label: "Limite du jour", detail: asked.state === "fine" ? spent(asked.share) : undefined };
    if (asked.state === "fine") return { label: "Rien d'inhabituel dans l'usage" };
    return { label: "Usage du site", detail: asked.state === "later" ? `à comparer après ${DAYS_TO_COMPARE}\u00a0jours` : undefined };
  }

  return {
    check,
    unavailable: "Les chiffres ne sont pas arrivés.",
    retry: "Réessayer",
    today: {
      title: "Aujourd'hui",
      created: (value: number): string => (value > 1 ? "secrets créés" : "secret créé"),
      opened: (value: number) => many(value, "ouvert", "ouverts"),
      yesterday: (value: number) => `${many(value, "créé", "créés")} hier`,
      budgets: "Limites du jour",
      creations: "Secrets",
      files: "Fichiers",
      of: (used: string, limit: string) => `${used} sur ${limit}`,
      reset: () => `Les compteurs repartent de zéro à ${reset()}.`,
    },
    usage: {
      title: "L'usage",
      period: "Durée",
      days: (length: number) => `${length}\u00a0jours`,
      choose: "Ce que montre le graphique",
      measures: { creations: "Secrets créés", opened: "Secrets ouverts", bytes: "Fichiers reçus" } satisfies Record<Measure, string>,
      chart: { creations: "Secrets créés, jour par jour", opened: "Secrets ouverts, jour par jour", bytes: "Volume de fichiers reçu, jour par jour" } satisfies Record<Measure, string>,
      short: { creations: "Créés", opened: "Ouverts", bytes: "Fichiers" } satisfies Record<Measure, string>,
      day: "Jour",
      today: "auj.",
      unknown: "Pas encore compté",
      comparison: (length: number, countsToday: boolean) => `Évolution par rapport aux ${length}\u00a0jours d'avant, aujourd'hui ${countsToday ? "compris" : "non compris"}.`,
      tooSoon: "Pas encore assez de jours pour montrer une évolution.",
      robot: "Le contrôle quotidien crée et ouvre un secret par jour, compté lui aussi.",
      empty: "Rien à montrer pour l'instant. Les chiffres commenceront au premier secret créé.",
    },
    endings: {
      title: "Ce que deviennent les secrets",
      names: {
        opened: "Ouverts",
        expired: "Expirés sans être lus",
        withdrawn: "Effacés par l'expéditeur",
        attempts: "Détruits après trop d'essais",
      } satisfies Record<Ending, string>,
      total: (ended: number, length: number) => `${many(ended, "secret terminé", "secrets terminés")} en ${length}\u00a0jours`,
    },
  };
}

export type ActivityMessages = ReturnType<typeof activityFr>;
