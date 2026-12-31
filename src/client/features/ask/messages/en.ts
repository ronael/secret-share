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
        return "This site has had too many visits from your internet connection in a short time. Wait a minute, then try again.";
      case "blocked":
        return "This site is blocking visits from your internet connection, to protect itself from abuse. Try again later, or from a different connection.";
      case "quota":
        return `The service has had too many visits today. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
      case "refused":
        return "The server doesn't recognize this private link. If you're still waiting for an answer, create a new request.";
    }
  };
  return {
    start: {
      lead: "Ask for a password",
      soft: "and keep it out of email.",
      steps: {
        send: { title: "You send a link", text: "To a client or a colleague. It lets them answer you, but not read the answer." },
        answer: { title: "They answer on the page", text: "They type the password or attach files, no account needed. Their device encrypts everything first, and we can't read any of it." },
        open: { title: "You come back for the answer", text: "We can't notify you, so remember to come back. The next page shows you how. The answer opens only once." },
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
          return "This site is blocking visits from your internet connection, to protect itself from abuse. Try again later, or from a different connection.";
        case "rate-limited":
          return `You can't create more than ${limits.creationsPerMinute} secrets or requests a minute from the same internet connection. Wait a minute, then try again.`;
        case "throttled":
          return "This site has had too many visits from your internet connection in a short time. Wait a minute, then try again.";
        case "daily-limit":
          return `The request couldn't be created, because the service has reached its limit for today. You can try again ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "line-limit":
          return `This site limits how much each internet connection can create in a day, and yours has reached that limit. You can try again ${f.deadline(nextUtcDay(Date.now()))}, or right now from a different connection.`;
        case "quota":
          return `The service has had too many visits today. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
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
      title: "Did you create this request?",
      body: "If someone else gave you this private link, don't use it, because they could read the answer too. Create your own request instead.",
    },
    link: {
      label: "Link to send",
      qr: "QR code",
      qrLabel: "QR code for the link to send",
      qrHint: "The person you're asking can scan it with their phone to answer you. This code doesn't let anyone read the answer.",
      copy: "Copy the link",
      copied: "Copied",
      copiedAnnouncement: "Link to send copied.",
      share: "Share",
    },
    copyRefused: "Couldn't copy the link. It's already selected. To copy it, press and hold it, or press Ctrl\u00a0+\u00a0C (Command\u00a0+\u00a0C on a Mac).",
    ways: {
      title: "To get back to the answer",
      needed: "Before you close this page, choose a way to come back to it. Otherwise, you may never be able to read the answer.",
      ready: "You're all set. Once you've sent the link, you can close this page.",
      passkey: {
        title: "Passkey",
        text: "You'll open the link you sent. Under “Did you create this request?”, your device will recognize you (face, fingerprint or PIN).",
        action: "Add",
        busy: "Waiting…",
        done: "Added",
        doneAnnouncement: "Passkey added.",
        name: (day) => `My requests, ${day}`,
      },
      passphrase: {
        title: "Passphrase",
        text: "You'll open the link you sent. Under “Did you create this request?”, you'll type this passphrase.",
        action: "Choose",
        change: "Change",
        spent: "There were too many attempts, and your passphrase no longer works. Copy your private link instead.",
        doneAnnouncement: "Passphrase saved.",
        name: (expiry) => `Request expiring ${expiry}`,
        label: "Your passphrase",
        placeholder: "Type one",
        reveal: "Show the passphrase",
        suggest: "Generate",
        suggestedAnnouncement: "We've filled in a passphrase for you.",
        copy: "Copy",
        copied: "Copied",
        copiedAnnouncement: "Passphrase copied.",
        hint: `Use at least ${crypto.passphraseAdvisedLength} characters. Don't forget it, because we can't give it back to you.`,
        suggested: "Copy it now. You won't see it again.",
        copyRefused: "Couldn't copy the passphrase. It's already selected. To copy it, press and hold it, or press Ctrl\u00a0+\u00a0C (Command\u00a0+\u00a0C on a Mac).",
        save: "Save",
        saving: "Saving…",
      },
      link: {
        title: "Private link",
        text: "This link is all anyone needs to open the answer, so keep it to yourself.",
        copy: "Copy",
        copied: "Copied",
        copiedAnnouncement: "Private link copied.",
        copyRefused: "Couldn't copy the link. It's shown below, already selected. To copy it, press and hold it, or press Ctrl\u00a0+\u00a0C (Command\u00a0+\u00a0C on a Mac).",
      },
      problem(problem) {
        switch (problem) {
          case "cancelled":
            return "No passkey was added. Try again, or choose another way.";
          case "unsupported":
            return "This browser can't use a passkey here. Choose another way.";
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
      confirmBody: "Nobody will be able to answer you with the link you sent.",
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
            lead: "This link is no longer safe.",
            soft: "It was changed on the way.",
            body: "An email, chat or other app changed it. Because of that, we received the key that unlocks the answer, which should never happen. To be safe, create a new request and send the new link to the person. Tell them not to answer the first one. If they already have, ask them to erase their answer with their status link and, if it was a password, to change it.",
          };
        case "unreadable":
          return {
            lead: "This request can't be read.",
            soft: "It may have been altered.",
            body: "Your private link can't decrypt what we stored. Create a new request and send it to the person. If they had already answered, they'll have to do it again.",
          };
        case "gone":
          break;
      }
      switch (phase.reason) {
        case "cancelled":
          return {
            lead: "The request is canceled.",
            soft: "Nobody can answer it now.",
            body: "If someone opens your link, the page tells them the request was canceled. If you didn't cancel it, someone who has your private link did, or we erased it because it was reported to us.",
          };
        case "expired":
          return {
            lead: "The request has expired",
            soft: "and no longer works.",
            body: `A request stays open for ${life}, and the answer is kept for ${life} after it arrives. If you still need an answer, create a new request.`,
          };
        case "unknown":
          return {
            lead: "There's no record left",
            soft: "of this request.",
            body: `It expired or was canceled more than ${f.duration(limits.tombstoneSeconds)} ago. After that, we keep no record of it.`,
          };
      }
    },
  };
}
