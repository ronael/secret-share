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
        title: "Drop your files here",
        hint: `or click to choose them · up to ${f.size(limits.fileMaxBytes)} in total`,
        touchTitle: "Choose your files",
        touchHint: `Up to ${f.size(limits.fileMaxBytes)} in total`,
        add: "Add more",
        remove: "Remove the file",
        archiveName: (count) => `${count} files.zip`,
        list: "Chosen files",
        removeNamed: (name) => `Remove ${name}`,
        added: (count, name) => (count > 1 ? `${count} files added.` : `${name} added.`),
        removed: (name) => `${name} removed.`,
        total(count, size) {
          if (count === 0) return "No file chosen.";
          return count === 1 ? `One file, ${size}.` : `${count} files, ${size} in total.`;
        },
      },
      asFile: "Send it as a file",
      asFileName: "secret.txt",
      ttl: "Expires in",
      passphrase: "Passphrase",
      passphraseHint: "Extra protection for the link.",
      passphraseApart: "Don't send it with the link: say it out loud, for example.",
      passphraseShort: `Short phrases are easy to guess: aim for at least ${projectConfig.crypto.passphraseAdvisedLength} characters.`,
      passphrasePlaceholder: "Pick one",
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
      submitAnswer: "Send the secret",
    },
    problem(problem, { mode, bytes, fileName }) {
      switch (problem) {
        case "empty":
          return mode === "text" ? "Write the secret to send first." : "Choose a file first.";
        case "text-too-long":
          return `This text is over ${f.size(limits.textMaxBytes)}, the maximum size.`;
        case "file-too-large":
          return `This file is over ${f.size(limits.fileMaxBytes)}, the maximum size.`;
        case "files-too-large":
          return `These files add up to ${f.size(bytes)}. The maximum is ${f.size(limits.fileMaxBytes)}: remove ${f.size(bytes - limits.fileMaxBytes)}.`;
        case "too-many-files":
          return `A link holds ${limits.archiveMaxFiles} files at most. Beyond that, put them in a .zip archive yourself.`;
        case "folder":
          return "A folder can't be sent as is. Drop the files it contains, or a .zip archive of the folder.";
        case "file-changed":
          return `“${fileName}” has changed, or is no longer where it was. Remove it, then choose it again.`;
        case "passphrase-empty":
          return "Choose a passphrase, or turn it off.";
        case "session-expired":
          return "Your session has expired. Reload the page to sign in again, then start over.";
        case "blocked":
          return "The service refused this request. Try again in a moment, or from another connection.";
        case "rate-limited":
          return `Too many secrets created at once from this connection: ${limits.creationsPerMinute} per minute at most. Try again in a minute.`;
        case "throttled":
          return "Too many requests at once from this connection. Try again in a minute.";
        case "daily-limit": {
          const reopens = f.deadline(nextUtcDay(Date.now()));
          return mode === "text"
            ? `The service has received too many secrets today. Try again ${reopens}.`
            : `The service can't take any more files today. Try again ${reopens}.`;
        }
        case "line-limit":
          return `Many secrets were created from this connection today. Try again ${f.deadline(nextUtcDay(Date.now()))}, or from another connection.`;
        case "quota":
          return `The service has reached its daily request limit. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "Sending failed. Check your connection, then try again.";
        case "server":
          return "The server could not save the secret. Try again in a moment.";
      }
    },
    drop: {
      title: "Drop your files here.",
      body: "They will be encrypted on this device, their names too.",
      more: {
        title: "Drop to add.",
        body: (count) => (count > 1 ? `The ${count} files already chosen stay.` : "The file already chosen stays."),
      },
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
