import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { WatchProblem } from "../../../core/watch";
import type { Format } from "../../../i18n/format";
import type { AnswerMessages } from "./fr";

/** Answering someone who asks for a secret, in English. */
export function answerEn(f: Format): AnswerMessages {
  const { limits, name } = projectConfig;
  const life = f.duration(limits.requestSeconds);
  const watched = (problem: WatchProblem): string => {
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
        return "The server does not recognize this link.";
    }
  };
  const spent =
    "Too many attempts: your passphrase no longer opens anything. Your private link still does, and so does your passkey if you added one. Without either, create a new request.";
  return {
    checking: "Checking…",
    writing: { title: "Someone asks you for a secret", lead: "Someone asks you", soft: "for a secret." },
    caution: {
      title: "Do you know the person who sent you this link?",
      body: "We do not know who they are. If in doubt, call them, on a number you already had. No bank, no public service, no delivery company asks for a password this way; and a code you received by text message is for nobody else.",
    },
    unreachable: { lead: "Could not check.", soft: "For now.", retry: "Try again" },
    problem: watched,
    undelivered: {
      lead: "Not confirmed yet.",
      soft: "You can try again.",
      label: "Encrypted secret, ready to go again",
      retry: "Try again",
      retrying: "Sending…",
      problem(problem) {
        switch (problem) {
          case "network":
            return "The connection or the server failed. Try again without closing this page: your secret is ready.";
          case "server":
            return "The service is having a problem. Try again in a moment, without closing this page: your secret is ready.";
          case "throttled":
            return "Too many requests at once from this connection. Try again in a minute, without closing this page.";
          case "blocked":
            return "The service refused to send it. Try again in a moment, without closing this page.";
          case "quota":
            return `The service has reached its daily limit. Keep this page open, and try again ${f.deadline(nextUtcDay(Date.now()))}.`;
          case "refused":
            return "The server does not recognize this link. Ask the person who sent it for a new one.";
        }
      },
    },
    own: {
      waiting: {
        question: "Are you the one asking?",
        body: "Nobody has answered yet. Find your request again with what you chose when you created it.",
      },
      answered: {
        question: "Did you ask for it?",
        body: "Find the answer with what you chose when you created the request.",
      },
      spent,
      elsewhere: "This browser cannot use your passkey. Open this link in another one, such as Safari or Chrome.",
      passkey: "With my passkey",
      busy: "Waiting…",
      passphrase: "Your passphrase",
      reveal: "Show the passphrase",
      open: "Open",
      opening: "Opening…",
      problem(problem) {
        switch (problem.name) {
          case "cancelled":
            return "Nothing was opened. Try again whenever you like.";
          case "unsupported":
            return "This device does not allow it. Try from another one, or with your private link.";
          case "other-passkey":
            return "This passkey does not belong to this request. Try another one.";
          case "wrong-passphrase":
            if (problem.attemptsLeft === 0) return spent;
            return `This passphrase is not the right one. ${problem.attemptsLeft}\u00a0${problem.attemptsLeft > 1 ? "attempts" : "attempt"} left, then yours will no longer open anything.`;
          default:
            return watched(problem.name);
        }
      },
    },
    discover: `Discover ${name.display}`,
    end(phase) {
      switch (phase.name) {
        case "damaged":
          return {
            lead: "This link is damaged.",
            soft: "It was copied wrong.",
            body: "Copy the whole link again, down to the last character, from the original message, then open it.",
          };
        case "unsafe":
          return {
            lead: "This request is not safe.",
            soft: "Nothing was sent.",
            body: "The server shows a different key from the one in the link: someone else could have read your answer. Let the person who sent you this link know, and ask them for a new one.",
          };
        case "closed":
          break;
      }
      const lost = phase.lost ? "Your secret was not sent. " : "";
      switch (phase.reason) {
        case "answered":
          return {
            lead: "Already answered.",
            soft: "The link works once.",
            body: `${lost}If that answer is not yours, let the person who sent you this link know: they may have received a fake secret. Ask them for a new link.`,
          };
        case "cancelled":
          return {
            lead: "The request is cancelled.",
            soft: "You have nothing to do.",
            body: `${lost}The person who sent you this link cancelled it, or we erased it after a report. If you do not know this person, do not answer any other link from them.`,
          };
        case "expired":
          return {
            lead: "The request has expired.",
            soft: "It is too late.",
            body: `${lost}It stayed open for ${life}. If the person who sent you this link still needs this secret, ask them for a new link.`,
          };
        case "unknown":
          return {
            lead: "This link leads nowhere.",
            soft: "It may be miscopied.",
            body: `${lost}No request matches this address. The link may be incomplete, or too old: check it, or ask for a new one.`,
          };
      }
    },
  };
}
