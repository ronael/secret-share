import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { CreateMessages } from "./fr";
import { nextUtcDay } from "../../../../shared/day";

/** Creating a secret, in English. */
export function createEn(f: Format): CreateMessages {
  const { limits } = projectConfig;
  return {
    titles: { create: "Create a one-time link", ready: "The link is ready" },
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
      passphraseHint: "Optional. Your recipient will have to type it to open the secret.",
      passphraseApart: "Give it to them over the phone, and don't send it with the link.",
      passphraseShort: `A short passphrase is easy to guess. Use at least ${projectConfig.crypto.passphraseAdvisedLength} characters.`,
      passphrasePlaceholder: "Type one",
      passphraseSuggest: "Generate",
      passphraseSuggested: "Copy it or write it down before you create the link. You won't see it again after that.",
      passphraseSuggestedAnnouncement: "We've filled in a passphrase for you.",
      passphraseCopy: "Copy",
      passphraseCopied: "Copied",
      passphraseCopiedAnnouncement: "Passphrase copied.",
      passphraseCopyRefused: "Couldn't copy the passphrase. It's already selected. To copy it, press and hold it, or press Ctrl\u00a0+\u00a0C (Command\u00a0+\u00a0C on a Mac).",
      reveal: "Show the passphrase",
      local: "Encrypted before it's sent, readable only once.",
      cancel: "Cancel",
      sending: "Sending",
      waiting: "The connection dropped. Sending will resume by itself if it comes back within a minute.",
      encrypting: "Encrypting…",
      submit: "Create the link",
      submitAnswer: "Send the secret",
    },
    problem(problem, { mode, bytes, fileName }) {
      switch (problem) {
        case "empty":
          return mode === "text" ? "First, type or paste what you want to send." : "Choose a file first.";
        case "text-too-long":
          return `This text is too long: the limit is ${f.size(limits.textMaxBytes)}. Send it as a file instead.`;
        case "file-too-large":
          return `This file is over ${f.size(limits.fileMaxBytes)}, the maximum size.`;
        case "files-too-large":
          return `These files add up to ${f.size(bytes)}, which is ${f.size(bytes - limits.fileMaxBytes)} too much. Remove one or more.`;
        case "too-many-files":
          return `A link can hold up to ${limits.archiveMaxFiles} files. If you have more, put them in a .zip file first.`;
        case "folder":
          return "You can't send a whole folder. Open it and drop its files here, or zip the folder first.";
        case "file-changed":
          return `“${fileName}” has changed, or is no longer where it was. Remove it from the list, then add it again.`;
        case "passphrase-empty":
          return "Type a passphrase, or turn this option off.";
        case "session-expired":
          return "Your session has expired. Reload the page to sign in again, then start over.";
        case "blocked":
          return "This site is blocking visits from your internet connection, to protect itself from abuse. Try again later, or from a different connection.";
        case "rate-limited":
          return `You can't create more than ${limits.creationsPerMinute} secrets or requests a minute from the same internet connection. Wait a minute, then try again.`;
        case "throttled":
          return "This site has had too many visits from your internet connection in a short time. Wait a minute, then try again.";
        case "daily-limit": {
          const reopens = f.deadline(nextUtcDay(Date.now()));
          return mode === "text"
            ? `The service has received too many secrets today. It will accept new ones ${reopens}.`
            : `The service has already received too many secrets and files today to accept this one. You can try again ${reopens}.`;
        }
        case "line-limit":
          return `This site limits how much each internet connection can send in a day, and yours has reached that limit. You can try again ${f.deadline(nextUtcDay(Date.now()))}, or right now from a different connection.`;
        case "quota":
          return `The service has had too many visits today. It reopens ${f.deadline(nextUtcDay(Date.now()))}.`;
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
        title: "Drop your files to add them.",
        body: (count) => (count > 1 ? `The ${count} files you've already chosen stay in the list.` : "The file you've already chosen stays in the list."),
      },
    },
    result: {
      lead: "The link is ready",
      soft: "to send.",
      link: {
        label: "One-time link",
        qr: "QR code",
        qrLabel: "QR code for the link",
        qrHint: "Your recipient can scan it with their phone. It opens the secret just like the link, so don't show it to anyone else.",
        copy: "Copy the link",
        copied: "Copied",
        copiedAnnouncement: "Link copied.",
        share: "Share",
      },
      copyRefused: "Couldn't copy the link. It's already selected. To copy it, press and hold it, or press Ctrl\u00a0+\u00a0C (Command\u00a0+\u00a0C on a Mac).",
      file: "File",
      expires: "Expires",
      passphrase: "Passphrase",
      passphraseApart: "Share it over the phone",
      follow: "Status",
      followAction: "See if it was opened, or erase it",
      shownOnce: "The link is shown only here. Copy it before leaving the page.",
      dontTry: "Don't open the link to test it. It only works once. The status link is shown only here.",
      again: "Send another secret",
    },
  };
}
