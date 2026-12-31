import { projectConfig } from "../../../../../project/config/index";
import { failedActions, type Failures, TOR_COUNTRY, UNKNOWN_COUNTRY } from "../../../../../shared/daily-totals";
import { nextUtcDay, utcDay } from "../../../../../shared/day";
import type { CheckLine } from "../../../core/check";
import type { BoardFormat } from "../../../i18n/format";
import { type ActivityCheck, type Budget, DAYS_TO_COMPARE } from "../usecases/activity-checks";
import type { TestCount } from "../usecases/visitors";
import type { ActivityMessages } from "./fr";

const { calls, daily, countedFailures } = projectConfig.limits;
const longestPause = Math.max(...calls.pauses.map(({ seconds }) => seconds));

const ELSEWHERE: Readonly<Record<string, string>> = { [TOR_COUNTRY]: "Tor network", [UNKNOWN_COUNTRY]: "Unknown country" };

type FailureCheck = Extract<ActivityCheck, { name: "failures" }>;
type Problem = Extract<ActivityCheck, { state: "problem" }>;
type BudgetProblem = Extract<Problem, { name: "budget" }>;
type Words = Pick<CheckLine, "label" | "detail" | "explain"> & { readonly link?: string };

export function activityEn(format: BoardFormat): ActivityMessages {
  const { count, size } = format;
  const many = (value: number, one: string, more: string) => `${count(value)}\u00a0${value === 1 ? one : more}`;
  const requests = (asked: number) => many(asked, "request", "requests");

  function tests({ creations, requests: asked }: TestCount): string {
    if (asked === 0) return many(creations, "test secret", "test secrets");
    const askedForTests = many(asked, "test request", "test requests");
    return creations === 0 ? askedForTests : `${many(creations, "test secret", "test secrets")} and ${askedForTests}`;
  }

  const reset = () => format.time(nextUtcDay(Date.now()));

  function taken(called: number): string {
    const share = called / calls.perDay;
    return share < 0.01 ? `under ${format.percent(0.01)}` : `about ${format.percent(share)}`;
  }

  function wanted({ create, open, download, other }: Failures): string {
    const named = [
      create > 0 ? many(create, "creation", "creations") : null,
      open > 0 ? many(open, "opening", "openings") : null,
      download > 0 ? many(download, "download", "downloads") : null,
    ].filter((part) => part !== null);
    if (other === 0) return format.list(named);
    if (named.length > 0) return format.list([...named, many(other, "other action", "other actions")]);
    return `${many(other, "action", "actions")} (checking on a link, erasing it or showing a page)`;
  }

  function failure(asked: FailureCheck): Words {
    if (asked.state === "fine") return { label: "No errors today" };
    if (!("failures" in asked)) return { label: "Service errors", detail: asked.state === "later" ? "not counted yet" : undefined };
    const failed = failedActions(asked.failures);
    const have = failed === 1 ? "has" : "have";
    const since = asked.when === "today" ? `${have} failed since ${format.time(Date.parse(utcDay(Date.now())))}` : "failed yesterday";
    const what = `${failed >= countedFailures ? "At least " : ""}${wanted(asked.failures)} ${since}.`;
    const where = `The time and type of each error can be read at Cloudflare: service ${projectConfig.id.replace("-", "-\u2060")}, Observability tab.`;
    const link = "Open Cloudflare";
    if (asked.state === "notice") {
      const label = failed === 1 ? "One error today" : `${count(failed)}\u00a0errors today`;
      return { label, explain: `${what} It is probably a passing hiccup, unless it keeps happening. ${where}`, link };
    }
    return { label: `The service returned errors ${asked.when}`, explain: `${what} ${where}`, link };
  }

  function spentBudget({ budget, kind, used, when }: BudgetProblem): Words {
    const limit = ({ creations: "The daily limit", bytes: "The file limit", calls: "The Cloudflare limit" } satisfies Record<Budget, string>)[budget];
    if (when === "yesterday") {
      const closed = budget === "bytes" ? "Files were refused" : "Creation was closed";
      const remedy = budget === "calls" ? "get Cloudflare's paid plan, then raise the limit" : "raise the limit";
      return { label: `${limit} was reached yesterday`, explain: `${closed} until midnight UTC. If it happens again, look for abuse, or ${remedy}.` };
    }
    const until = `until ${reset()}`;
    if (kind === "reached") {
      const explain = {
        creations: `Creation is closed ${until}. Links already sent still open.`,
        bytes: `Large files are refused ${until}. Texts still go through.`,
        calls: `Creation is closed ${until}. The requests that are left are for opening links already sent.`,
      } satisfies Record<Budget, string>;
      return { label: `${limit} is reached`, explain: explain[budget] };
    }
    const explain = {
      creations: `${count(used)} secrets and requests out of ${count(daily.creations)}. Once the limit is reached, creation will close ${until}.`,
      bytes: `${size(used)} received out of ${size(daily.bytes)}. Once the limit is reached, large files will be refused ${until}.`,
      calls: `The service has already used ${taken(used)} of the ${count(calls.perDay)}\u00a0requests Cloudflare allows per day. At ${format.percent(calls.closesAt)}, creation will close ${until}, so that links already sent can still be opened.`,
    } satisfies Record<Budget, string>;
    return { label: `${limit} is almost reached`, explain: explain[budget] };
  }

  function problem(found: Problem): Words {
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
        explain: `${count(found.creations)} created ${when}, tests included, against ${count(Math.round(found.ordinary))} on an ordinary day. Someone may be talking about the site, or a script is using it.`,
      };
    }
    return spentBudget(found);
  }

  function check(asked: ActivityCheck): Words {
    if (asked.name === "failures") return failure(asked);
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
      created: (value, mixed) => `${value === 1 ? "secret created" : "secrets created"}${mixed ? "" : " by visitors"}`,
      opened: (value) => many(value, "opened", "opened"),
      requests,
      yesterday: (value, mixed) => `${many(value, "created", "created")} yesterday${mixed ? ", tests included" : ""}`,
      tests: (counted) => `Not counting ${tests(counted)}.`,
      mixed: "Test secrets included.",
      budgets: "Daily limits",
      creations: "Secrets and requests",
      files: "Files",
      calls: "Cloudflare requests",
      taken,
      of: (used, limit) => `${used} of ${limit}`,
      slowed: () =>
        `There are a lot of requests today. So that some are left until ${reset()}, the answer to a secret request can take up to ${format.duration(longestPause)} longer than usual to show up.`,
      reset: () => `Test secrets included. Back to zero at ${reset()}.`,
    },
    usage: {
      title: "Usage",
      period: "Length",
      days: (length) => `${length}\u00a0days`,
      choose: "What the chart shows",
      measures: { creations: "Secrets created", opened: "Secrets opened", bytes: "Files received" },
      chart: { creations: "Secrets created, day by day", opened: "Secrets opened, day by day", bytes: "File volume received, day by day" },
      short: { creations: "Created", opened: "Opened", bytes: "Files" },
      requests: {
        short: "Requests",
        said: requests,
        period: (asked, length) => `${many(asked, "secret request", "secret requests")} in ${length}\u00a0days, counted separately from the secrets created.`,
      },
      tests: {
        short: "Tests",
        mixed: "included",
        said: tests,
        saidMixed: "test secrets included",
        period: (counted) => `These figures leave out ${tests(counted)}. The daily check, for instance, creates a text and a file every day, then opens them.`,
        until: (day) => (day === utcDay(Date.now()) ? "For today still, test secrets are counted with the others." : `Until ${format.day(day)}, test secrets were counted with the others.`),
      },
      failures: {
        short: "Errors",
        count: (failed) => `${failed >= countedFailures ? "at least " : ""}${count(failed)}`,
        said: (failed) => many(failed, "error", "errors"),
        period(total, worst, length) {
          const all = `${worst.failed >= countedFailures ? "At least " : ""}${many(total, "error", "errors")} in ${length}\u00a0days`;
          const when = worst.day === utcDay(Date.now()) ? "today" : `on ${format.day(worst.day)}`;
          if (worst.failed === total) return `${all}, ${when}.`;
          return worst.failed > 1 ? `${all}, ${count(worst.failed)} of them ${when}.` : `${all}.`;
        },
      },
      day: "Day",
      today: "today",
      unknown: "Not counted yet",
      comparison: (length, countsToday) => `Change from the ${length}\u00a0days before, today ${countsToday ? "included" : "left out"}.`,
      tooSoon: "Not enough days yet to show a change.",
      empty: "Nothing to show yet. The figures will start with the first secret created.",
    },
    origins: {
      title: "Where secrets come from",
      country: (code) => ELSEWHERE[code] ?? format.country(code),
      others: (countries) => many(countries, "other country", "other countries"),
      total(created, length, since) {
        const some = many(created, "secret or request", "secrets and requests");
        if (since === null) return created === 0 ? `No visitor has created a secret or a request in ${length}\u00a0days.` : `${some} in ${length}\u00a0days`;
        const counting = `The site has been counting countries since ${since === utcDay(Date.now()) ? "today" : format.day(since)}`;
        return created === 0 ? `${counting}: no secret or request from a visitor yet.` : `${some}. ${counting}.`;
      },
      note: "The site recognizes no one: your own secrets count too, and a VPN changes the country.",
      visits: "See the visits at Cloudflare, under Visitors",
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
