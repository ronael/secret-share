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
      soft: "as a link that opens once.",
      intro: "Paste it here and send the link. As soon as it's opened, the password is erased. All that's left in the email or chat is a dead link.",
      facts: { free: "Free, no account", encrypted: "End-\u2060to-\u2060end encrypted", europe: "Stored in Europe", source: "Open source" },
      learnMore: "How it works",
      receive: { question: "Waiting for a password?", action: "Send a request link" },
      viewSource: "View the source code",
    },
    demo: {
      title: "Example",
      nothingSent: "Nothing is sent",
      label: "Your secret",
      placeholder: "Type something",
      sample: "Door code: 4821B",
      kept: "What our server would receive",
      link: "The link you would send",
      linkNote: "The key comes after the #. Browsers never send that part to the server.",
    },
    steps: {
      title: "How it works",
      mail: "A password sent by email",
      items: [
        {
          title: "You paste the password",
          body: "Your browser (Chrome, Safari…) encrypts it before it's sent, with a random key (AES-\u2060256). All we receive is unreadable text, without the key.",
        },
        {
          title: "You send a one-\u2060time link",
          body: "Your recipient gets the key with the link, after the #. Browsers never send that part to a site, so we don't see it. You also get a status link, where you can see if the first one has been opened. Until it has, you can erase everything if you picked the wrong person.",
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
      body: "Tell them the link is from you. They click a button, no account needed, and copy the password before closing the page. If it says the link has already been used, change the password.",
      trial: {
        visitors: { recipient: "Your recipient", stranger: "Someone else who has the link" },
        sealed: "Encrypted text",
        decrypted: "Decrypted on this device",
        late: "This link has been used and no longer works.",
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
      body: `Drop one or more, up to ${f.size(projectConfig.limits.fileMaxBytes)} in total. Your browser encrypts them first, and we can't even see their names.`,
      sampleName: "signed-contract.pdf",
      sampleSize: f.size(2_600_000),
      rounded: "size rounded up to the next 64\u00a0KB",
      chunks: (count: number) =>
        `The file is sent in ${count} pieces of 64\u00a0KB, each encrypted separately. If one is missing or has been changed, the person opening the file is told.`,
    },
    ask: {
      title: "Waiting for someone to send you a password?",
      body: "Send them a link. They type the password on the page that opens, no account or app needed, and we can't read it.",
      action: "Ask for a password",
      sample: "Office Wi-Fi: tulip-4821",
      links: {
        sent: { place: "On your client's side", name: "The link you send", right: "It lets them answer once, but not read the answer." },
        kept: { place: "On your side", name: "The link you keep", right: "It opens the answer, just once." },
      },
    },
    server: {
      title: "What a hacker would find on our server",
      record: "They'd get encrypted secrets, but not the keys. This is all we store for a password nobody has read yet.",
      rows: {
        id: { label: "identifier", note: "Picked at random, it says nothing about the content." },
        hash: { label: "hash", note: "Used to check that the person really has the link." },
        follow: { label: "status", note: "The same for your status link, which can erase but not read." },
        content: { label: "content", note: "Your encrypted text, unreadable without the key." },
        attempts: { label: "attempts", note: "After that many wrong passphrases, the content is erased." },
        expiry: { label: "expiration", note: "After this time, the content is erased." },
      },
      neverTitle: "What they wouldn't get",
      never: ["Your text in readable form", "The name, type and exact size of a file", "The key, since it's in the link", "The passphrase, if you set one"],
      fullAccess: `Once a link has been opened, all we keep for ${f.duration(projectConfig.limits.tombstoneSeconds)} is a line with no content, so the page can say why the link no longer works.`,
      limitsTitle: "What we can't prevent",
      limits: {
        device: {
          title: "Spyware reads the screen",
          body: "If it's on either device, it sees the password when it's displayed. Encryption doesn't change that.",
        },
        link: {
          title: "The wrong person opens the link first",
          body: "Whoever clicks first reads the password. Your recipient will notice, but too late. To prevent it, add a passphrase and give it to them over the phone.",
        },
        code: {
          title: "A hacker changes this site",
          body: "On every visit, this site sends your browser the code that does the encrypting. A hacker who changed it could read what you send. An automated check compares it with the public code every day, but a careful hacker could show it the right version and send you a different one.",
        },
        traces: {
          title: "Our host sees your IP address",
          body: "Cloudflare, an American company, sees the IP address and time of every visit, as any host does. We don't record them, and what you send is encrypted before it reaches either of us.",
        },
      },
      trust: "How to check this site, and who runs it",
    },
    proof: {
      title: "Look at what we receive",
      body: "Type a word or paste a whole page. Either way, our server would receive the same number of bytes, all unreadable. It couldn't even tell whether your text is long or short.",
      label: "Your text",
      placeholder: "Type or paste some text",
      examples: "Examples to try",
      code: { label: "A code", short: "Code", text: "4821B" },
      message: {
        label: "A message",
        short: "Message",
        text: "The door code is 4821B. The garage keys are with the neighbor, stop by before eight.",
      },
      page: { label: "A page", short: "Page" },
      unpadded: (size: string) => `If we didn't pad your text, it would receive ${size} and know exactly how long it is.`,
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
      title: "The site's source code is public",
      body: "All the code is on GitHub, under the MIT license. These commands rebuild the latest version and compare it, file by file, with what the site sends you.",
      private: "On this site, creating secrets is restricted. You can install your own, on your own Cloudflare account.",
      viewSource: "View the source code",
      terminal: "Check the live version",
      expected: `If all goes well, the output says the site matches. That means its files are the same as the ones you just built, and that ${projectConfig.creation === "public" ? "two test secrets each opened only once" : "the page for creating secrets is closed to anyone not admitted"}.`,
    },
    compare: {
      title: "How is it different from Onetime Secret?",
      body: "We compared these services on the same points. Depending on what you need, ours may not be the one for you.",
      caption: "As of {date}, based on what each service publishes.",
      corner: "Question",
      action: "See the full comparison",
      more: "It covers more services and more questions, with the source of every answer.",
      elsewhere: "It also mentions {names}.",
    },
    closing: {
      title: "It's free, no account needed",
      create: "Create a link",
    },
    footer: {
      license: "open source, MIT license",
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
