import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { EndCopy, OpenMessages } from "./fr";
import { nextUtcDay } from "../../../../shared/day";
import { receiveWindowSeconds } from "../../../../shared/receive-window";

/** Opening a secret, in English. */
export function openEn(f: Format): OpenMessages {
  const { limits, name } = projectConfig;
  return {
    titles: { sealed: "Someone sent you a secret", opened: "Secret opened" },
    headings: {
      sealed: { lead: "Someone sent you a secret.", soft: "It opens only once." },
      answer: { lead: "The answer is here.", soft: "It opens only once." },
      text: "Here's the secret.",
      downloading: { lead: "Decrypting the file", soft: "on your device." },
      failed: { lead: "The file didn't arrive.", soft: "You can try again." },
      noRoom: { lead: "There isn't enough room", soft: "to keep the file." },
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
      where(kind, source) {
        if (source === "asked-here") return "It can only be opened in this tab, so don't close it.";
        return kind === "file" ? "Open it on the device where you want to save it." : "Open it on the device where you need it.";
      },
      inApp(platform, source) {
        const browser = platform === "ios" ? "Safari" : "Chrome";
        switch (source) {
          case "sent":
            return `This app might lose the file. Open the link in ${browser} instead.`;
          case "asked":
            return `This app might lose the file. Reopen your request in ${browser} instead.`;
          case "asked-here":
            return `This app might lose the file. Create a new request in ${browser} instead.`;
        }
      },
      noRoom(source) {
        switch (source) {
          case "sent":
            return "This file is too big for this tab. It hasn't been opened, and the link still works. If you're browsing privately, open this link in a normal tab. If not, free up some space on your device and try again.";
          case "asked":
            return "This file is too big for this tab. It hasn't been opened, and the answer is still waiting. If you're browsing privately, reopen your request in a normal tab. If not, free up some space on your device and try again.";
          case "asked-here":
            return "This file is too big for this tab. It hasn't been opened, but this answer can only be opened here. Free up some space on your device and try again. If that doesn't help, create a new request in a normal tab.";
        }
      },
      open: "Open the secret",
      opening: "Opening…",
      passphraseProblem(problem, attemptsLeft) {
        if (problem === "passphrase-required") return "Type the passphrase you were given.";
        if (attemptsLeft === null) return "That's not the right passphrase.";
        return `That's not the right passphrase. You have ${attemptsLeft}\u00a0${attemptsLeft > 1 ? "attempts" : "attempt"} left before the secret is erased.`;
      },
      serviceProblem(problem, expiresAt, lostTry) {
        switch (problem) {
          case "network":
            return "The server isn't responding. Check your connection, then try again without closing this page.";
          case "server":
            return "The service is having a problem. Try again in a moment, without closing this page.";
          case "throttled":
            return `This site has had too many visits from your internet connection in a short time. ${lostTry ? "Wait a minute, then try again without closing this page." : "Nothing was opened. Wait a minute, then try again."}`;
          case "blocked":
            return `This site is blocking visits from your internet connection, to protect itself from abuse. ${lostTry ? "Try again later or from a different connection, without closing this page." : "Nothing was opened. Try again later, or from a different connection."}`;
          case "quota": {
            const reopening = nextUtcDay(Date.now());
            const reopens = `The service has had too many visits today. It reopens ${f.deadline(reopening)}`;
            if (expiresAt !== null && expiresAt <= reopening) return `${reopens}, and this secret will have expired by then. Tell the person who sent it to you.`;
            if (lostTry) return `${reopens}. Keep this page open, and try again then. If the secret is gone, ask the person to send it again.`;
            if (expiresAt === null) return `${reopens}. Nothing was opened. You can open the secret then, unless it expires before then.`;
            return `${reopens}. The secret is still there, and you can open it then.`;
          }
        }
      },
    },
    help: {
      question: "What is this link?",
      intro: `Someone sent you some text or a file through ${name.display}. It's encrypted, and only your link can unlock it, so we can't read it.`,
      points: [
        {
          term: "We don't know who sent it",
          text: "Anyone can create a link like this one. If you weren't expecting anything, first call the person it seems to come from, and ask if they really sent it.",
        },
        {
          term: "It opens only once",
          text: "If someone opened it before you, this page will say so. Let the sender know. They can see that it was opened, but not by whom.",
        },
        {
          term: "Check the address",
          text: "The address of this page should start with {address}. To read a secret, you never need to sign in or give any personal details.",
        },
      ],
    },
    answerHelp: {
      question: "Who answered?",
      intro: "We don't know. Anyone who had the link could have answered, and only the first answer is kept.",
      points: [
        {
          term: "If in doubt, call",
          text: "Ask the person if the answer really came from them. If it contains bank details, always call them, at a number you already have.",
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
      onlyHere: "This page is now the only place you can read it. Copy it before you close the page.",
      clipboard: "Once you've pasted the secret, copy something else so it doesn't stay on your clipboard.",
      copy: "Copy the secret",
      copied: "Copied",
      copiedAnnouncement: "Secret copied.",
      copyValue: (label: string) => `Copy the value of “${label}”`,
      copyLine: (rank: number) => `Copy line ${rank}`,
      copyRefused: "Couldn't copy the text. It's already selected. To copy it, press and hold it, or press Ctrl\u00a0+\u00a0C (Command\u00a0+\u00a0C on a Mac).",
    },
    file: {
      encrypted: "Its name is still encrypted",
      failed: (size: number) =>
        `The download stopped partway through. Try again without closing this page. You have ${f.duration(receiveWindowSeconds(size))} from the moment you opened the secret.`,
      noRoom(size, source) {
        const last = source === "sent" ? "ask for a new link and open it" : "create a new request";
        return `This tab doesn't have room to keep the file. Close some other tabs, then try again here. You have ${f.duration(receiveWindowSeconds(size))} from the moment you opened the secret. If that doesn't help, ${last} in a normal tab, not a private one.`;
      },
      risky: "This type of file can be dangerous. Only open it if you were expecting it.",
      riskyInside: (extension) => `This compressed file contains a type of file that can be dangerous (.${extension}). Only open it if you were expecting it.`,
      unreadable: "It's not possible to see everything inside this compressed file. Only open it if you were expecting it.",
      onlyHere: "This page is now the only place you can open the file. Save it before you close the page.",
      notSaved: "The file isn't saved on your device yet.",
      retry: "Try again",
      decrypting: "Decrypting",
      save: "Save the file",
      started: "Download started",
      shared: "Done",
      check: "Before you close the page, check that the file is in your downloads.",
      checkShared: "Before you close the page, check that the file is where you saved it.",
    },
    discover: `About ${name.display}`,
    anotherRequest: "Create a new request",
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
              lead: "This page can't open",
              soft: "this link.",
              body: "It was created by a newer version of the site. Nothing was opened. Ask the person who sent it to you for a new link.",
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
              soft: "It was changed on the way.",
              body: "An email, chat or other app changed it. Because of that, we received the key that unlocks the secret, which should never happen. Nothing was opened. To be safe, ask the person who sent it to you for a new link. Also ask them to erase this secret with their status link, because someone else could still open it. If it's a password, they should change it too.",
            };
          case "refused":
            return {
              lead: "This link doesn't work.",
              soft: "It must have been changed.",
              body: "The secret is still there, but this link isn't enough to open it. Ask the person who sent it to you to send the original link again, exactly as it was.",
            };
        }
      }
      switch (phase.reason) {
        case "opened":
          return {
            lead: "This link has been used",
            soft: "and no longer works.",
            body: "If you've already opened it, that's normal, because it opens only once. If you still need the secret, ask the person who sent it to you for a new link. If it wasn't you, let them know, because someone else may have read the secret.",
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
            body: `Either someone tried to open it ${limits.openAttempts}\u00a0times without success, for example with the wrong passphrase, or this link was reported to us. If you know the person who sent it to you, ask them for a new link. If those attempts weren't yours, tell them that too, because someone else may have had the link.`,
          };
        case "withdrawn":
          return {
            lead: "This secret was erased",
            soft: "by the person who sent it.",
            body: "Nobody had opened it. If you were expecting it, ask that person for a new link.",
          };
        case "unreceived":
          return {
            lead: "The secret was erased",
            soft: "before it reached you.",
            body: "You opened it, but it wasn't received and saved in time. Nobody else has read it. Ask the person who sent it to you for a new link. If your connection is slow, use a better one to open the new link.",
          };
        case "unknown":
          return {
            lead: "This link leads nowhere.",
            soft: "We can't find any secret.",
            body: "The link may be incomplete or too old. Check it, or ask the person who sent it to you for a new one.",
          };
      }
    },
    answerEnd(phase): EndCopy {
      const again = "Create a new request, and ask the person to answer again.";
      if (phase.name !== "gone") {
        return { lead: "This answer can't be read.", soft: "It may have been altered.", body: `Your device couldn't open it. ${again}` };
      }
      switch (phase.reason) {
        case "opened":
          return {
            lead: "Answer already opened.",
            soft: "It opens only once.",
            body: "If you've already opened it, that's normal. If you still need it, create a new request. If it wasn't you, tell the person who answered, because someone else may have read the secret.",
          };
        case "expired":
          return { lead: "This answer expired", soft: "before it was opened.", body: `It was erased when its time ran out. ${again}` };
        case "attempts":
          return {
            lead: "This answer was erased",
            soft: "before anyone read it.",
            body: `Either it was reported to us, or someone tried to open it ${limits.openAttempts}\u00a0times without the right link. ${again}`,
          };
        case "withdrawn":
          return {
            lead: "This answer was erased",
            soft: "by the person who sent it.",
            body: "Nobody had opened it. If you still need an answer, create a new request.",
          };
        case "unreceived":
          return {
            lead: "This answer was erased",
            soft: "before it reached you.",
            body: `You opened it, but it wasn't received and saved in time. Nobody else has read it. ${again} If your connection is slow, use a better one next time.`,
          };
        case "unknown":
          return { lead: "We can't find this answer.", soft: "It doesn't lead to any secret.", body: again };
      }
    },
  };
}
