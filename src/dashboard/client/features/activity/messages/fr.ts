import { projectConfig } from "../../../../../project/config/index";
import { type Ending, failedActions, type Failures, TOR_COUNTRY, UNKNOWN_COUNTRY } from "../../../../../shared/daily-totals";
import { nextUtcDay, utcDay } from "../../../../../shared/day";
import type { CheckLine } from "../../../core/check";
import type { BoardFormat } from "../../../i18n/format";
import type { Measure } from "../choices";
import { type ActivityCheck, DAYS_TO_COMPARE } from "../usecases/activity-checks";
import type { TestCount } from "../usecases/visitors";

const { daily, countedFailures } = projectConfig.limits;

/** Ce qui n'est pas un pays. */
const ELSEWHERE: Readonly<Record<string, string>> = { [TOR_COUNTRY]: "Réseau Tor", [UNKNOWN_COUNTRY]: "Pays inconnu" };

type FailureCheck = Extract<ActivityCheck, { name: "failures" }>;
type Problem = Extract<ActivityCheck, { state: "problem" }>;
type Words = Pick<CheckLine, "label" | "detail" | "explain"> & { readonly link?: string };

/** L'usage du service. Une espace insécable lie chaque nombre à son unité, et chaque deux-points à son mot. */
export function activityFr(format: BoardFormat) {
  const { count, size } = format;
  const many = (value: number, one: string, more: string) => `${count(value)}\u00a0${value > 1 ? more : one}`;
  const requests = (asked: number) => many(asked, "demande", "demandes");
  /** Ce que créent les contrôles automatiques : « 14 secrets et 2 demandes de test ». */
  function tests({ creations, requests: asked }: TestCount): string {
    if (asked === 0) return many(creations, "secret de test", "secrets de test");
    return creations === 0 ? `${requests(asked)} de test` : `${many(creations, "secret", "secrets")} et ${requests(asked)} de test`;
  }
  const reset = () => format.time(nextUtcDay(Date.now()));
  // Le pluriel commence à deux : « 1 % utilisé », « 2 % utilisés ».
  const spent = (share: number) => `${format.percent(share)} ${Math.round(share * 100) > 1 ? "utilisés" : "utilisé"}`;
  /**
   * Ce que voulaient faire les visiteurs : « 8 créations, 3 ouvertures et 1 téléchargement ». Le reste
   * est une « action » : sur ce tableau, une « demande » est celle d'un secret.
   */
  function wanted({ create, open, download, other }: Failures): string {
    const named = [
      create > 0 ? many(create, "création", "créations") : null,
      open > 0 ? many(open, "ouverture", "ouvertures") : null,
      download > 0 ? many(download, "téléchargement", "téléchargements") : null,
    ].filter((part) => part !== null);
    if (other === 0) return format.list(named);
    if (named.length > 0) return format.list([...named, many(other, "autre action", "autres actions")]);
    return `${many(other, "action", "actions")} (voir où en est un lien, l'effacer ou afficher une page)`;
  }

  function failure(asked: FailureCheck): Words {
    if (asked.state === "fine") return { label: "Aucune erreur aujourd'hui" };
    if (!("failures" in asked)) return { label: "Erreurs du service", detail: asked.state === "later" ? "pas encore comptées" : undefined };
    const failed = failedActions(asked.failures);
    const since = asked.when === "today" ? `depuis ${format.time(Date.parse(utcDay(Date.now())))}` : "hier";
    const what = `${failed >= countedFailures ? "Au moins " : ""}${wanted(asked.failures)} ${failed > 1 ? "ont" : "a"} échoué ${since}.`;
    const where = `L'heure et le type de chaque erreur se lisent chez Cloudflare\u00a0: service ${projectConfig.id.replace("-", "-\u2060")}, onglet Observability.`;
    const link = "Ouvrir Cloudflare";
    if (asked.state === "notice") {
      const label = failed > 1 ? `${count(failed)}\u00a0erreurs aujourd'hui` : "Une erreur aujourd'hui";
      return { label, explain: `${what} C'est sans doute passager, sauf si cela se répète. ${where}`, link };
    }
    // Au passé, même aujourd'hui : le compte du jour ne sait pas si les erreurs durent encore.
    return { label: `Le service a renvoyé des erreurs ${asked.when === "today" ? "aujourd'hui" : "hier"}`, explain: `${what} ${where}`, link };
  }

  function problem(found: Problem): Words {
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
        explain: `${many(found.creations, "créé", "créés")} ${when}, tests compris, contre ${count(Math.round(found.ordinary))} un jour ordinaire. On parle peut-être du site quelque part, ou un script s'en sert.`,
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
      : { label: "La limite du jour est presque atteinte", explain: `${count(found.used)} secrets et demandes sur ${count(daily.creations)}. Une fois la limite atteinte, la création fermera jusqu'à ${reset()}.` };
  }

  function check(asked: ActivityCheck): Words {
    if (asked.name === "failures") return failure(asked);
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
      /** `mixed` : ce nombre contient des secrets de test, que le service ne distinguait pas encore. */
      created: (value: number, mixed: boolean) => `${value > 1 ? "secrets créés" : "secret créé"}${mixed ? "" : " par des visiteurs"}`,
      opened: (value: number) => many(value, "ouvert", "ouverts"),
      requests,
      yesterday: (value: number, mixed: boolean) => `${many(value, "créé", "créés")} hier${mixed ? ", tests compris" : ""}`,
      tests: (counted: TestCount) => `Sans compter ${tests(counted)}.`,
      mixed: "Secrets de test compris.",
      budgets: "Limites du jour",
      creations: "Secrets et demandes",
      files: "Fichiers",
      of: (used: string, limit: string) => `${used} sur ${limit}`,
      reset: () => `Secrets de test compris. Remise à zéro à ${reset()}.`,
    },
    usage: {
      title: "L'usage",
      period: "Durée",
      days: (length: number) => `${length}\u00a0jours`,
      choose: "Ce que montre le graphique",
      measures: { creations: "Secrets créés", opened: "Secrets ouverts", bytes: "Fichiers reçus" } satisfies Record<Measure, string>,
      chart: { creations: "Secrets créés, jour par jour", opened: "Secrets ouverts, jour par jour", bytes: "Volume de fichiers reçu, jour par jour" } satisfies Record<Measure, string>,
      short: { creations: "Créés", opened: "Ouverts", bytes: "Fichiers" } satisfies Record<Measure, string>,
      requests: {
        short: "Demandes",
        said: requests,
        /** Celles de toute la période, que le graphique ne montre pas. */
        period: (asked: number, length: number) =>
          `${many(asked, "demande de secret", "demandes de secret")} en ${length}\u00a0jours, ${asked > 1 ? "comptées" : "comptée"} à part des secrets créés.`,
      },
      tests: {
        short: "Tests",
        /** Le nombre des secrets de test, un jour où ils se mêlaient aux autres. */
        mixed: "compris",
        said: tests,
        saidMixed: "secrets de test compris",
        /** Ceux de toute la période, que le graphique ne montre pas. */
        period: (counted: TestCount) =>
          `Ces chiffres laissent de côté ${tests(counted)}. Le contrôle quotidien, par exemple, crée un texte et un fichier chaque jour, puis les ouvre.`,
        until: (day: string) =>
          day === utcDay(Date.now()) ? "Aujourd'hui encore, les secrets de test sont comptés avec les autres." : `Jusqu'au ${format.day(day)}, les secrets de test étaient comptés avec les autres.`,
      },
      failures: {
        short: "Erreurs",
        count: (failed: number) => `${failed >= countedFailures ? "au moins " : ""}${count(failed)}`,
        said: (failed: number) => many(failed, "erreur", "erreurs"),
        /** Celles de toute la période, et son pire jour. */
        period(total: number, worst: { readonly day: string; readonly failed: number }, length: number): string {
          const all = `${worst.failed >= countedFailures ? "Au moins " : ""}${many(total, "erreur", "erreurs")} en ${length}\u00a0jours`;
          const when = worst.day === utcDay(Date.now()) ? "aujourd'hui" : `le ${format.day(worst.day)}`;
          if (worst.failed === total) return `${all}, ${when}.`;
          return worst.failed > 1 ? `${all}, dont ${count(worst.failed)} ${when}.` : `${all}.`;
        },
      },
      day: "Jour",
      today: "auj.",
      unknown: "Pas encore compté",
      comparison: (length: number, countsToday: boolean) => `Évolution par rapport aux ${length}\u00a0jours d'avant, aujourd'hui ${countsToday ? "compris" : "non compris"}.`,
      tooSoon: "Pas encore assez de jours pour montrer une évolution.",
      empty: "Rien à montrer pour l'instant. Les chiffres commenceront au premier secret créé.",
    },
    origins: {
      title: "D'où viennent les secrets",
      country: (code: string) => ELSEWHERE[code] ?? format.country(code),
      others: (countries: number) => many(countries, "autre pays", "autres pays"),
      /** Ce qui n'est pas un secret de test, sur toute la période ou depuis le jour où le site compte les pays. */
      total(created: number, length: number, since: string | null): string {
        const some = many(created, "secret ou demande", "secrets et demandes");
        if (since === null) return created === 0 ? `Aucun visiteur n'a créé de secret ni de demande en ${length}\u00a0jours.` : `${some} en ${length}\u00a0jours`;
        const start = since === utcDay(Date.now()) ? "aujourd'hui" : `le ${format.day(since)}`;
        const counting = `Le site compte les pays depuis ${start}`;
        return created === 0 ? `${counting}\u00a0: aucun secret ni demande de visiteur pour l'instant.` : `${some}. ${counting}.`;
      },
      note: "Le site ne reconnaît personne\u00a0: vos propres secrets comptent aussi, et un VPN change le pays.",
      visits: "Voir les visites chez Cloudflare, onglet Visitors",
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
