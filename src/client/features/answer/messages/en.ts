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
        return "The server doesn't recognize this link. Open it again from the original message.";
    }
  };
  const spent =
    "There were too many attempts, and your passphrase no longer works. You can still use your private link, or your passkey if you added one. Without either, create a new request.";
  return {
    checking: "Checking…",
    writing: { title: "Someone is asking you for a password or a file", lead: "Someone is asking you", soft: "for a password or a file." },
    caution: {
      title: "Do you know the person who sent you this link?",
      body: "We don't know who they are. If you're not sure, call them at a number you already have. A bank, a government agency or a delivery company will never ask you for a password this way. And never share a code you got by text.",
    },
    unreachable: { lead: "We can't check", soft: "right now.", retry: "Try again" },
    problem: watched,
    undelivered: {
      lead: "Sending may have failed.",
      soft: "You can try again.",
      label: "Encrypted secret, ready to send again",
      retry: "Try again",
      retrying: "Sending…",
      problem(problem) {
        switch (problem) {
          case "network":
            return "The connection or the server failed. Try again without closing this page. Your secret isn't lost.";
          case "server":
            return "The service is having a problem. Try again in a moment without closing this page. Your secret isn't lost.";
          case "throttled":
            return "This site has had too many visits from your internet connection in a short time. Wait a minute, then try again without closing this page.";
          case "blocked":
            return "This site is blocking visits from your internet connection, to protect itself from abuse. Try again later, without closing this page.";
          case "quota":
            return `The service has had too many visits today. It reopens ${f.deadline(nextUtcDay(Date.now()))}. Keep this page open, and try again then.`;
          case "refused":
            return "The server doesn't recognize this link. Ask the person who sent it for a new one.";
        }
      },
    },
    own: {
      waiting: {
        question: "Did you create this request?",
        body: "Nobody has answered yet. You can reopen your request here.",
      },
      answered: {
        question: "Did you create this request?",
        body: "You can open the answer here, if nobody has opened it yet.",
      },
      spent,
      elsewhere: "This browser can't use your passkey. Open this link in another one, such as Safari or Chrome.",
      passkey: "Open with my passkey",
      busy: "Waiting…",
      passphrase: "Your passphrase",
      reveal: "Show the passphrase",
      open: "Open",
      opening: "Opening…",
      problem(problem) {
        switch (problem.name) {
          case "cancelled":
            return "Nothing was opened. Try again on a device that has your passkey.";
          case "unsupported":
            return "This browser can't use a passkey here. Try another one, or use your private link.";
          case "other-passkey":
            return "This passkey doesn't belong to this request. Try another one.";
          case "wrong-passphrase":
            if (problem.attemptsLeft === 0) return spent;
            return `That's not the right passphrase. You have ${problem.attemptsLeft}\u00a0${problem.attemptsLeft > 1 ? "attempts" : "attempt"} left before your passphrase stops working.`;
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
            lead: "This link isn't safe.",
            soft: "Nothing was sent.",
            body: "It doesn't match the request we have on record. If you had answered, someone else could have read your answer. Tell the person who sent it to you, and ask them for a new link.",
          };
        case "closed":
          break;
      }
      const lost = phase.lost ? "Your secret wasn't delivered. " : "";
      switch (phase.reason) {
        case "answered":
          return {
            lead: "This link has been used",
            soft: "to send an answer.",
            body: phase.lost
              ? "Your secret wasn't delivered, because an answer had already arrived. If it isn't yours, tell the person who sent you this link, and ask them for a new one."
              : "If you were the one asked to answer and you haven't, someone answered in your place. Tell the person who sent you this link, and ask them for a new one.",
          };
        case "cancelled": {
          const answered = phase.lost
            ? ""
            : " If you had already answered, change the password you sent, and erase your answer with your status link if nobody has opened it yet.";
          return {
            lead: "The request is canceled.",
            soft: "Nobody can answer it now.",
            body: `${lost}The person who sent you this link canceled their request, or we erased it because someone reported it to us. If you don't know this person, don't open anything else from them.${answered}`,
          };
        }
        case "expired":
          return {
            lead: "This request is closed.",
            soft: "Nobody can answer it now.",
            body: `${lost}A request stays open for ${life}, or until the first answer. If the person who sent you this link still needs your answer, ask them for a new link.`,
          };
        case "unknown":
          return {
            lead: "There's no record left",
            soft: "of this request.",
            body: `${lost}This request ended a long time ago. If the person who sent you this link still needs your answer, ask them for a new link.`,
          };
      }
    },
  };
}
