import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { WatchProblem } from "../../../core/watch";
import type { Format } from "../../../i18n/format";
import type { AskMessages } from "./fr";

/** Asking someone for a secret, in English. */
export function askEn(f: Format): AskMessages {
  const { limits, crypto } = projectConfig;
  const life = f.duration(limits.requestSeconds);
  const watched = (problem: WatchProblem): string => {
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
        return "The server doesn't recognize this private link.";
    }
  };
  return {
    start: {
      lead: "Ask for a password",
      soft: "and keep it out of email.",
      steps: {
        send: { title: "You send a link", text: "To a client or a colleague. The link lets them answer you, but not read the answer." },
        answer: { title: "Your client answers on the page", text: "They type the password or attach files, no account needed. Their device encrypts everything first, and we can't read any of it." },
        open: { title: "You come back for the answer", text: "We won't email you, so remember to check back. You can read the answer once, then it's erased." },
      },
      note: `The request stays open for ${life}.`,
      create: "Create the request",
      creating: "Creating…",
    },
    creationProblem(problem) {
      switch (problem) {
        case "session-expired":
          return "Your session has expired. Reload the page to sign in again, then start over.";
        case "blocked":
          return "The service blocked your connection. Try again in a moment, or from another one.";
        case "rate-limited":
          return `You can't create more than ${limits.creationsPerMinute} secrets or requests a minute from the same connection. Try again in a minute.`;
        case "throttled":
          return "There's too much traffic from your connection. Try again in a minute.";
        case "daily-limit":
          return `The service has reached its daily limit. Try again ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "line-limit":
          return `Too many secrets or requests created from this connection today. Try again ${f.deadline(nextUtcDay(Date.now()))}, or from another one.`;
        case "quota":
          return `The service has reached its daily limit. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "The request couldn't be created. Check your connection, then try again.";
        case "server":
          return "The server couldn't create the request. Try again in a moment.";
      }
    },
    checking: "Checking…",
    ready: { lead: "The request is ready", soft: "to send." },
    waiting: { lead: "No answer yet.", soft: "It will arrive here." },
    given: {
      title: "Is this your request?",
      body: "This private link lets you read the answer. If someone gave it to you, they can read it too. Create your own request instead.",
    },
    link: {
      label: "Link to send",
      qr: "QR code",
      qrLabel: "QR code of the link to send",
      qrHint: "Scan it with a phone's camera. It lets someone answer you, but not read the answer.",
      copy: "Copy the link",
      copied: "Copied",
      copiedAnnouncement: "Link to send copied.",
      share: "Share",
    },
    copyRefused: "Couldn't copy the link. It's selected, so you can copy it yourself.",
    ways: {
      title: "To get back to the answer",
      needed: "Choose how you'll get back here before you close this page. Otherwise nobody can read the answer.",
      ready: "You're all set. You can close this page.",
      passkey: {
        title: "Passkey",
        text: "Reopen the link you sent, then use your face or fingerprint.",
        action: "Add",
        busy: "Waiting…",
        done: "Added",
        doneAnnouncement: "Passkey added.",
        name: (day) => `My requests, ${day}`,
      },
      passphrase: {
        title: "Passphrase",
        text: "Reopen the link you sent, then type it.",
        action: "Choose",
        change: "Change",
        spent: "Your passphrase no longer works. Copy your private link instead.",
        doneAnnouncement: "Passphrase saved.",
        name: (expiry) => `Request expiring ${expiry}`,
        label: "Your passphrase",
        placeholder: "Pick one",
        reveal: "Show the passphrase",
        suggest: "Suggest",
        suggestedAnnouncement: "Passphrase suggested, shown in the field.",
        copy: "Copy",
        copied: "Copied",
        copiedAnnouncement: "Passphrase copied.",
        hint: `Use at least ${crypto.passphraseAdvisedLength} characters. Don't forget it, because we can't give it back to you.`,
        suggested: "Copy it now. You won't see it again.",
        copyRefused: "Couldn't copy the passphrase. It's selected, so you can copy it yourself.",
        save: "Save",
        saving: "Saving…",
      },
      link: {
        title: "Private link",
        text: "It's all anyone needs to open the answer, so keep it to yourself.",
        copy: "Copy",
        copied: "Copied",
        copiedAnnouncement: "Private link copied.",
        copyRefused: "Couldn't copy the link. It's selected below, so you can copy it yourself.",
      },
      problem(problem) {
        switch (problem) {
          case "cancelled":
            return "No passkey was added. Try again, or choose another way.";
          case "unsupported":
            return "This device doesn't allow it. Choose another way.";
          case "too-short":
            return `It's too short and easy to guess. Use at least ${crypto.passphraseAdvisedLength} characters.`;
          case "used-up":
            return "We can't add it to this request. Copy your private link instead.";
          default:
            return watched(problem);
        }
      },
    },
    arrived: "The answer is here.",
    expires: "Expires",
    answers: "Answer",
    onlyOne: "Only the first one is kept",
    checked: (when) => `Checked ${when}.`,
    lastChecked: (when) => `Last checked ${when}.`,
    again: "Check again",
    still: "Still nothing",
    unreachable: { lead: "We can't check", soft: "right now.", retry: "Try again" },
    problem: watched,
    cancel: {
      title: "Sent to the wrong person?",
      body: "As long as nobody has answered, you can cancel the request.",
      action: "Cancel the request",
      confirmTitle: "Cancel it for good?",
      confirmBody: "The link you sent will no longer let anyone answer you.",
      confirm: "Yes, cancel it",
      keep: "Keep it",
      busy: "Canceling…",
    },
    another: "Create a new request",
    end(phase) {
      switch (phase.name) {
        case "damaged":
          return {
            lead: "This link is damaged.",
            soft: "It may be incomplete.",
            body: "Copy your whole private link again, down to the last character, then open it.",
          };
        case "exposed":
          return {
            lead: "This link isn't safe.",
            soft: "An app changed it.",
            body: "By changing it, the app sent us the key it contains. To be safe, create a new request and send the new link to the person. Tell them not to answer the first one. If they already have, ask them to erase their answer with their status link.",
          };
        case "unreadable":
          return {
            lead: "This answer can't be read.",
            soft: "It may have been altered.",
            body: "Your private link can't decrypt it. Create a new request, and ask the person to answer again.",
          };
        case "gone":
          break;
      }
      switch (phase.reason) {
        case "cancelled":
          return {
            lead: "The request is canceled.",
            soft: "Nobody can answer it.",
            body: "If someone opens your link, the page tells them the request was canceled. If you didn't cancel it, we did, after a report.",
          };
        case "expired":
          return {
            lead: "The request has expired",
            soft: "and no longer works.",
            body: `A request stays open for ${life}, and the answer is kept for ${life} after it arrives. If you still need this secret, create a new request.`,
          };
        case "unknown":
          return {
            lead: "There's no record left",
            soft: "of this request.",
            body: `We keep a record of a request for ${f.duration(limits.tombstoneSeconds)} after it ends. This one expired or was canceled longer ago than that.`,
          };
      }
    },
  };
}
