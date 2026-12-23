import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { Format } from "../../../i18n/format";
import type { AskMessages } from "./fr";

/** Asking someone for a secret, in English. */
export function askEn(f: Format): AskMessages {
  const { limits } = projectConfig;
  const life = f.duration(limits.requestSeconds);
  return {
    start: {
      lead: "Ask for a secret.",
      soft: "For your eyes only.",
      steps: {
        send: { title: "You send a link", text: "To a client, a colleague, a relative. It lets them answer you, not read the answer." },
        answer: { title: "They put their secret in it", text: "A password, a text or a file. It is encrypted on their device, with no account to create." },
        open: { title: "You open it, only once", text: "You are the only person who can read it. The server then erases it." },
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
        case "daily-limit":
          return `The service has been too busy today. Try again ${f.deadline(nextUtcDay(Date.now()))}.`;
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
    keepLink: {
      title: "To come back here",
      body: "Keep this private link to yourself: it alone opens the answer. If you lose it, nobody can read it.",
      copy: "Copy the private link",
      copied: "Copied",
      copiedAnnouncement: "Private link copied.",
      copyRefused: "Your browser refused to copy. The link is selected below: copy it by hand.",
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
    problem(problem) {
      switch (problem) {
        case "network":
          return "The server is not responding. Check your connection, then try again.";
        case "blocked":
          return "The service refused this request. Try again in a moment, or from another connection.";
        case "quota":
          return `The service has reached its daily limit. Come back ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "refused":
          return "The server does not recognize this private link.";
      }
    },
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
