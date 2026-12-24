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
        return "There's too much traffic from your connection. Try again in a minute.";
      case "blocked":
        return "The service blocked your connection. Try again in a moment, or from another one.";
      case "quota":
        return `The service has reached its daily limit. Come back ${f.deadline(nextUtcDay(Date.now()))}.`;
      case "refused":
        return "The server does not recognize this link.";
    }
  };
  const spent =
    "There were too many attempts, and your passphrase no longer works. You can still use your private link, or your passkey if you added one. Without either, create a new request.";
  return {
    checking: "Checking…",
    writing: { title: "Someone is asking you for a secret", lead: "Someone is asking you", soft: "for a secret." },
    caution: {
      title: "Do you know the person who sent you this link?",
      body: "We don't know who they are. If you're not sure, call them on a number you already had. A bank, a tax office or a delivery company will never ask you for a password this way. And never give anyone a code you got by text message.",
    },
    unreachable: { lead: "We can't check", soft: "right now.", retry: "Try again" },
    problem: watched,
    undelivered: {
      lead: "It may not have arrived.",
      soft: "You can try again.",
      label: "Encrypted secret, ready to go again",
      retry: "Try again",
      retrying: "Sending…",
      problem(problem) {
        switch (problem) {
          case "network":
            return "The connection or the server failed. Try again without closing this page. Your secret isn't lost.";
          case "server":
            return "The service is having a problem. Try again in a moment without closing this page. Your secret isn't lost.";
          case "throttled":
            return "There's too much traffic from your connection. Try again in a minute, without closing this page.";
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
        question: "Did you make this request?",
        body: "Nobody has answered yet. Get back to your request with your passkey or your passphrase.",
      },
      answered: {
        question: "Did you make this request?",
        body: "Open the answer with your passkey or your passphrase.",
      },
      spent,
      elsewhere: "This browser cannot use your passkey. Open this link in another one, such as Safari or Chrome.",
      passkey: "Open with my passkey",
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
            return `That's not the right passphrase. You have ${problem.attemptsLeft}\u00a0${problem.attemptsLeft > 1 ? "attempts" : "attempt"} left before yours stops working.`;
          default:
            return watched(problem.name);
        }
      },
    },
    discover: `About ${name.display}`,
    end(phase) {
      switch (phase.name) {
        case "damaged":
          return {
            lead: "This link is damaged.",
            soft: "It may be incomplete.",
            body: "Copy the whole link again, down to the last character, from the original message, then open it.",
          };
        case "unsafe":
          return {
            lead: "This link is not safe.",
            soft: "Nothing was sent.",
            body: "The server gave a different key from the one in the link, so someone else could have read your answer. Tell the person who sent you this link, and ask them for a new one.",
          };
        case "closed":
          break;
      }
      const lost = phase.lost ? "Your secret was not sent. " : "";
      switch (phase.reason) {
        case "answered":
          return {
            lead: "This link has been used",
            soft: "to send an answer.",
            body: `${lost}If that answer isn't yours, tell the person who sent you this link, because they may have received a fake secret. Ask them for a new link.`,
          };
        case "cancelled":
          return {
            lead: "The request is cancelled.",
            soft: "There's nothing to do.",
            body: `${lost}The person who sent you this link cancelled it, or we erased it after a report. If you do not know this person, do not answer any other link from them.`,
          };
        case "expired":
          return {
            lead: "It's too late",
            soft: "to answer.",
            body: `${lost}The request stayed open for ${life}. If the person who sent you this link still needs this secret, ask them for a new link.`,
          };
        case "unknown":
          return {
            lead: "There's no record left",
            soft: "of this request.",
            body: `${lost}It ended a long time ago. If the person who sent you this link still needs this secret, ask them for a new link.`,
          };
      }
    },
  };
}
