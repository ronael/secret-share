import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { OpenMessages } from "./fr";
import { nextUtcDay } from "../../../../shared/day";
import { receiveWindowSeconds } from "../../../../shared/receive-window";

/** Opening a secret, in English. */
export function openEn(f: Format): OpenMessages {
  const { limits, name } = projectConfig;
  return {
    titles: { sealed: "Someone sent you a secret", opened: "Secret opened" },
    headings: {
      sealed: { lead: "Someone sent you", soft: "a secret to read once." },
      answer: { lead: "The answer is here.", soft: "You can open it once." },
      text: "Here's the secret.",
      downloading: { lead: "Decrypting the file", soft: "on your device." },
      failed: { lead: "The file didn't arrive.", soft: "You can try again." },
      ready: "The file is ready.",
      erased: "Our copy is erased.",
      toErase: "Our copy will be erased.",
    },
    sealed: {
      content: "Encrypted content",
      label(info) {
        if (info.kind === "text") return "Encrypted text";
        return info.approxBytes < 1_000_000 ? "Encrypted file" : `Encrypted file, about ${f.size(info.approxBytes)}`;
      },
      expires: (deadline: string) => `Expires ${deadline}`,
      passphrase: "Passphrase",
      passphraseHint: "The person who sent the link should have given it to you.",
      reveal: "Show the passphrase",
      whereFile: "Open it on the device where you want to save it.",
      whereText: "Open it on the device where you need it.",
      inApp: (platform) => `This app might lose the file. Open the link in ${platform === "ios" ? "Safari" : "Chrome"} instead.`,
      noRoom:
        "This file is too big for this tab. It hasn't been opened, and the link still works. If you're browsing privately, open this link in a normal tab. If not, free up some space on your device and try again.",
      open: "Open the secret",
      opening: "Opening…",
      passphraseProblem(problem, attemptsLeft) {
        if (problem === "passphrase-required") return "Type the passphrase you were given.";
        if (attemptsLeft === null) return "That's not the right passphrase.";
        return `That's not the right passphrase. You have ${attemptsLeft}\u00a0${attemptsLeft > 1 ? "attempts" : "attempt"} left before the secret is erased.`;
      },
      serviceProblem(problem, expiresAt) {
        switch (problem) {
          case "network":
            return "The server isn't responding. Check your connection, then try again without closing this page.";
          case "server":
            return "The service is having a problem. Try again in a moment, without closing this page.";
          case "throttled":
            return "There's too much traffic from your connection. Nothing was opened. Try again in a minute.";
          case "blocked":
            return "The service blocked your connection. Nothing was opened. Try again in a moment, or from another connection.";
          case "quota": {
            const reopening = nextUtcDay(Date.now());
            const when = f.deadline(reopening);
            if (expiresAt === null) return `The service has reached its daily limit. Come back ${when}. The secret will still be there, unless it expires before then.`;
            if (expiresAt > reopening) return `The service has reached its daily limit. The secret is still there, so come back ${when}.`;
            return `The service has reached its daily limit. It reopens ${when}, and this secret will have expired by then. Tell the person who sent it to you.`;
          }
        }
      },
    },
    help: {
      question: "What is this link?",
      intro: `Someone sent you some text or a file through ${name.display}. It's encrypted, and we can't read it, because the key is in your link.`,
      points: [
        {
          term: "We don't know who sent it",
          text: "Anyone can create a link like this one. If you weren't expecting anything, call the person first to check that it came from them.",
        },
        {
          term: "It opens only once",
          text: "If someone opened it before you, this page will say so. Let the sender know. They can see that it was opened, but not by whom.",
        },
        {
          term: "Check the address",
          text: "It starts with {address}. To read a secret, you never need to sign in or give any personal details.",
        },
      ],
    },
    answerHelp: {
      question: "Who answered?",
      intro: "We don't know. Anyone who had the link could have answered, and only the first answer is kept.",
      points: [
        {
          term: "If in doubt, call",
          text: "Ask the person if the answer really came from them. If it contains bank details, always call them at a number you already had.",
        },
        {
          term: "If it wasn't them",
          text: "Someone else got hold of your link and answered instead. Don't use that answer. Create a new request, and send it another way.",
        },
      ],
    },
    decrypted: "Decrypted on this device",
    text: {
      region: "Decrypted secret",
      hide: "Hide",
      hidden: { asked: "Secret hidden", away: "Hidden while you were away", copied: "Copied, then hidden" },
      show: "Show the secret",
      onlyHere: "You can only read it on this page now. Copy it before you close it.",
      clipboard: "It stays on your clipboard. Once you've pasted it, copy something else to replace it.",
      copy: "Copy the secret",
      copied: "Copied",
      copiedAnnouncement: "Secret copied.",
      copyValue: (label: string) => `Copy the value of “${label}”`,
      copyLine: (rank: number) => `Copy line ${rank}`,
      copyRefused: "Couldn't copy the text. It's selected, so you can copy it yourself.",
    },
    file: {
      encrypted: "Name and exact size encrypted",
      failed: (size: number) =>
        `The download stopped partway through. Keep this page open and try again. You have ${f.duration(receiveWindowSeconds(size))} from the moment you opened the secret.`,
      noRoom: (size: number) =>
        `This tab doesn't have room to keep the file. Close some other tabs, then try again here. You have ${f.duration(receiveWindowSeconds(size))} from the moment you opened the secret. If that doesn't help, ask for a new link and open it in a normal tab, not a private one.`,
      risky: "This type of file can be dangerous. Only open it if you were expecting it.",
      riskyInside: (extension) => `This archive contains a type of file that can be dangerous (.${extension}). Only open it if you were expecting it.`,
      unreadable: "We can't see everything inside this archive. Only open it if you were expecting it.",
      onlyHere: "You can only read it on this device now. Save it before you close the page.",
      notSaved: "Nothing is saved until you ask.",
      retry: "Try again",
      decrypting: "Decrypting",
      save: "Save the file",
      started: "Download started",
      shared: "Done",
      check: "Check that it's in your downloads before closing the page.",
      checkShared: "Check that it's where you put it before closing the page.",
    },
    discover: `About ${name.display}`,
    end(phase) {
      if (phase.name === "corrupt") {
        return {
          lead: "This secret can't be read.",
          soft: "It may have been altered.",
          body: "Your device couldn't decrypt it with this link. Ask the person who sent it to you for a new one.",
        };
      }
      if (phase.name === "invalid-link") {
        switch (phase.reason) {
          case "newer":
            return {
              lead: "This link is too new",
              soft: "for this page.",
              body: "It comes from a newer version of the service. Nothing was opened. Ask the person who sent it to you for a new link.",
            };
          case "damaged":
            return {
              lead: "This link is damaged.",
              soft: "It may be incomplete.",
              body: "Nothing was opened. Copy the whole link again, down to the last character, from the original message, then open it.",
            };
          case "exposed":
            return {
              lead: "This link is no longer safe.",
              soft: "An app changed it.",
              body: "By changing it, the app sent us the key it contains. The secret wasn't opened. To be safe, ask the person who sent it to you for a new link. Ask them to erase the first secret with their status link as well, because someone else could still open it. If it's a password, they should change it too.",
            };
          case "refused":
            return {
              lead: "This link doesn't work.",
              soft: "Nothing was opened.",
              body: "We don't recognize it, probably because it was changed on the way. The secret is still there. Ask the person who sent it to you to send the link again, exactly as it was.",
            };
        }
      }
      switch (phase.reason) {
        case "opened":
          return {
            lead: "This link has been used",
            soft: "and no longer works.",
            body: "If it wasn't you who opened it, tell the person who sent it to you, because someone else may have read the secret.",
          };
        case "expired":
          return {
            lead: "This secret expired",
            soft: "before it was opened.",
            body: "It was erased when its time ran out. Ask the person who sent it to you for a new link.",
          };
        case "attempts":
          return {
            lead: "This secret was erased",
            soft: "before anyone read it.",
            body: `We erase a secret after ${limits.openAttempts}\u00a0wrong passphrases, or when someone reports it to us. If you know the person who sent it to you, ask them for a new link. If those attempts weren't yours, tell them, because someone else may have had the link.`,
          };
        case "withdrawn":
          return {
            lead: "This secret was withdrawn",
            soft: "before it was opened.",
            body: "The person who sent it to you erased it before it was read. If you were expecting it, ask them for a new link.",
          };
        case "unreceived":
          return {
            lead: "The secret was erased",
            soft: "before it reached you.",
            body: `You opened it, but your device couldn't receive all of it in time. Nobody else has read it. Ask the person who sent it to you for a new link. If your connection is slow, open it on a better one.`,
          };
        case "unknown":
          return {
            lead: "This link leads nowhere.",
            soft: "It may be incomplete.",
            body: "We can't find a secret at this address. The link may be incomplete or too old. Check it, or ask for a new one.",
          };
      }
    },
  };
}
