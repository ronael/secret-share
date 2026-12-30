import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { Format } from "../../../i18n/format";
import type { FollowMessages } from "./fr";

/** Following a secret you sent, in English. */
export function followEn(f: Format): FollowMessages {
  const { limits } = projectConfig;
  return {
    checking: "Checking…",
    sent: { lead: "Your answer was sent.", soft: "You're all done." },
    waiting: {
      lead: "Not opened yet.",
      soft: "The secret is still waiting.",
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
          return "This site has had too many visits from your internet connection in a short time. Wait a minute, then try again.";
        case "blocked":
          return "This site is blocking visits from your internet connection, to protect itself from abuse. Try again later, or from a different connection.";
        case "quota":
          return `The service has had too many visits today. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "refused":
          return "The server doesn't recognize this status link. Nothing was erased.";
      }
    },
    keepLink: {
      title: "To come back here",
      body: "To see later whether the secret was opened, or to erase it, keep this status link. Don't give it to anyone.",
      copy: "Copy the status link",
      copied: "Copied",
      copiedAnnouncement: "Status link copied.",
      copyRefused: "Couldn't copy the link. It's shown below, already selected. To copy it, press and hold it, or press Ctrl\u00a0+\u00a0C (Command\u00a0+\u00a0C on a Mac).",
    },
    withdraw: {
      title: "Sent to the wrong person?",
      body: "As long as nobody has opened the secret, you can erase it.",
      action: "Erase the secret",
      confirmTitle: "Erase it for good?",
      confirmBody: "Nobody will be able to open this secret.",
      confirm: "Yes, erase it",
      keep: "Keep it",
      busy: "Erasing…",
    },
    another: "Send another secret",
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
            soft: "It opens only once.",
            body: "We don't know who opened it. Ask the person you sent it to if it was them. If it wasn't, change the password or code right away.",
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
            body: `Either someone tried to open it ${limits.openAttempts}\u00a0times without success, for example with the wrong passphrase, or the link was reported to us. Ask the person you sent it to if those attempts were theirs. If not, someone else may have had the link.`,
          };
        case "withdrawn":
          return {
            lead: "Your secret can't be opened",
            soft: "by anyone anymore.",
            body: "Nobody had opened it. We're erasing it from our servers. If someone tries to open it, the page will tell them you erased it.",
          };
        case "unknown":
          return {
            lead: "There's no record left",
            soft: "of this secret.",
            body: `It was opened, expired or was erased more than ${f.duration(limits.tombstoneSeconds)} ago. After that, we keep no record of it.`,
          };
      }
    },
  };
}
