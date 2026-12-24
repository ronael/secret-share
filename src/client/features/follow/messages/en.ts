import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { Format } from "../../../i18n/format";
import type { FollowMessages } from "./fr";

/** Following a secret you created, in English. */
export function followEn(f: Format): FollowMessages {
  const { limits } = projectConfig;
  return {
    checking: "Checking…",
    sent: { lead: "Your answer was sent.", soft: "You're all done." },
    waiting: {
      lead: "Not opened yet.",
      soft: "The link still works.",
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
    unreachable: { lead: "We can't check", soft: "right now.", retry: "Try again" },
    problem(problem) {
      switch (problem) {
        case "network":
          return "The server isn't responding. Check your connection, then try again.";
        case "server":
          return "The service is having a problem. Try again in a moment.";
        case "throttled":
          return "There's too much traffic from your connection. Try again in a minute.";
        case "blocked":
          return "The service blocked your connection. Try again in a moment, or from another one.";
        case "quota":
          return `The service has reached its daily limit. Come back ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "refused":
          return "The server doesn't recognize this status link. Nothing was erased.";
      }
    },
    keepLink: {
      title: "To come back here",
      body: "Keep this status link to yourself. It lets you erase the secret, but not read it.",
      copy: "Copy the status link",
      copied: "Copied",
      copiedAnnouncement: "Status link copied.",
      copyRefused: "Couldn't copy the link. It's selected below, so you can copy it yourself.",
    },
    withdraw: {
      title: "Sent to the wrong person?",
      body: "As long as nobody has opened the secret, you can erase it.",
      action: "Erase the secret",
      confirmTitle: "Erase it for good?",
      confirmBody: "Nobody will be able to open the link you sent.",
      confirm: "Yes, erase it",
      keep: "Keep it",
      busy: "Erasing…",
    },
    another: "Create another secret",
    end(phase) {
      if (phase.name === "damaged") {
        return {
          lead: "This link is damaged.",
          soft: "It may be incomplete.",
          body: "Copy your whole status link again, down to the last character, then open it.",
        };
      }
      switch (phase.reason) {
        case "opened":
        case "unreceived":
          return {
            lead: "Your secret was opened.",
            soft: "Its link no longer works.",
            body: "We don't know who opened it. Ask the person you sent it to if it was them. If it wasn't, change the password, or whatever you sent, right away.",
          };
        case "expired":
          return {
            lead: "Your secret expired",
            soft: "before it was opened.",
            body: "It was erased when its time ran out. If the person you sent it to still needs it, create a new link.",
          };
        case "attempts":
          return {
            lead: "Your secret was erased",
            soft: "before anyone read it.",
            body: `We erase a secret after ${limits.openAttempts}\u00a0wrong passphrases, or when someone reports it to us. Ask the person you sent it to if those attempts were theirs. If not, someone else has had the link.`,
          };
        case "withdrawn":
          return {
            lead: "The link no longer works.",
            soft: "Nobody opened it.",
            body: "We're erasing the secret. If someone tries the link, the page will tell them you withdrew it.",
          };
        case "unknown":
          return {
            lead: "There's no record left",
            soft: "of this secret.",
            body: `We keep a note of what happened to a secret, without its content, for ${f.duration(limits.tombstoneSeconds)}. This one was opened, expired or was erased longer ago than that.`,
          };
      }
    },
  };
}
