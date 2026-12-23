import { projectConfig } from "../../../../../project/config/index";
import type { CheckState } from "../../../core/check";
import type { BoardFormat } from "../../../i18n/format";
import type { HealthCheck } from "../usecases/health-checks";
import type { HealthMessages } from "./fr";

type Problem = Extract<HealthCheck, { state: "problem" }>;
type Integrity = Exclude<Extract<HealthCheck, { name: "integrity" }>, Problem>;
type Words = ReturnType<HealthMessages["check"]>;

const TRIAL = projectConfig.creation === "public" ? "A test secret did not get through" : "The page for creating secrets opens to everyone";

export function healthEn(format: BoardFormat): HealthMessages {
  const many = (value: number, one: string, more: string) => `${format.count(value)}\u00a0${value === 1 ? one : more}`;

  function site(state: CheckState): Words {
    if (state === "fine") return { label: "The site answers" };
    return { label: "The site", detail: state === "later" ? "once online" : undefined };
  }

  function integrity(asked: Integrity): Words {
    if (asked.state === "fine") return { label: "The files served are those of the published code", detail: `checked ${format.moment(asked.at)}` };
    if (asked.state !== "later") return { label: "Daily check" };
    return { label: "Daily check", detail: asked.online ? "first run by tomorrow" : "once online" };
  }

  function tests(state: CheckState): Words {
    if (state === "fine") return { label: "The code's tests pass" };
    return { label: "The code's tests", detail: state === "later" ? "never run" : undefined };
  }

  function problem(found: Problem): Words {
    if (found.name === "site") {
      return {
        label: "The site does not answer",
        explain: found.status === null ? "Its home page sent nothing back." : `Its home page returns error ${found.status}.`,
        link: "Open the site",
      };
    }
    if (found.name === "tests") return { label: "The code's tests are failing", explain: "Nothing can go online until they pass.", link: "Read the report" };
    if (found.name === "contact") {
      return {
        label: "The address for reporting flaws is about to expire",
        explain: `The security.txt file is only valid until ${format.date(found.expires)}. Push its date back in the configuration, then deploy the site again.`,
      };
    }
    if (found.kind === "failed") {
      return {
        label: "The daily check failed",
        explain: `That was ${format.moment(found.at)}. ${TRIAL}, or the files served are not those of the published code: stop using the site until you know why.`,
        link: "Read the report",
      };
    }
    const last = found.at === null ? "It has not run since the site went online" : `Last run: ${format.moment(found.at)}`;
    return {
      label: "The daily check no longer runs",
      explain: `${last}. GitHub stops it by itself when the code has not changed for 60\u00a0days.`,
      link: "See the runs",
    };
  }

  function check(asked: HealthCheck): Words {
    if (asked.state === "problem") return problem(asked);
    if (asked.name === "integrity") return integrity(asked);
    return asked.name === "site" ? site(asked.state) : tests(asked.state);
  }

  return {
    check,
    title: "The site and its code",
    unavailable: "Nothing received from GitHub.",
    retry: "Try again",
    strip: {
      label: "Daily check, day by day",
      title: "Daily check",
      explain: "Every day, GitHub rebuilds the site from the published code and compares it with what is served.",
      states: { passed: "Check passed", failed: "Check failed", absent: "No check", before: "Nothing to check" },
      to: "today",
      summary({ passed, failed, absent }) {
        if (passed + failed + absent === 0) return "It will start once the site is online.";
        const parts = [
          failed > 0 ? many(failed, "failed", "failed") : null,
          absent > 0 ? many(absent, "day without a check", "days without a check") : null,
          many(passed, "passed", "passed"),
        ];
        return parts.filter((part) => part !== null).join(", ");
      },
    },
    version: { title: "Online", none: "Nothing yet", since: (at) => `since ${format.shortDate(at)}` },
    waiting: { title: "Still to deploy", none: "Nothing, it is all online", count: (value) => many(value, "change", "changes") },
    tests: { title: "The code's tests", passed: "Passing", failed: "Failing", never: "Never run" },
  };
}
