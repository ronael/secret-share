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
      lead: "Create a link",
      soft: "that works only once.",
      modesLegend: "What you're sending",
      modes: { text: "Text", file: "File" },
      over: (excess: string) => `${excess} over`,
      usage: (used: string, limit: string) => `${used} of ${limit}`,
      textLabel: "Secret to send",
      textPlaceholder: "Password, login, message… Type or paste it here.",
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
      ttl: "Link lasts",
      passphrase: "Passphrase",
      passphraseHint: "Optional. Your recipient will need it to open the link.",
      passphraseApart: "Give it to them over the phone, and don't send it with the link.",
      passphraseShort: `A short passphrase is easy to guess. Use at least ${projectConfig.crypto.passphraseAdvisedLength} characters.`,
      passphrasePlaceholder: "Pick one",
      passphraseSuggest: "Suggest",
      passphraseSuggested: "Copy it or write it down before you create the link. You won't see it again after that.",
      passphraseSuggestedAnnouncement: "Passphrase suggested, shown in the field.",
      passphraseCopy: "Copy",
      passphraseCopied: "Copied",
      passphraseCopiedAnnouncement: "Passphrase copied.",
      passphraseCopyRefused: "Couldn't copy the passphrase. It's selected, so you can copy it yourself.",
      reveal: "Show the passphrase",
      local: "Encrypted before sending, readable once.",
      cancel: "Cancel",
      sending: "Sending",
      waiting: "The connection dropped. Sending will resume when it's back.",
      encrypting: "Encrypting…",
      submit: "Create the link",
      submitAnswer: "Send the secret",
    },
    problem(problem, { mode, bytes, fileName }) {
      switch (problem) {
        case "empty":
          return mode === "text" ? "First write what you want to send." : "Choose a file first.";
        case "text-too-long":
          return `This text is over ${f.size(limits.textMaxBytes)}, the maximum size.`;
        case "file-too-large":
          return `This file is over ${f.size(limits.fileMaxBytes)}, the maximum size.`;
        case "files-too-large":
          return `These files add up to ${f.size(bytes)}, and the maximum is ${f.size(limits.fileMaxBytes)}. Remove ${f.size(bytes - limits.fileMaxBytes)}.`;
        case "too-many-files":
          return `A link can hold up to ${limits.archiveMaxFiles} files. If you have more, put them in a .zip file first.`;
        case "folder":
          return "You can't send a whole folder. Open it and drop its files here, or zip the folder first.";
        case "file-changed":
          return `“${fileName}” has changed, or is no longer where it was. Remove it, then choose it again.`;
        case "passphrase-empty":
          return "Choose a passphrase, or turn it off.";
        case "session-expired":
          return "Your session has expired. Reload the page to sign in again, then start over.";
        case "blocked":
          return "The service blocked your connection. Try again in a moment, or from another one.";
        case "rate-limited":
          return `You can't create more than ${limits.creationsPerMinute} secrets a minute from the same connection. Try again in a minute.`;
        case "throttled":
          return "There's too much traffic from your connection. Try again in a minute.";
        case "daily-limit": {
          const reopens = f.deadline(nextUtcDay(Date.now()));
          return mode === "text"
            ? `The service has received too many secrets today. Try again ${reopens}.`
            : `The service can't take any more files right now. Try again ${reopens}.`;
        }
        case "line-limit":
          return `Too many secrets created from this connection today. Try again ${f.deadline(nextUtcDay(Date.now()))}, or from another one.`;
        case "quota":
          return `The service has reached its daily limit. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "Sending failed. Check your connection, then try again.";
        case "server":
          return "The server couldn't save the secret. Try again in a moment.";
      }
    },
    drop: {
      title: "Drop your files here.",
      body: "They'll be encrypted on this device, names included.",
      more: {
        title: "Drop to add.",
        body: (count) => (count > 1 ? `The ${count} files already chosen stay.` : "The file already chosen stays."),
      },
    },
    result: {
      lead: "The link is ready",
      soft: "to send.",
      link: {
        label: "One-time link",
        qr: "QR code",
        qrLabel: "QR code of the link",
        qrHint: "Scan it with a phone's camera. It opens the secret just like the link, so only show it to the right person.",
        copy: "Copy the link",
        copied: "Copied",
        copiedAnnouncement: "Link copied.",
        share: "Share",
      },
      copyRefused: "Couldn't copy the link. It's selected, so you can copy it yourself.",
      file: "File",
      expires: "Expires",
      passphrase: "Passphrase",
      passphraseApart: "Give it to them over the phone",
      follow: "Status",
      followAction: "See if it was opened, or erase it",
      shownOnce: "The link is shown only here. Copy it before leaving the page.",
      dontTry: "Don't open the link to test it. It only works once.",
      again: "Create another secret",
    },
  };
}
