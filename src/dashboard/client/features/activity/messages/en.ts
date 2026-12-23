import { projectConfig } from "../../../../../project/config/index";
import { nextUtcDay } from "../../../../../shared/day";
import type { CheckLine } from "../../../core/check";
import type { BoardFormat } from "../../../i18n/format";
import { type ActivityCheck, DAYS_TO_COMPARE } from "../usecases/activity-checks";
import type { ActivityMessages } from "./fr";

const { daily } = projectConfig.limits;

type Problem = Extract<ActivityCheck, { state: "problem" }>;

export function activityEn(format: BoardFormat): ActivityMessages {
  const { count, size } = format;
  const many = (value: number, one: string, more: string) => `${count(value)}\u00a0${value === 1 ? one : more}`;
  const reset = () => format.time(nextUtcDay(Date.now()));

  function problem(found: Problem): Pick<CheckLine, "label" | "explain"> {
    if (found.name === "usage") {
      const { when } = found;
      if (found.kind === "attempts") {
        return {
          label: "Secrets destroyed after too many attempts",
          explain: `${count(found.destroyed)} ${when}. Someone may be trying to guess passphrases. The reported links you erase count here too.`,
        };
      }
      return {
        label: "Many more secrets than usual",
        explain: `${count(found.creations)} created ${when}, against ${count(Math.round(found.ordinary))} on an ordinary day. Someone may be talking about the site, or a script is using it.`,
      };
    }
    const files = found.budget === "bytes";
    if (found.when === "yesterday") {
      return {
        label: files ? "The file limit was reached yesterday" : "The daily limit was reached yesterday",
        explain: `${files ? "Files were refused" : "Creation was closed"} until midnight UTC. If it happens again, look for abuse, or raise the limit.`,
      };
    }
    if (found.kind === "reached") {
      return files
        ? { label: "The file limit is reached", explain: `Large files are refused until ${reset()}. Texts still go through.` }
        : { label: "The daily limit is reached", explain: `Creation is closed until ${reset()}. Links already sent still open.` };
    }
    return files
      ? { label: "The file limit is almost reached", explain: `${size(found.used)} received out of ${size(daily.bytes)}. Once the limit is reached, large files will be refused until ${reset()}.` }
      : { label: "The daily limit is almost reached", explain: `${count(found.used)} secrets created out of ${count(daily.creations)}. Once the limit is reached, creation will close until ${reset()}.` };
  }

  function check(asked: ActivityCheck): Pick<CheckLine, "label" | "detail" | "explain"> {
    if (asked.state === "problem") return problem(asked);
    if (asked.name === "budget") return { label: "Daily limit", detail: asked.state === "fine" ? `${format.percent(asked.share)} used` : undefined };
    if (asked.state === "fine") return { label: "Nothing unusual in the usage" };
    return { label: "Site usage", detail: asked.state === "later" ? `compared after ${DAYS_TO_COMPARE}\u00a0days` : undefined };
  }

  return {
    check,
    unavailable: "The figures did not arrive.",
    retry: "Try again",
    today: {
      title: "Today",
      created: (value) => (value === 1 ? "secret created" : "secrets created"),
      opened: (value) => many(value, "opened", "opened"),
      yesterday: (value) => `${many(value, "created", "created")} yesterday`,
      budgets: "Daily limits",
      creations: "Secrets",
      files: "Files",
      of: (used, limit) => `${used} of ${limit}`,
      reset: () => `The counters start again from zero at ${reset()}.`,
    },
    usage: {
      title: "Usage",
      period: "Length",
      days: (length) => `${length}\u00a0days`,
      choose: "What the chart shows",
      measures: { creations: "Secrets created", opened: "Secrets opened", bytes: "Files received" },
      chart: { creations: "Secrets created, day by day", opened: "Secrets opened, day by day", bytes: "File volume received, day by day" },
      short: { creations: "Created", opened: "Opened", bytes: "Files" },
      day: "Day",
      today: "today",
      unknown: "Not counted yet",
      comparison: (length, countsToday) => `Change from the ${length}\u00a0days before, today ${countsToday ? "included" : "left out"}.`,
      tooSoon: "Not enough days yet to show a change.",
      robot: "The daily check creates and opens one secret a day, counted here too.",
      empty: "Nothing to show yet. The figures will start with the first secret created.",
    },
    endings: {
      title: "What becomes of secrets",
      names: {
        opened: "Opened",
        expired: "Expired without being read",
        withdrawn: "Erased by the sender",
        attempts: "Destroyed after too many attempts",
      },
      total: (ended, length) => `${many(ended, "secret ended", "secrets ended")} in ${length}\u00a0days`,
    },
  };
}
