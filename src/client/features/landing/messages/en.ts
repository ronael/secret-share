import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { LandingMessages } from "./fr";

/** The home page and footer, in English: sentences you would say out loud, never slogans. */
export function landingEn(f: Format): LandingMessages {
  const { checked, free, legal } = projectConfig;
  const shortest = Math.min(...projectConfig.ttl.optionsSeconds);
  const longest = Math.max(...projectConfig.ttl.optionsSeconds);
  return {
    hero: {
      lead: "Send a password",
      soft: "as a link that opens once.",
      intro: "Paste it here and send the link. Once your recipient has opened it, the password is erased. All that's left in the email or chat is a dead link.",
      facts: {
        account: free ? "Free, no account" : "No account",
        source: "Open source",
        encrypted: "End-\u2060to-\u2060end encrypted",
        storage: legal.host === null ? "Nothing to install" : "Stored in Europe",
      },
      learnMore: "How it works",
      receive: { question: "Need a password from someone?", action: "Ask for it with a link" },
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
          body: "Your browser (Chrome, Safari…) encrypts it before anything is sent: the password becomes unreadable text that only a key can unlock. We receive that text, never the key.",
        },
        {
          title: "You send the link",
          body: "The key is at the end of the link, after the #\u00a0sign. Browsers never send that part to a site, so we don't see it. You can also keep a status link, to see whether your link has been opened. Until it has, you can erase the password, for example if you sent it to the wrong person.",
        },
        {
          title: "It opens only once",
          body: `Your recipient reads the password, and we delete our copy as soon as their browser has received it. If nobody opens the link, we delete it after the time you chose, from ${f.duration(shortest)} to ${f.duration(longest)}. {mail}, on the other hand, stays in both mailboxes until someone deletes it.`,
        },
      ],
    },
    scene: {
      places: ["Your browser", "Your chat app", "On the recipient's side"],
      encrypts: "Your text is encrypted before it's sent.",
      link: "link",
      you: "You",
      recipient: "Recipient",
      decrypted: "Decrypted with the key in the link.",
      dead: "This link no longer works.",
      server: "Our server",
      noise: "Unreadable without the key",
      erased: "Copy erased",
    },
    received: {
      title: "Your recipient has nothing to install",
      body: "Tell them the link is from you. They don't need an account: they click a button, copy the password, then close the page. If they tell you the link has already been used but they never opened it, someone else did, so change the password.",
      trial: {
        visitors: { recipient: "Your recipient", stranger: "Someone else who has the link" },
        sealed: "Encrypted text",
        decrypted: "Decrypted on this device",
        late: "This link has been used and no longer works.",
        open: "Open the secret",
        outcomes: { read: "Read", late: "Too late" },
        start: "Open the secret on one side, then on the other.",
        stories: {
          recipient: {
            one: "Your recipient has read the code, and we erased our copy. Now try opening the link on the other side.",
            both: "If someone finds this link in an old conversation, it's no use to them.",
          },
          stranger: {
            one: "Someone else opened the link first. Now open it on your recipient's side.",
            both: "Your recipient sees that the link has already been used. They let you know, and you change the code.",
          },
        },
        restart: "Start again",
      },
    },
    files: {
      title: "It works with files too",
      body: `Add one or more, up to ${f.size(projectConfig.limits.fileMaxBytes)} in total. Your browser encrypts them before they're sent, and we can't even see their names.`,
      sampleName: "signed-contract.pdf",
      sampleSize: f.size(2_600_000),
      rounded: "All we see is its approximate size",
      chunks: (count: number) =>
        `This file is split into ${count} pieces, each encrypted on its own. If one is missing or has been changed, the page tells the person opening it.`,
    },
    ask: {
      title: "Need someone to send you a password?",
      body: "Send them a link. They type the password on the page that opens, no account or app needed, and we can't read it.",
      action: "Ask for a password",
      sample: "Office Wi-Fi: tulip-4821",
      links: {
        sent: { place: "On their side", name: "The link you send", right: "It lets them answer once, but not read the answer." },
        kept: { place: "On your side", name: "The link you keep", right: "It opens the answer, just once." },
      },
    },
    server: {
      title: "What a hacker would find on our server",
      record: "They'd get encrypted secrets, but not the keys. Here's what we store about a password nobody has opened yet.",
      rows: {
        id: { label: "reference", note: "Picked at random, it says nothing about the content." },
        hash: { label: "check", note: "Used to check that whoever opens the secret really has the link." },
        follow: { label: "status", note: "Used to recognize your status link, which can erase the text but not read it." },
        content: { label: "content", note: "Your encrypted text (AES-\u2060256), unreadable without the key." },
        attempts: { label: "attempts", note: "After that many failed attempts, the content is erased." },
        expiry: { label: "expiration", note: "After this time, the content is erased." },
      },
      neverTitle: "What the hacker wouldn't get",
      never: ["Your text in readable form", "The name, type and exact size of a file", "The key, which is in the link", "The passphrase, if you set one"],
      fullAccess: `Once the link has been opened, the text is erased. For ${f.duration(projectConfig.limits.tombstoneSeconds)}, we remember why the link no longer works, so the page can explain it to anyone who opens it again.`,
      limitsTitle: "What we can't prevent",
      limits: {
        device: {
          title: "Spyware reading the screen",
          body: "If it's on your device or your recipient's, it sees the password when it's displayed. Encryption doesn't change that.",
        },
        link: {
          title: "The wrong person opening the link first",
          body: "Whoever clicks first reads the password. Your recipient will usually notice, but too late. You can prevent it by adding a passphrase, which you give them over the phone.",
        },
        code: checked
          ? {
              title: "A hacker changing this site",
              body: "On every visit, this site sends your browser the program that does the encrypting. A hacker who changed it could read what you send. An automatic check looks at that program every day, but a skilled hacker could fool the check.",
            }
          : {
              title: "Someone changing this site",
              body: `On every visit, this site sends your browser the program that does the encrypting. A hacker, or the person running this site, could change it to read what you send. Don't send anything here if you don't trust ${legal.operator ?? "that person"}.`,
            },
        traces:
          legal.host === null
            ? {
                title: "Someone keeping your IP address",
                body: "Like any site, this one receives your IP address on every visit. The service doesn't record it, but the person running this site, or their hosting company, can see it and keep it. What you send is already encrypted when it gets there.",
              }
            : {
                title: "Our host seeing your IP address",
                body: "This site is hosted by Cloudflare, an American company. Like any host, it sees the IP address and time of every visit, and shows us statistics about them for roughly the last 30\u00a0days. We don't record this address ourselves, and what you send is encrypted before it gets there.",
              },
      },
      trust: "How to check this site, and who runs it",
    },
    proof: {
      title: "Look at what we receive",
      body: "Whether you send a word or a whole page, our server always receives the same amount of unreadable text. It can't even tell whether yours is long or short.",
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
      unpadded: (size: string) => `Your browser makes everything you type the same size before encrypting it. Otherwise, our server would receive ${size} and know exactly how long your text is.`,
      once: {
        title: "What if twenty people click at the same time?",
        body: "Only one of them sees the password. An automatic test checks this every time we change the site.",
        action: "Read the test",
      },
      daily: {
        title: "Does this site match its source code?",
        body: "The source code is the text of the site's program, and it's public on GitHub. Every day, a machine there rebuilds the site from that text, then compares it with the one online, file by file. Our server's own program can't be checked this way.",
        action: "See the checks",
      },
    },
    openSource: {
      title: "The site's source code is public",
      body: "All the code is on GitHub, under the MIT license. If you're comfortable with a terminal, run these commands: they rebuild the site from the code, then compare it, file by file, with what this site sends to your computer.",
      private: "On this site, only authorized people can create a link. You can install your own copy of the site, on your Cloudflare account.",
      viewSource: "View the source code",
      terminal: "Check the live version",
      expected: `If all goes well, the last command says that the site matches this code. It also ${projectConfig.creation === "public" ? "creates two test secrets, and checks that each one opens only once" : "checks that the page for creating secrets stays closed to anyone who isn't allowed in"}.`,
    },
    compare: {
      title: "How is it different from Onetime Secret and other services?",
      body: "Here are the answers to the same questions, service by service. Depending on what you need, another one may suit you better than ours.",
      caption: "As of {date}, based on what each service publishes.",
      corner: "Question",
      action: "See the full comparison",
      more: "You'll find more services and more questions there, with the source of every answer.",
      elsewhere: "We also mention {names}.",
    },
    closing: {
      title: free ? "It's free, no account needed" : "Try it, no account needed",
      create: "Create a link",
    },
    footer: {
      license: "open source, MIT license",
      version: checked ? "Version {commit}, {checked}" : "Version {commit}",
      checked: "checked every day",
      nav: "Site links",
      groups: { service: "The service", project: "The project", reading: "Guides" },
      source: "Source code",
      security: "Report a security issue",
      abuse: "Report an abusive link",
      legal: "Legal notice",
      support: "Buy me a coffee",
      create: "Send a password",
      request: "Ask for a password",
      createPrivate: "Create a link (restricted access)",
      compare: "Compare the services",
      sentPassword: "Is it safe to email or text a password?",
      trust: "Can you trust us?",
    },
  };
}
