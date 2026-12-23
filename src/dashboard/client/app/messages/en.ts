import type { BoardFormat } from "../../i18n/format";
import type { Verdict } from "../verdict";
import type { AppMessages } from "./fr";

type Problem = Extract<Verdict, { name: "problem" }>;

export function appEn(format: BoardFormat): AppMessages {
  const REST = { fine: "The rest is fine.", pending: "The rest is still being checked.", unknown: "And not everything could be checked." } satisfies Record<Problem["rest"], string>;
  function rest(said: Problem): string {
    if (said.others === 0) return REST[said.rest];
    return said.others === 1 ? "One more point needs a look." : `${said.others}\u00a0more points need a look.`;
  }

  function verdict(said: Verdict, worst: string): { lead: string; soft: string } {
    switch (said.name) {
      case "checking":
        return { lead: "Checking.", soft: "One moment." };
      case "session":
        return { lead: "Your session has expired.", soft: "Sign in again to see the figures." };
      case "unreachable":
        return { lead: "Unable to check.", soft: "Nothing has answered yet." };
      case "problem":
        return { lead: `${worst}.`, soft: rest(said) };
      case "offline":
        return { lead: "Not online yet.", soft: "This board will fill up once the site is." };
      case "partial":
        return { lead: "Nothing wrong.", soft: "But not everything could be checked." };
      case "fine":
        return { lead: "All is well.", soft: "Nothing needs your attention." };
    }
  }

  return {
    title: "Dashboard",
    verdict,
    checks: "What is watched",
    states: { pending: "in progress", unknown: "no answer", later: "later", fine: "good", problem: "needs a look" },
    unanswered: "no answer",
    signIn: "Sign in again",
    updated: (at) => `Updated at ${format.time(at)}`,
    stale: (at) => `No answer since ${format.time(at)}`,
    refresh: { idle: "Refresh", busy: "Refreshing", done: "Up to date" },
    links: { label: "Shortcuts", site: "See the site", code: "Source code", cloudflare: "Cloudflare", signOut: "Sign out" },
    example: "Sample data",
  };
}
