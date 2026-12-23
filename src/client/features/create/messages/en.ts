import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { CreateMessages } from "./fr";
import { nextUtcDay } from "../../../../shared/day";

/** Creating a secret, in English. */
export function createEn(f: Format): CreateMessages {
  const { limits } = projectConfig;
  return {
    titles: { create: "Create a secret", ready: "The link is ready" },
    composer: {
      region: "New secret",
      lead: "New secret.",
      soft: "It will open only once.",
      modesLegend: "What you are sending",
      modes: { text: "Text", file: "File" },
      over: (excess: string) => `${excess} over`,
      usage: (used: string, limit: string) => `${used} of ${limit}`,
      textLabel: "Secret to send",
      textPlaceholder: "Password, access key, message… Paste it here.",
      file: {
        label: "File to send",
        title: "Drop a file here",
        hint: `or click to choose one · up to ${f.size(limits.fileMaxBytes)}`,
        touchTitle: "Choose a file",
        touchHint: `Up to ${f.size(limits.fileMaxBytes)}`,
        change: "Change",
        remove: "Remove the file",
      },
      asFile: "Send it as a file",
      asFileName: "secret.txt",
      ttl: "Expires in",
      passphrase: "Passphrase",
      passphraseHint: "Extra protection for the link.",
      passphraseApart: "Don't send it with the link: say it out loud, for example.",
      passphraseShort: `Short phrases are easy to guess: aim for at least ${projectConfig.crypto.passphraseAdvisedLength} characters.`,
      passphrasePlaceholder: "Choose one",
      passphraseSuggest: "Suggest",
      passphraseSuggested: "Note it down or copy it before creating the link: it won't be shown again.",
      passphraseSuggestedAnnouncement: "Passphrase suggested, shown in the field.",
      passphraseCopy: "Copy",
      passphraseCopied: "Copied",
      passphraseCopiedAnnouncement: "Passphrase copied.",
      passphraseCopyRefused: "Your browser refused to copy. The phrase is selected: copy it by hand.",
      reveal: "Show the passphrase",
      local: "Encrypted on this device before sending.",
      cancel: "Cancel",
      sending: "Sending",
      waiting: "Connection lost. Sending resumes once it is back.",
      encrypting: "Encrypting…",
      submit: "Create the link",
    },
    problem(problem, mode) {
      switch (problem) {
        case "empty":
          return mode === "text" ? "Write the secret to send first." : "Choose a file first.";
        case "text-too-long":
          return `This text is over ${f.size(limits.textMaxBytes)}, the maximum size.`;
        case "file-too-large":
          return `This file is over ${f.size(limits.fileMaxBytes)}, the maximum size.`;
        case "passphrase-empty":
          return "Choose a passphrase, or turn it off.";
        case "session-expired":
          return "Your session has expired. Reload the page to sign in again, then start over.";
        case "blocked":
          return "The service refused this request. Try again in a moment, or from another connection.";
        case "rate-limited":
          return `Too many secrets created at once from this connection: ${limits.creationsPerMinute} per minute at most. Try again in a minute.`;
        case "daily-limit": {
          const reopens = f.deadline(nextUtcDay(Date.now()));
          return mode === "text"
            ? `The service has received too many secrets today. Try again ${reopens}.`
            : `The service can't take any more files today. Try again ${reopens}.`;
        }
        case "quota":
          return `The service has reached its daily request limit. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "Sending failed. Check your connection, then try again.";
        case "server":
          return "The server could not save the secret. Try again in a moment.";
      }
    },
    drop: {
      title: "Drop the file here.",
      body: "It will be encrypted on this device, its name too.",
    },
    result: {
      lead: "The link is ready.",
      soft: "Now send it.",
      link: {
        label: "One-time link",
        qr: "QR code",
        qrLabel: "QR code of the link",
        qrHint: "Scan it with a phone's camera. Like the link, it opens the secret: show it only to the right person.",
        copy: "Copy the link",
        copied: "Copied",
        copiedAnnouncement: "Link copied.",
        share: "Share",
      },
      copyRefused: "Your browser refused to copy. The link is selected: copy it by hand.",
      file: "File",
      expires: "Expires",
      passphrase: "Passphrase",
      passphraseApart: "Give it separately, never with the link",
      follow: "Status",
      followAction: "See if it was opened, or erase it",
      shownOnce: "The link is shown only here. Copy it before leaving the page.",
      dontTry: "Don't open the link to test it: it works only once.",
      again: "Create another secret",
    },
  };
}
