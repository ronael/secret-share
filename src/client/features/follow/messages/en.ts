import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { Format } from "../../../i18n/format";
import type { FollowMessages } from "./fr";

/** Following a secret you created, in English. */
export function followEn(f: Format): FollowMessages {
  const { limits } = projectConfig;
  return {
    checking: "Checking…",
    sent: { lead: "It is sent.", soft: "Nothing else to do." },
    waiting: {
      lead: "Not opened yet.",
      soft: "It is still waiting.",
      label(info) {
        if (info.kind === "text") return "Encrypted text";
        return info.approxBytes < 1_000_000 ? "Encrypted file" : `Encrypted file, about ${f.size(info.approxBytes)}`;
      },
      expires: (deadline) => `Expires ${deadline}`,
      checked: (when) => `Checked ${when}.`,
      lastChecked: (when) => `Last checked ${when}.`,
      again: "Check again",
      still: "Still not opened",
    },
    unreachable: { lead: "Could not check.", soft: "For now.", retry: "Try again" },
    problem(problem) {
      switch (problem) {
        case "network":
          return "The server is not responding. Check your connection, then try again.";
        case "server":
          return "The service is having a problem. Try again in a moment.";
        case "throttled":
          return "Too many requests at once from this connection. Try again in a minute.";
        case "blocked":
          return "The service refused this request. Try again in a moment, or from another connection.";
        case "quota":
          return `The service has reached its daily limit. Come back ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "refused":
          return "The server does not recognize this status link: nothing was erased.";
      }
    },
    keepLink: {
      title: "To come back here",
      body: "Keep this status link to yourself: it can erase the secret, not read it.",
      copy: "Copy the status link",
      copied: "Copied",
      copiedAnnouncement: "Status link copied.",
      copyRefused: "Your browser refused to copy. The link is selected below: copy it by hand.",
    },
    withdraw: {
      title: "Sent to the wrong person?",
      body: "As long as nobody has opened the secret, you can erase it.",
      action: "Erase the secret",
      confirmTitle: "Erase it for good?",
      confirmBody: "The link you sent will no longer open, for anyone.",
      confirm: "Yes, erase it",
      keep: "Keep it",
      busy: "Erasing…",
    },
    another: "Create another secret",
    end(phase) {
      if (phase.name === "damaged") {
        return {
          lead: "This link is damaged.",
          soft: "It was copied wrong.",
          body: "Copy your whole status link again, down to the last character, then open it.",
        };
      }
      switch (phase.reason) {
        case "opened":
        case "unreceived":
          return {
            lead: "Your secret was opened.",
            soft: "Its link no longer works.",
            body: "The service does not know by whom. Ask the person you sent it to whether it was them. If not, someone else read it: change what it contained right away, a password for example.",
          };
        case "expired":
          return {
            lead: "Your secret has expired.",
            soft: "Nobody opened it.",
            body: "It was erased when its time ran out. If the person you sent it to still needs it, create a new link.",
          };
        case "attempts":
          return {
            lead: "Your secret was erased.",
            soft: "Too many attempts.",
            body: `After ${limits.openAttempts}\u00a0failed attempts, it is erased as a precaution, without being read. Ask the person you sent it to whether those attempts were theirs. If not, someone else has had the link.`,
          };
        case "withdrawn":
          return {
            lead: "The link no longer works.",
            soft: "Nobody opened it.",
            body: "The server erases the secret. If someone tries the link, the page tells them that you withdrew it.",
          };
        case "unknown":
          return {
            lead: "No trace is left.",
            soft: "Too much time has passed.",
            body: `The service forgets a secret ${f.duration(limits.tombstoneSeconds)} after it ends. This one was opened, expired or was erased longer ago than that.`,
          };
      }
    },
  };
}
