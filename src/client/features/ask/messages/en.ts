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
        return "The server does not recognize this private link.";
    }
  };
  return {
    start: {
      lead: "Ask for a password",
      soft: "and keep it out of email.",
      steps: {
        send: { title: "You send a link", text: "To a client or a colleague. The link lets them answer you, not read the answer." },
        answer: { title: "Your client answers on the page", text: "They type a password or drop files, with no account to create. Their device encrypts everything before sending." },
        open: { title: "You open the answer, just once", text: "It's then erased. Nobody but you can read it, not even us." },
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
          return "The service refused this request. Try again in a moment, or from another connection.";
        case "rate-limited":
          return `Too many creations at once from this connection: ${limits.creationsPerMinute} per minute at most. Try again in a minute.`;
        case "throttled":
          return "Too many requests at once from this connection. Try again in a minute.";
        case "daily-limit":
          return `The service has been too busy today. Try again ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "line-limit":
          return `Too many creations from this connection today. Try again ${f.deadline(nextUtcDay(Date.now()))}, or from another one.`;
        case "quota":
          return `The service has reached its daily request limit. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "The request could not be created. Check your connection, then try again.";
        case "server":
          return "The server could not create the request. Try again in a moment.";
      }
    },
    checking: "Checking…",
    ready: { lead: "The request is ready.", soft: "Now send it." },
    waiting: { lead: "No answer yet.", soft: "It will arrive here." },
    link: {
      label: "Link to send",
      qr: "QR code",
      qrLabel: "QR code of the link to send",
      qrHint: "Scan it with a phone's camera. It lets someone answer you, not read the answer.",
      copy: "Copy the link",
      copied: "Copied",
      copiedAnnouncement: "Link to send copied.",
      share: "Share",
    },
    copyRefused: "Your browser refused to copy. The link is selected: copy it by hand.",
    ways: {
      title: "To find the answer again",
      needed: "Choose a way before you close this page. Without one, nobody can read the answer.",
      ready: "All set: you can close this page.",
      passkey: {
        title: "Passkey",
        text: "Reopen the link you sent: your face or fingerprint is enough.",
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
        spent: "Disabled after too many wrong attempts. Choose another one.",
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
        hint: `At least ${crypto.passphraseAdvisedLength} characters. Nobody else will know it: the service cannot give it back to you.`,
        suggested: "Copy it now: it will not be shown again.",
        copyRefused: "Your browser refused to copy. The passphrase is selected: copy it by hand.",
        save: "Save",
        saving: "Saving…",
      },
      link: {
        title: "Private link",
        text: "It opens the answer on its own: keep it to yourself.",
        copy: "Copy",
        copied: "Copied",
        copiedAnnouncement: "Private link copied.",
        copyRefused: "Your browser refused to copy. The link is selected below: copy it by hand.",
      },
      problem(problem) {
        switch (problem) {
          case "cancelled":
            return "No passkey was added. Try again, or choose another way.";
          case "unsupported":
            return "This device does not allow it. Choose another way.";
          case "too-short":
            return `Too short, it could be guessed: it takes at least ${crypto.passphraseAdvisedLength} characters.`;
          default:
            return watched(problem);
        }
      },
    },
    arrived: "The answer is here.",
    expires: "Expires",
    answers: "Answer",
    onlyOne: "Only one, from anyone who has this link",
    checked: (when) => `Checked ${when}.`,
    lastChecked: (when) => `Last checked ${when}.`,
    again: "Check again",
    still: "Still nothing",
    unreachable: { lead: "Could not check.", soft: "For now.", retry: "Try again" },
    problem: watched,
    cancel: {
      title: "Sent to the wrong person?",
      body: "As long as nobody has answered, you can cancel the request.",
      action: "Cancel the request",
      confirmTitle: "Cancel it for good?",
      confirmBody: "The link you sent will no longer let anyone answer you.",
      confirm: "Yes, cancel it",
      keep: "Keep it",
      busy: "Cancelling…",
    },
    another: "Create a new request",
    end(phase) {
      switch (phase.name) {
        case "damaged":
          return {
            lead: "This link is damaged.",
            soft: "It was copied wrong.",
            body: "Copy your whole private link again, down to the last character, then open it.",
          };
        case "exposed":
          return {
            lead: "This link is not safe.",
            soft: "An app changed it.",
            body: "By rewriting it, the app sent its key to the server along with the address. To be safe, create a new request, send its link instead of the first one, and tell the person not to answer that one.",
          };
        case "unreadable":
          return {
            lead: "Unreadable answer.",
            soft: "It may have been altered.",
            body: "It cannot be decrypted with your private link. Create a new request, and let the person know: they will have to answer again.",
          };
        case "gone":
          break;
      }
      switch (phase.reason) {
        case "cancelled":
          return {
            lead: "The request is cancelled.",
            soft: "Nobody can answer it.",
            body: "The link you sent is no longer of any use. If someone opens it, the page tells them that the request was cancelled.",
          };
        case "expired":
          return {
            lead: "The request has expired.",
            soft: "It stayed too long.",
            body: `A request waits ${life}, then its answer waits for you ${life} too. If you still need this secret, create a new request.`,
          };
        case "unknown":
          return {
            lead: "No trace is left.",
            soft: "Too much time passed.",
            body: `The service forgets a request ${f.duration(limits.tombstoneSeconds)} after it ends. This one expired or was cancelled longer ago than that.`,
          };
      }
    },
  };
}
