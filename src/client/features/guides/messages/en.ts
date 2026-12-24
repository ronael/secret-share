import type { GuidesMessages } from "./fr";

/** The day the pages cited by a row were read. After reading a single one again, give that row its own date. */
const READ = "Read on 24\u00a0December 2026";

/** The pages to read, in English. What they say about a service comes from its official pages in English. */
export function guidesEn(): GuidesMessages {
  return {
    create: "Create a link",

    sentPassword: {
      title: "Is it safe to send a password by email, text or WhatsApp?",
      intro:
        "It's best avoided. The message stays with you and with the other person, often on the provider's servers too, and sometimes in backups. Usually nobody deletes it for you, and when you delete it on your side, it often stays on theirs.",
      table: {
        caption: "According to each service's official pages",
        corner: "Sent by",
        columns: { where: "Where it stays", howLong: "For how long", erase: "How to delete it", sources: "Source" },
        rows: [
          {
            channel: "Gmail",
            where: "In your sent mail and in their mailbox, then in Google's backups.",
            howLong: "No limit. Once deleted, it stays 30\u00a0days in the trash, about two months in all at Google, and up to six months in its backups.",
            erase: "Delete it, then empty the trash. Nothing changes on their side.",
            sources: [
              { label: "Trash", href: "https://support.google.com/mail/answer/7401?hl=en" },
              { label: "Retention", href: "https://policies.google.com/technologies/retention?hl=en" },
            ],
            read: READ,
          },
          {
            channel: "Outlook.com",
            where: "In your sent items and in their mailbox.",
            howLong: "No limit. Once deleted, it stays 30\u00a0days in deleted items, and can still be recovered for 30\u00a0more days. At work, the administrator chooses these periods.",
            erase: "Delete it, then empty deleted items. Nothing changes on their side.",
            sources: [{ label: "Deleted items", href: "https://support.microsoft.com/en-us/outlook/mail/recover-and-restore-deleted-items-in-outlook" }],
            read: READ,
          },
          {
            channel: "SMS",
            where: "On both phones. It isn't end-\u2060to-\u2060end encrypted, and a third party can read it on the way.",
            howLong: "No limit. Once deleted, it stays 30\u00a0days in Recently Deleted on an iPhone, or in the trash of Google\u00a0Messages.",
            erase: "Delete it, then empty that folder. Nothing changes on their side, because a text message can't be taken back.",
            sources: [
              { label: "Encryption", href: "https://support.apple.com/en-us/104972" },
              { label: "iPhone", href: "https://support.apple.com/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Google\u00a0Messages", href: "https://support.google.com/messages/answer/16962293?hl=en" },
            ],
            read: READ,
          },
          {
            channel: "iMessage",
            where: "On each person's Apple devices. With iCloud Backup, Apple can also read it, unless Advanced Data Protection is on.",
            howLong: "No limit. Once deleted, it stays 30\u00a0days in Recently Deleted.",
            erase: "Unsend it within two minutes. It also disappears on their side, if their device has iOS\u00a016 or later. After that, you only delete your own copy.",
            sources: [
              { label: "Deleting", href: "https://support.apple.com/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Unsending", href: "https://support.apple.com/guide/iphone/iphe67195653/ios" },
              { label: "iCloud", href: "https://support.apple.com/en-us/102651" },
            ],
            read: READ,
          },
          {
            channel: "WhatsApp",
            where: "On both phones and in their backups. With Apple or Google, a backup is end-\u2060to-\u2060end encrypted only if someone turned that on.",
            howLong: "No limit. A disappearing message goes after 24\u00a0hours, 7\u00a0days or 90\u00a0days, unless it was kept, forwarded or backed up.",
            erase: "Choose “Delete for everyone” within two days. They may have already read it, or backed it up.",
            sources: [
              { label: "Deleting", href: "https://faq.whatsapp.com/1370476507114859/?lang=en" },
              { label: "Disappearing", href: "https://faq.whatsapp.com/673193694148537/?lang=en" },
              { label: "Backup", href: "https://faq.whatsapp.com/490592613091019/?lang=en" },
            ],
            read: READ,
          },
          {
            channel: "Slack",
            where: "On Slack's servers, for everyone in the conversation.",
            howLong: "No limit on a paid plan, unless set otherwise. On the free plan, it's visible for 90\u00a0days and kept for a year at most.",
            erase: "Delete the message, if the company allows it. It may have chosen to keep a trace.",
            sources: [
              { label: "Retention", href: "https://slack.com/intl/en-gb/help/articles/203457187" },
              { label: "Free plan", href: "https://slack.com/intl/en-gb/help/articles/27204752526611" },
              { label: "Deleting", href: "https://slack.com/intl/en-gb/help/articles/202395258" },
            ],
            read: READ,
          },
          {
            channel: "Teams",
            where: "On Microsoft's servers, for everyone in the conversation.",
            howLong: "No limit, unless the company sets one.",
            erase: "Delete the message, if the company allows it. It may have chosen to keep a hidden copy.",
            sources: [
              { label: "Retention", href: "https://learn.microsoft.com/en-us/training/modules/implement-compliance-for-microsoft-teams/03-create-manage-retention-policies" },
              { label: "Hidden copy", href: "https://learn.microsoft.com/en-us/purview/retention-policies-teams" },
              { label: "Deleting", href: "https://support.microsoft.com/en-us/teams/chat/edit-or-delete-a-sent-message-in-microsoft-teams" },
            ],
            read: READ,
          },
        ],
      },
      already: {
        title: "Already sent it?",
        body: "Change the password first. The old one is then no use to anyone, even if it's still lying around somewhere. Then delete the message, and send the new one another way.",
      },
      instead: {
        title: "Better ways to send it",
        steps: [
          "Say it over the phone or in person. Nothing is left in writing. For the password of a file sent by email, {authority} also advises using another channel, such as the phone.",
          "If several of you use it, or if it's for a long time, put it in the shared vault of a password manager. When you change it, everyone gets the new one. Change it when someone leaves, too. Best of all, when you can, is one account per person, as the {ncsc} advises.",
          "Otherwise, send a link that opens only once, like the ones from this site or {others}. After it's been read, all that's left in the conversation is a link that no longer works. Choose the shortest duration, and if you add a passphrase, give it over the phone.",
        ],
        others: "another service",
        authority: { label: "Ireland's data protection authority", href: "https://dataprotection.ie/en/dpc-guidance/case-studies/data-breach-notification/disclosure-due-misdirected-email-0" },
        ncsc: { label: "UK's National Cyber Security Centre", href: "https://www.ncsc.gov.uk/collection/passwords/updating-your-approach" },
      },
      useless: {
        title: "When a one-\u2060time link doesn't help",
        cases: [
          "The other person will need the password again later. They'll copy it somewhere else, often into a message, and a shared vault works better.",
          "You're both already on Signal, with {signal}. A message is enough.",
          "Someone else reads the conversation you send the link to. They can open it first, and you'll find out too late. Only a passphrase given over the phone stops them.",
          "One of the two devices is infected. Spyware sees what's on the screen.",
          "Someone asks you for a password out of the blue. Don't send anything, by any means. No official source will ask you for personal information by email, says the {scams}.",
        ],
        signal: { label: "messages that disappear on their own", href: "https://support.signal.org/hc/en-us/articles/360007320771" },
        scams: { label: "UK's National Cyber Security Centre", href: "https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams" },
      },
    },

    trust: {
      title: "Can you trust a one-\u2060time link site?",
      answer: "Partly, and you can check.",
      intro:
        "You can see whether a site receives your secret or its key and, sometimes, whether it runs the code it publishes. But nothing guarantees that the code will be the same on your next visit. Here's how to look, on this site or on any other.",
      imitators: {
        title: "Check the site's address first",
        body: "These services have imitators. In 2020, {fake} came second in Google when people searched for Privnote. When a message contained a Bitcoin address, it replaced it with one of its own. So before you paste a secret, read the page's address. Here, it's {domain}.",
        fake: { label: "a fake site", href: "https://krebsonsecurity.com/2020/06/privnotes-com-is-phishing-bitcoin-from-users-of-private-messaging-service-privnote-com/" },
      },
      address: {
        title: "Look for a “#” in the link",
        parts: { sent: "Received by the site", kept: "Kept by your browser" },
        body: [
          "Many one-\u2060time links contain one. Your browser sends the site what comes before it, {rule}. If the key that decrypts the secret comes after it, the site stores a text it can't read.",
          "When there isn't one, the site receives the whole link. And if that link is enough to open the secret, the site has what it needs to read it too. {compare}",
          "A “#” doesn't prove everything, though, because the page's program can read what comes after it and send it. So you also have to look at what goes out.",
        ],
        compare: { text: "{link} shows, service by service, who holds the key.", label: "Our comparison" },
        rule: { label: "never what comes after", href: "https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment" },
      },
      network: {
        title: "Look at what the page sends",
        intro: "Your browser can show you. Try it on a computer, in Chrome or Firefox, with a made-\u2060up password.",
        steps: [
          "Open the site, then the developer tools, with the F12 key on Windows, or Option, Command and I on a Mac. Choose the “Network” tab.",
          "Create a secret.",
          "Click each row that has just appeared, and read what is sent. It's under “Payload” in Chrome and under “Request” in Firefox.",
        ],
        expected: "You should find neither your text nor the link's key.",
        ours: "On this site, you'll only see one row, {row}. It contains your encrypted text, the duration you chose and two fingerprints that don't give the key away. The encrypted text is the same size for a word and for a page. The response gives the secret's identifier, which you'll find in the link after “#v1.”. The key comes right after it, and isn't in anything that is sent.",
      },
      code: {
        title: "Compare the site with its published code",
        body: [
          "When a site publishes its code, anyone can read what it does. It still has to be the code it sends you.",
          "Ours is {source}. Every day, a GitHub machine rebuilds the live version and {daily}, file by file.",
          "You can also {visit}. Your browser records what it received, then a command compares it with the published code without asking the site for anything. You need a computer, and to be comfortable in a terminal.",
        ],
        source: "on GitHub",
        daily: "compares it with this site",
        visit: "check your own visit",
      },
      limits: {
        title: "What these checks don't show",
        body: [
          "They're about a past visit. On the next one, a site can send different code. A careful hacker could even recognize the machine that checks, give it the right version and keep the tampered one for everyone else.",
          "You can't see what the server does either. If it only receives encrypted text, it can't read the secret, but it could keep a copy or hand it over twice.",
          "At the end of 2026, your browser doesn't check a site's code for you. Mozilla {mozilla}, and an experimental extension, {webcat}, does it for the sites that enrolled. Ours isn't one of them.",
        ],
        mozilla: { label: "is trying it in a test version of Firefox", href: "https://hacks.mozilla.org/2026/05/trustworthy-javascript-for-the-open-web/" },
        webcat: { label: "WEBCAT", href: "https://addons.mozilla.org/firefox/addon/webcat/" },
      },
      promises: {
        title: "What we can't promise you",
        items: [
          "That our code will always be the right one. It's sent to you on every visit. We, our host or a hacker could send different code, and read the secrets that go through it.",
          "That experts have checked everything. Nobody independent has audited this site yet.",
          "That our host sees nothing. Cloudflare sees IP addresses and connection times, and stores the encrypted secrets in the European Union. It's an American company, which {requests}. It could hand over all of that, but not the key, since it doesn't have it.",
        ],
        requests: { label: "receives requests from governments and courts", href: "https://www.cloudflare.com/transparency/" },
      },
      keeper: {
        title: "Who runs this site",
        body: "Behind this “we” is one person, who pays for the site out of their own pocket. They sell nothing, and the site has no ads and no analytics. The {legal} says how to reach them.",
        legal: "legal notice",
      },
      otherwise: {
        title: "If these limits bother you",
        body: "Give your secret in person, or through an app that's already installed on both sides. Unlike a website, it isn't downloaded again every time you use it.",
      },
    },
  };
}
