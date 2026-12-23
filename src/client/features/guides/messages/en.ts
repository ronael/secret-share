import type { GuidesMessages } from "./fr";

/** The day the pages cited by a row were read. After reading a single one again, give that row its own date. */
const READ = "Read on 24\u00a0December 2026";

/** The pages to read, in English. What they say about a service comes from its official pages in English. */
export function guidesEn(): GuidesMessages {
  return {
    create: "Create a secret",

    sentPassword: {
      lead: "Where does a password sent by email, SMS, WhatsApp, Slack or Teams stay?",
      soft: "And for how long?",
      intro:
        "On your side, on theirs, often on the service's servers, and sometimes in backups. It usually stays there until someone deletes it. And deleting it on your side does not always delete it on theirs.",
      table: {
        caption: "According to each service's official pages",
        corner: "Sent by",
        columns: { where: "Where it stays", howLong: "For how long", erase: "How to delete it", sources: "Source" },
        rows: [
          {
            channel: "Gmail",
            where: "In your sent mail and in their mailbox, then in Google's backups.",
            howLong: "No limit. Once deleted: 30\u00a0days in the trash, about two months in all at Google, up to six months in its backups.",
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
            howLong: "No limit. Once deleted: 30\u00a0days in deleted items, then 30\u00a0more days when it can still be recovered. At work, the administrator chooses these periods.",
            erase: "Delete it, then empty deleted items. Nothing changes on their side.",
            sources: [{ label: "Deleted items", href: "https://support.microsoft.com/en-us/outlook/mail/recover-and-restore-deleted-items-in-outlook" }],
            read: READ,
          },
          {
            channel: "SMS",
            where: "On both phones. On its way, it is not end-\u2060to-\u2060end encrypted: a third party can read it.",
            howLong: "No limit. Once deleted: 30\u00a0days in Recently Deleted on an iPhone, or in the trash of Google\u00a0Messages.",
            erase: "Delete it, then empty that folder. Nothing changes on their side: a text message cannot be taken back.",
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
            howLong: "No limit. Once deleted: 30\u00a0days in Recently Deleted.",
            erase: "Unsend it within two minutes: it also disappears on their side, with iOS\u00a016 or later. After that, you only delete your own copy.",
            sources: [
              { label: "Deleting", href: "https://support.apple.com/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Unsending", href: "https://support.apple.com/guide/iphone/iphe67195653/ios" },
              { label: "iCloud", href: "https://support.apple.com/en-us/102651" },
            ],
            read: READ,
          },
          {
            channel: "WhatsApp",
            where: "On both phones, and in their backups. With Apple or Google, these are end-\u2060to-\u2060end encrypted only if someone turned that on.",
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
            howLong: "Paid plan: no limit, unless set otherwise. Free plan: visible for 90\u00a0days, kept for a year at most.",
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
        title: "Already sent?",
        body: "Change the password first: the old one no longer opens anything, wherever it is. Then delete the message, and do not send the new one the same way.",
      },
      instead: {
        title: "What to do instead",
        steps: [
          "Call, or say it in person: nothing is written down. For the password of a file sent by email, {authority} also advises another way, such as the phone.",
          "If the access has to last, or several people need it, use a shared vault in a password manager: a change reaches everyone. When someone leaves, change the password. Better still, when possible: give access to each person's own account, without sharing anything. The {ncsc} gives the same advice.",
          "Otherwise, send a link that opens only once, like the ones from this site: once read, only a dead link is left in the conversation. Choose the shortest duration. If you add a passphrase, give it by phone.",
        ],
        authority: { label: "Ireland's data protection authority", href: "https://dataprotection.ie/en/dpc-guidance/case-studies/data-breach-notification/disclosure-due-misdirected-email-0" },
        ncsc: { label: "UK's National Cyber Security Centre", href: "https://www.ncsc.gov.uk/collection/passwords/updating-your-approach" },
      },
      useless: {
        title: "When a one-\u2060time link is no use",
        cases: [
          "The password will be needed again: they will copy it somewhere else, often into a message. A shared vault suits better.",
          "You are both already on Signal, with {signal}: a message is enough.",
          "Someone else reads the conversation the link goes into: they can open it first. You will know, but too late. Only a passphrase, given by phone, stops them.",
          "One of the two devices is infected: spyware sees what is on the screen.",
          "Someone asks you for a password when you did not expect it: send nothing, by any means. No official source will ask you for personal information by email, says the {scams}.",
        ],
        signal: { label: "messages that disappear on their own", href: "https://support.signal.org/hc/en-us/articles/360007320771" },
        scams: { label: "UK's National Cyber Security Centre", href: "https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams" },
      },
    },

    trust: {
      lead: "Can you trust a one-\u2060time link site?",
      soft: "Partly, and you can check.",
      intro:
        "You can check for yourself that it does not receive what it needs to read your secret and, sometimes, that its code is the code it publishes. But nothing tells you what it will send on your next visit. Here is how to look, on this site or on any other.",
      address: {
        title: "What comes after the “#”",
        parts: { sent: "Received by the site", kept: "Kept by your browser" },
        body: [
          "Many one-\u2060time links contain a “#”. Your browser sends the site what comes before it, {rule}. If the key that decrypts the secret is there, the site stores a text it cannot read.",
          "Without a “#”, the whole link reaches the site. If that link is enough to open the secret, the site has what it needs to read it too.",
          "A “#” does not prove everything, though: the page's program can read what comes after it, and send it. So you have to look at what leaves.",
        ],
        rule: { label: "never what comes after", href: "https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment" },
      },
      network: {
        title: "What really leaves",
        intro: "Your browser can show you what a page sends. Try it on a computer, in Chrome or Firefox, with a made-\u2060up password.",
        steps: [
          "Open the site, then the developer tools: the F12 key on Windows, Option, Command and I on a Mac. Choose the “Network” tab.",
          "Create a secret.",
          "Click each row that has just appeared, and read what is sent: “Payload” in Chrome, “Request” in Firefox.",
        ],
        expected: "You should find neither your text nor the link's key.",
        ours: "On this site, a single row appears, {row}. It sends your encrypted text, as long for a word as for a page, the duration you chose, and two fingerprints that do not give the key away. The response gives the secret's identifier: in the link, it follows “#v1.”. The key comes right after it, and is in nothing that is sent.",
      },
      code: {
        title: "The published code",
        body: [
          "When a site publishes its code, anyone can read what it does. One question remains: is it the code you receive?",
          "Ours is {source}. Every day, a GitHub machine rebuilds the live version and {daily}, file by file.",
          "You can also {visit}: your browser records what it received, and a command compares it with the published code, without asking the site for anything. You need a computer, and to be at ease in a terminal.",
        ],
        source: "on GitHub",
        daily: "compares it with this site",
        visit: "check your own visit",
      },
      limits: {
        title: "What this does not prove",
        body: [
          "All this is about a past visit. On the next one, a site can send different code. A careful attacker could even recognize the machine that checks, give it the right version, and a tampered one to everyone else.",
          "Nor can you see what the server does. If it only receives encrypted text, it cannot read the secret. But it could keep a copy, or hand it over twice.",
          "At the end of 2026, your browser does not check a site's code for you. Mozilla {mozilla}, and an experimental extension, {webcat}, does it for enrolled sites. Ours is not one of them.",
        ],
        mozilla: { label: "is trying it in a test version of Firefox", href: "https://hacks.mozilla.org/2026/05/trustworthy-javascript-for-the-open-web/" },
        webcat: { label: "WEBCAT", href: "https://addons.mozilla.org/firefox/addon/webcat/" },
      },
      promises: {
        title: "What we cannot promise",
        items: [
          "That our code will always be the right one. It is sent to you on every visit: we, the host or an intruder could send another one, and read the secrets that go through it.",
          "That experts have checked everything. No independent party has audited this site.",
          "That the host sees nothing. Cloudflare sees IP addresses and connection times, and stores the encrypted secrets in the European Union. It is an American company, which {requests}. It could hand over all of that, but not the key: it does not have it.",
        ],
        requests: { label: "receives requests from governments and courts", href: "https://www.cloudflare.com/transparency/" },
      },
      otherwise: {
        title: "If these limits bother you",
        body: "Give your secret in person, or through an application already installed on both sides: it is not downloaded again each time you use it.",
      },
    },
  };
}
