import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { LandingMessages } from "./fr";

/** The home page and footer, in English. */
export function landingEn(f: Format): LandingMessages {
  return {
    hero: {
      lead: "One link, one read.",
      soft: "The server reads nothing.",
      intro: "Passwords, keys, files: encrypted in your browser, readable once, then erased.",
      facts: { source: "Open source", europe: "Stored in Europe", trackers: "No trackers" },
      learnMore: "How it works",
      receive: { question: "Need to receive a password?", action: "Ask for it with a link" },
      viewSource: "View the source code",
    },
    demo: {
      title: "Try it here",
      nothingSent: "Nothing is sent",
      label: "Your secret",
      placeholder: "Type something",
      sample: "Door code: 4821B",
      kept: "What the server keeps",
      link: "The link you would send",
      linkNote: "After the #, the key. Browsers never send it to the server.",
    },
    proof: {
      lead: "Don't take our word for it.",
      soft: "Check for yourself.",
      body: "Type a word or paste a page: the server always receives the same size, down to the byte. It can't guess whether your text is short or long.",
      label: "Your text",
      placeholder: "Type or paste some text",
      examples: "Examples to try",
      code: { label: "A code", short: "Code", text: "4821B" },
      message: {
        label: "A message",
        short: "Message",
        text: "The door code is 4821B. The garage keys are with the neighbor: ring before eight.",
      },
      page: { label: "A page", short: "Page" },
      unpadded: (size: string) => `Without this precaution, it would keep ${size}, and work out the exact length of your text.`,
      once: {
        title: "Twenty visitors at the same moment",
        body: "Only one gets the secret. The test plays the scene again at every change to the code.",
        action: "Read the test",
      },
      daily: {
        title: "A check every day",
        body: "A GitHub machine rebuilds the published code and compares it with this site, file by file.",
        action: "See the checks",
      },
    },
    steps: {
      lead: "The secret only travels encrypted.",
      soft: "The key never goes through the server.",
      instead: "Instead of:",
      items: [
        {
          title: "Encrypted before it leaves.",
          body: "Your browser picks a random key and uses it to encrypt the secret (AES-\u2060256). The server only receives the result: noise, the same size for every text.",
          instead: "a password pasted into a chat app, readable in the history for years.",
        },
        {
          title: "The key travels in the link.",
          body: "It sits after the #, a part of the address that browsers never send to the server. You pass the link on however you like.",
          instead: "an email that keeps the secret in plain text, on several servers at once.",
        },
        {
          title: "One read, then nothing.",
          body: "The recipient's browser fetches the noise and decrypts it with the key from the link. As soon as that is done, the server erases its copy: a second click finds nothing.",
          instead: "a shared file that stays open to anyone who finds the link.",
        },
      ],
    },
    scene: {
      places: ["Your browser", "Your chat app", "On the recipient's side"],
      encrypts: "The key encrypts your code before sending.",
      link: "link",
      you: "You",
      recipient: "Recipient",
      decrypted: "Code decrypted with the link's key.",
      dead: "This link no longer opens.",
      server: "Server",
      noise: "Noise, without the key",
      erased: "Copy erased",
    },
    received: {
      lead: "Two people, the same link.",
      soft: "Only one reads the secret.",
      body: "Your recipient has nothing to install and no account to create: they click, and they read. If someone got there first, the page tells them, and you know the password must be changed.",
      trial: {
        visitors: { recipient: "Your recipient", stranger: "Someone else, with the same link" },
        sealed: "Encrypted text",
        decrypted: "Decrypted on this device",
        late: "Already opened. This secret is gone.",
        open: "Open the secret",
        outcomes: { read: "Read once", late: "Too late" },
        start: "Open the link on one side, then on the other.",
        stories: {
          recipient: {
            one: "Your recipient read it, and the server erased its copy. What about the other person?",
            both: "There is nothing left to read: found later in a chat, this link is of no use to anyone.",
          },
          stranger: {
            one: "Someone got there first. What does your recipient see?",
            both: "They know at once that the link leaked. They tell you, and you change that code.",
          },
        },
        restart: "Start again",
      },
    },
    server: {
      lead: "Stolen, the storage yields only noise.",
      soft: "Here is what it keeps about a secret.",
      record: "The record of a text waiting to be read",
      rows: {
        id: { label: "identifier", note: "Picked at random. It says nothing about the content." },
        hash: { label: "fingerprint", note: "Proves the opener has the link, without revealing it." },
        follow: { label: "status", note: "Recognizes your status link, which can erase the secret, not read it." },
        content: { label: "content", note: "Encrypted. Without the key, noise." },
        attempts: { label: "attempts", note: "Passphrase attempts allowed before erasure." },
        expiry: { label: "expiry", note: "After this time, the content is erased." },
      },
      neverTitle: "What it never sees",
      never: ["The secret in plain text", "A file's name, type and exact size", "The key, which stays in the link", "The passphrase, if there is one"],
      fullAccess: `Even with a full copy of this storage, these records don't let anyone read a single secret. Once a secret is read, only a trace remains for ${f.duration(projectConfig.limits.tombstoneSeconds)}, without the content: it lets the page say why the link no longer works.`,
      limitsLead: "Its limits,",
      limitsSoft: "stated plainly.",
      limits: {
        device: {
          title: "An infected device",
          body: "Spyware on your computer, or on the recipient's, sees what is on the screen. No encryption can do anything about that.",
        },
        link: {
          title: "An intercepted link",
          body: "Whoever opens the link first reads the secret. The recipient will know, because they will find a link already used, and so will you, from your status link. A passphrase, given another way, closes that door.",
        },
        code: {
          title: "The code served on each visit",
          body: "Encryption depends on the code the site sends on each visit. That code is public and compared every day with the live version. This check catches a mistake or a crude change, not a careful attacker, who would serve it the right version and a tampered one to everyone else.",
        },
        traces: {
          title: "Connection traces",
          body: "Like any host, Cloudflare sees IP addresses and times. The service keeps no log of them, and neither it nor Cloudflare can read the content.",
        },
      },
    },
    files: {
      lead: "Files too.",
      soft: `Up to ${f.size(projectConfig.limits.fileMaxBytes)} in total.`,
      body: "One or more per link, encrypted piece by piece before sending. Their names, types and exact sizes travel encrypted with them.",
      sampleName: "signed-contract.pdf",
      sampleSize: f.size(2_600_000),
      rounded: "size rounded to the nearest 64\u00a0KB",
      chunks: (count: number) =>
        `${count} pieces of 64\u00a0KB, encrypted one by one. The last one carries an end mark: no piece can be altered, reordered or dropped from the end without it showing.`,
    },
    ask: {
      lead: "Need to receive a password?",
      soft: "Send a link to ask for it.",
      body: "Your client writes it on the page, with no account and no app. It is encrypted for you before it leaves: neither the service nor someone who sees the link go by can read it.",
      action: "Ask for a secret",
      sample: "Office Wi-Fi: tulip-4821",
      links: {
        sent: { place: "On your client's side", name: "The link you send", right: "It lets them write once, and read nothing." },
        kept: { place: "On your side", name: "The link you keep", right: "It alone opens the answer, only once." },
      },
    },
    openSource: {
      lead: "Open, and verifiable.",
      soft: "The code is public, and so is the live version.",
      body: "The code is published under the MIT license. Every version rebuilds identically: anyone can verify the latest deployment's signature, rebuild it and compare it, file by file, with the live site. An automatic check does it every day.",
      private: "On this site, creating secrets is restricted. The code lets you install your own, on your own Cloudflare account.",
      viewSource: "View the source code",
      terminal: "Check the live version",
      expected: "Expected result: a match; every file carries the build's fingerprint, and a secret opens there once.",
    },
    compare: {
      lead: "Other services exist.",
      soft: "Compare before you choose.",
      body: "The same questions for everyone, including the ones we lose.",
      caption: "We are the ones comparing, from what each service publishes. Answers read on {date}.",
      corner: "Question",
      action: "See the full comparison",
      more: "More questions, more services, and the source of every answer.",
      elsewhere: "Also worth knowing: {names}.",
    },
    closing: {
      lead: "Got a secret to send?",
      soft: "The link is ready in seconds.",
      create: "Create a secret",
    },
    footer: {
      license: "free software, MIT license",
      version: "Version {commit}, {checked}",
      checked: "checked every day",
      nav: "Site links",
      source: "Source code",
      security: "Report a vulnerability",
      abuse: "Report an abusive link",
      legal: "Legal notice",
      create: "Create a secret",
      request: "Ask for a secret",
      createPrivate: "Create a secret (restricted access)",
    },
  };
}
