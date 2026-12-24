import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { OpenMessages } from "./fr";
import { nextUtcDay } from "../../../../shared/day";
import { receiveWindowSeconds } from "../../../../shared/receive-window";

/** Opening a secret, in English. */
export function openEn(f: Format): OpenMessages {
  const { limits, name } = projectConfig;
  return {
    titles: { sealed: "A secret awaits you", opened: "Secret opened" },
    headings: {
      sealed: { lead: "A secret awaits you.", soft: "It's erased once read." },
      answer: { lead: "The answer is here.", soft: "Readable only once." },
      text: "Here is the secret.",
      downloading: { lead: "Decrypting the file.", soft: "Here, on this device." },
      failed: { lead: "The file did not arrive.", soft: "You can try again." },
      ready: "The file is ready.",
      erased: "The server erased it.",
      toErase: "The server will erase it.",
    },
    sealed: {
      content: "Encrypted content",
      label(info) {
        if (info.kind === "text") return "Encrypted text";
        return info.approxBytes < 1_000_000 ? "Encrypted file" : `Encrypted file, about ${f.size(info.approxBytes)}`;
      },
      expires: (deadline: string) => `Expires ${deadline}`,
      passphrase: "Passphrase",
      passphraseHint: "The sender gave it to you separately.",
      reveal: "Show the passphrase",
      whereFile: "Open it on the device where you want to save it.",
      whereText: "Open it on the device where you need it.",
      inApp: (platform) => `This in-app browser may lose the file: open the link in ${platform === "ios" ? "Safari" : "Chrome"}.`,
      open: "Open the secret",
      opening: "Opening…",
      passphraseProblem(problem, attemptsLeft) {
        if (problem === "passphrase-required") return "Enter the passphrase the sender gave you.";
        if (attemptsLeft === null) return "This passphrase is not the right one.";
        return `This passphrase is not the right one. ${attemptsLeft}\u00a0${attemptsLeft > 1 ? "attempts" : "attempt"} left, then the secret will be erased.`;
      },
      serviceProblem(problem, expiresAt) {
        switch (problem) {
          case "network":
            return "The server is not responding. Check your connection, then try again without closing this page.";
          case "server":
            return "The service is having a problem. Try again in a moment, without closing this page.";
          case "throttled":
            return "Too many requests at once from this connection. Nothing was opened: try again in a minute.";
          case "blocked":
            return "The service refused this request. Nothing was opened: try again in a moment, or from another connection.";
          case "quota": {
            const reopening = nextUtcDay(Date.now());
            const when = f.deadline(reopening);
            if (expiresAt === null) return `The service has reached its daily limit. Come back ${when}: the secret is waiting, unless it expires before then.`;
            if (expiresAt > reopening) return `The service has reached its daily limit. The secret is still waiting: come back ${when}.`;
            return `The service has reached its daily limit. It reopens ${when}, too late for this secret: tell the person who sent it to you.`;
          }
        }
      },
    },
    help: {
      question: "What is this link?",
      intro: `Someone sent you a secret through ${name.display}. Until you open it, no one can read it, not even the service.`,
      points: [
        {
          term: "The sender is not verified",
          text: "The service does not know who created this link. If you were not expecting anything, check with the person another way before opening it.",
        },
        {
          term: "It opens only once",
          text: "If someone opened it before you, this page will tell you: let the sender know. The sender can see that it was opened, not by whom.",
        },
        {
          term: "Check the address",
          text: "It starts with {address}. To read a secret, you never need to sign in or give any personal details.",
        },
      ],
    },
    answerHelp: {
      question: "Who answered?",
      intro: "The service does not know. Anyone who had the link you sent could answer, only once.",
      points: [
        {
          term: "If in doubt, call",
          text: "Ask the person whether the answer came from them. For bank details, always do, on a phone number you already had.",
        },
        {
          term: "If it was not them",
          text: "Someone else saw your link. They could not read anything, but do not trust what they wrote: create a new request, and send it another way.",
        },
      ],
    },
    decrypted: "Decrypted on this device",
    text: {
      region: "Decrypted secret",
      hide: "Hide",
      hidden: { asked: "Secret hidden", away: "Hidden while you were away", copied: "Copied, then hidden" },
      show: "Show the secret",
      onlyHere: "It can now be read only on this page. Copy it before closing the page.",
      clipboard: "Once pasted, copy something else to clear it from the clipboard.",
      copy: "Copy the secret",
      copied: "Copied",
      copiedAnnouncement: "Secret copied.",
      copyValue: (label: string) => `Copy the value of “${label}”`,
      copyLine: (rank: number) => `Copy line ${rank}`,
      copyRefused: "Your browser refused to copy. The text is selected: copy it by hand.",
    },
    file: {
      encrypted: "Name and size encrypted",
      failed: (size: number) =>
        `The download stopped partway. You have ${f.duration(receiveWindowSeconds(size))} from opening to try again, without closing this page.`,
      risky: "This type of file can be dangerous. Only open it if you were expecting it.",
      riskyInside: (extension) => `This archive contains a type of file that can be dangerous (.${extension}). Only open it if you were expecting it.`,
      onlyHere: "It can now be read only on this device. Save it before closing the page.",
      notSaved: "Nothing is saved until you ask.",
      retry: "Try again",
      decrypting: "Decrypting",
      save: "Save the file",
      started: "Download started",
      shared: "Done",
      check: "Check that it is in your downloads before closing the page.",
      checkShared: "Check that it is where you put it before closing the page.",
    },
    discover: `Discover ${name.display}`,
    end(phase) {
      if (phase.name === "corrupt") {
        return {
          lead: "This secret can't be read.",
          soft: "It may have been altered.",
          body: "Its content no longer matches the link: decryption failed. Ask the person who sent it to you for a new link.",
        };
      }
      if (phase.name === "invalid-link") {
        switch (phase.reason) {
          case "newer":
            return {
              lead: "This link is too recent.",
              soft: "This page cannot read it.",
              body: "Nothing was opened. It comes from a newer version of the service than this one: ask the person who sent it to you for a new link.",
            };
          case "damaged":
            return {
              lead: "This link is damaged.",
              soft: "It was copied wrong.",
              body: "Nothing was opened. Copy the whole link again, down to the last character, from the original message, then open it.",
            };
          case "exposed":
            return {
              lead: "This link is no longer safe.",
              soft: "An app changed it.",
              body: "While rewriting it, the app sent its key to the server along with the address. Nothing was opened. To be safe, ask the person who sent it for a new link, and for a new secret if it is a password.",
            };
          case "refused":
            return {
              lead: "This link does not match.",
              soft: "Nothing was read.",
              body: "The server does not recognize it: it was probably changed on the way. The secret is still waiting. Ask the person who sent it to send it to you again, unchanged.",
            };
        }
      }
      switch (phase.reason) {
        case "opened":
          return {
            lead: "Already opened.",
            soft: "This secret is gone.",
            body: "If you are not the one who opened it, warn the person who sent it to you: someone else may have read it first.",
          };
        case "expired":
          return {
            lead: "This secret has expired.",
            soft: "Nobody opened it.",
            body: "It was erased when its time ran out, without being read. Ask the person who sent it to you to create a new link.",
          };
        case "attempts":
          return {
            lead: "This secret was erased.",
            soft: "Too many attempts.",
            body: `After ${limits.openAttempts}\u00a0failed attempts, it is erased as a precaution, without being read. Ask the person who sent it to you for a new link. If those attempts were not yours, tell them: someone else has had the link.`,
          };
        case "withdrawn":
          return {
            lead: "This secret was withdrawn.",
            soft: "Nobody opened it.",
            body: "The person who sent it to you erased it before it was read. If you were expecting it, ask them for a new link.",
          };
        case "unreceived":
          return {
            lead: "Time is up.",
            soft: "The secret was erased.",
            body: `You opened it, but it did not arrive in full in the time allowed to receive it. Nobody else has read it. Ask the person who sent it to you for a new link. If your connection is slow, open it on a better one.`,
          };
        case "unknown":
          return {
            lead: "This link leads nowhere.",
            soft: "Perhaps a copying error.",
            body: "No secret matches this address. The link may be incomplete, or too old: check it, or ask for a new one.",
          };
      }
    },
  };
}
