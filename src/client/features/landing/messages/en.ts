import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { LandingMessages } from "./fr";

/** The home page and footer, in English: sentences you would say out loud, never slogans. */
export function landingEn(f: Format): LandingMessages {
  const shortest = Math.min(...projectConfig.ttl.optionsSeconds);
  const longest = Math.max(...projectConfig.ttl.optionsSeconds);
  return {
    hero: {
      lead: "Send a password",
      soft: "without leaving it lying around.",
      intro: "You send a link instead of the password. It opens once, then the password is erased. All that's left in your inbox is a link that no longer works.",
      facts: { free: "Free, no account", encrypted: "End-\u2060to-\u2060end encrypted", europe: "Stored in Europe", source: "Open source" },
      learnMore: "How it works",
      receive: { question: "Waiting for a password?", action: "Ask for it with a link" },
      viewSource: "View the source code",
    },
    demo: {
      title: "Try it here",
      nothingSent: "Nothing is sent",
      label: "Your secret",
      placeholder: "Type something",
      sample: "Door code: 4821B",
      kept: "What our server receives",
      link: "The link you would send",
      linkNote: "The key comes after the #. Browsers never send that part to the server.",
    },
    steps: {
      title: "How it works",
      mail: "A password sent by email",
      items: [
        {
          title: "You paste the password",
          body: "Before sending it, your browser encrypts it with a random key (AES-\u2060256). All we receive is a string of characters that nobody can read without that key.",
        },
        {
          title: "You send a one-\u2060time link",
          body: "The key is in the link, after the #. Browsers never send that part of an address, so we never see it. You also keep a status link, to find out whether the other one has been opened, or to erase the password if you change your mind.",
        },
        {
          title: "It opens only once",
          body: `Your recipient reads the password, and we delete our copy as soon as their browser has received it. If nobody opens the link, we delete it after the time you chose, from ${f.duration(shortest)} to ${f.duration(longest)}. {mail} stays in both mailboxes until someone deletes it.`,
        },
      ],
    },
    scene: {
      places: ["Your browser", "Your chat app", "On the recipient's side"],
      encrypts: "The code is encrypted before it's sent.",
      link: "link",
      you: "You",
      recipient: "Recipient",
      decrypted: "Decrypted with the key in the link.",
      dead: "This link no longer opens.",
      server: "Our server",
      noise: "Unreadable without the key",
      erased: "Copy erased",
    },
    received: {
      title: "Your recipient has nothing to install",
      body: "They click a button and the password appears, with no account to create. If someone opened the link before them, the page says so. They let you know, and you change the password.",
      trial: {
        visitors: { recipient: "Your recipient", stranger: "Someone else who has the link" },
        sealed: "Encrypted text",
        decrypted: "Decrypted on this device",
        late: "Already opened. This secret is gone.",
        open: "Open the secret",
        outcomes: { read: "Read", late: "Too late" },
        start: "Open the link on one side, then on the other.",
        stories: {
          recipient: {
            one: "Your recipient has read the code, and we erased our copy. Now try opening the link on the other side.",
            both: "Anyone who finds this link in an old conversation can't do anything with it anymore.",
          },
          stranger: {
            one: "Someone got there first. Now open the link on your recipient's side.",
            both: "Your recipient sees that the link has already been used. They let you know, and you change the code.",
          },
        },
        restart: "Start again",
      },
    },
    files: {
      title: "It works with files too",
      body: `Drop one or several, up to ${f.size(projectConfig.limits.fileMaxBytes)} in total. Your browser encrypts them before sending, and we can't even see their names.`,
      sampleName: "signed-contract.pdf",
      sampleSize: f.size(2_600_000),
      rounded: "size rounded to the nearest 64\u00a0KB",
      chunks: (count: number) =>
        `The file leaves in ${count} pieces of 64\u00a0KB, encrypted one by one. If one is missing, or if someone has changed one, the person opening the link is told.`,
    },
    ask: {
      title: "Waiting for someone to send you a password?",
      body: "Send them a link. They type the password on the page that opens, with no account and no app, and nobody but you can read it.",
      action: "Ask for a password",
      sample: "Office Wi-Fi: tulip-4821",
      links: {
        sent: { place: "On your client's side", name: "The link you send", right: "It lets them answer once, but not read the answer." },
        kept: { place: "On your side", name: "The link you keep", right: "It opens the answer, just once." },
      },
    },
    server: {
      title: "What a hacker would find on our server",
      record: "This is all we keep of a text waiting to be read",
      rows: {
        id: { label: "identifier", note: "Picked at random, it says nothing about the content." },
        hash: { label: "fingerprint", note: "Used to check that the person really has the link." },
        follow: { label: "status", note: "The same for your status link, which can erase but not read." },
        content: { label: "content", note: "Your encrypted text, unreadable without the key." },
        attempts: { label: "attempts", note: "How many wrong passphrases are allowed." },
        expiry: { label: "expiry", note: "After this time, the content is erased." },
      },
      neverTitle: "What they wouldn't get",
      never: ["Your text in the clear", "The name, type and exact size of a file", "The key, since it's in the link", "The passphrase, if you set one"],
      fullAccess: `Even with a copy of the whole database, they couldn't read a single secret. And once a link has been opened, all we keep for ${f.duration(projectConfig.limits.tombstoneSeconds)} is a line with no content, so the page can say why the link no longer works.`,
      limitsTitle: "What we can't prevent",
      limits: {
        device: {
          title: "Spyware reads the screen",
          body: "If it's on either device, it sees the password when it's displayed. Encryption doesn't change that.",
        },
        link: {
          title: "Someone opens the link before the right person",
          body: "Whoever clicks first reads the password. Your recipient will notice, but too late. To prevent it, add a passphrase and give it to them over the phone.",
        },
        code: {
          title: "A hacker changes this site",
          body: "On every visit, this site sends your browser the program that encrypts. A hacker who changed it could read what you send. An automatic check compares that program with the public code every day, but it wouldn't see a trap set for just a few visitors.",
        },
        traces: {
          title: "Our host sees your IP address",
          body: "Cloudflare, an American company, sees the IP address and time of every visit, as any host does. We keep no log of them, and neither of us can read what you send.",
        },
      },
      trust: "How to check a site like ours",
    },
    proof: {
      title: "Look at what we receive",
      body: "Type a word or paste a whole page. Either way, our server receives the same number of bytes, all unreadable. It can't even tell whether your text is long or short.",
      label: "Your text",
      placeholder: "Type or paste some text",
      examples: "Examples to try",
      code: { label: "A code", short: "Code", text: "4821B" },
      message: {
        label: "A message",
        short: "Message",
        text: "The door code is 4821B. The garage keys are with the neighbor, ring before eight.",
      },
      page: { label: "A page", short: "Page" },
      unpadded: (size: string) => `Without this precaution, it would receive ${size} and know the exact length of your text.`,
      once: {
        title: "What if twenty people click at the same time?",
        body: "Only one of them sees the password. A test checks this every time the code changes.",
        action: "Read the test",
      },
      daily: {
        title: "Does the site really send the published code?",
        body: "Every day, a GitHub machine rebuilds the public code and compares each file with the one on this site.",
        action: "See the checks",
      },
    },
    openSource: {
      title: "The code is public, so you can check it",
      body: "All the code is on GitHub, under the MIT license. These commands rebuild the latest version and compare it, file by file, with what the site sends you.",
      private: "On this site, creating secrets is restricted. You can install your own, on your own Cloudflare account.",
      viewSource: "View the source code",
      terminal: "Check the live version",
      expected: `If all is well, the answer says that the site matches: its files are the ones you have just built, and ${projectConfig.creation === "public" ? "two test secrets open there only once" : "the page for creating secrets is closed to anyone not admitted"}.`,
    },
    compare: {
      title: "How is it different from Onetime Secret?",
      body: "We compared these services on the same points. Depending on what you need, ours may not be the one for you.",
      caption: "Compared by us on {date}, from what each service publishes.",
      corner: "Question",
      action: "See the full comparison",
      more: "It covers more services and more questions, with the source of every answer.",
      elsewhere: "It also mentions {names}.",
    },
    closing: {
      title: "Try it for free, with no account",
      create: "Create a link",
    },
    footer: {
      license: "free software, MIT license",
      version: "Version {commit}, {checked}",
      checked: "checked every day",
      nav: "Site links",
      groups: { service: "The service", project: "The project", reading: "Guides" },
      source: "Source code",
      security: "Report a vulnerability",
      abuse: "Report an abusive link",
      legal: "Legal notice",
      create: "Send a password",
      request: "Ask for a password",
      createPrivate: "Create a secret (restricted access)",
      compare: "Compare the services",
      sentPassword: "Is it safe to email or text a password?",
      trust: "Can you trust us?",
    },
  };
}
