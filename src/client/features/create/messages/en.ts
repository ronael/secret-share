import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { CreateMessages } from "./fr";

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
        change: "Change",
        remove: "Remove the file",
      },
      ttl: "Expires in",
      ttlHint: "If nobody opens it by then, it is erased.",
      passphrase: "Passphrase",
      passphraseHint: "Extra protection. Share it separately, never with the link.",
      passphrasePlaceholder: "Choose a phrase",
      reveal: "Show the passphrase",
      local: "Encrypted on this device before sending.",
      cancel: "Cancel",
      sending: "Sending",
      encrypting: "Encrypting…",
      submit: "Create the link",
    },
    problem(problem, mode) {
      switch (problem) {
        case "empty":
          return mode === "text" ? "Write the secret to send first." : "Choose a file first.";
        case "text-too-long":
          return `This text is over ${f.size(limits.textMaxBytes)}. For longer content, send it as a file.`;
        case "file-too-large":
          return `This file is over ${f.size(limits.fileMaxBytes)}, the maximum size.`;
        case "passphrase-empty":
          return "Choose a passphrase, or turn it off.";
        case "session-expired":
          return "Your session has expired. Reload the page to sign in again, then start over.";
        case "rate-limited":
          return `Too many secrets created at once from this connection: ${limits.creationsPerMinute} per minute at most. Try again in a minute.`;
        case "daily-limit":
          return mode === "text" ? "The service has received too many secrets today. Try again tomorrow." : "The service can't take any more files today. Try again tomorrow.";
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
      oneTime: "One-time link",
      copy: "Copy the link",
      copied: "Copied",
      copiedAnnouncement: "Link copied.",
      selected: "The link is selected. Copy it with the keyboard shortcut.",
      share: "Share",
      file: "File",
      expires: "Expires",
      passphrase: "Passphrase",
      passphraseApart: "Give it separately, never with the link",
      passphraseNone: "None",
      shownOnce: "This link is shown only here. Copy it before leaving the page.",
      again: "Create another secret",
    },
  };
}
