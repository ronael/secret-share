import type { GuidesMessages } from "./fr";

/** The day the pages cited by a row were read. After reading a single one again, give that row its own date. */
const READ = "Checked Dec.\u00a024, 2026";

/** The pages to read, in English. What they say about a service comes from its official pages in English. */
export function guidesEn(): GuidesMessages {
  return {
    create: "Create a link",

    sentPassword: {
      title: "Is it safe to send a password by email, text or WhatsApp?",
      intro:
        "Not really. You both keep a copy of the message, the provider often keeps one too, and some end up in backups. They usually stay until someone deletes them, and deleting your copy often doesn't delete the other person's.",
      table: {
        caption: "According to each service's official pages",
        corner: "Sent by",
        columns: { where: "Where it stays", howLong: "For how long", erase: "How to delete it", sources: "Source" },
        rows: [
          {
            channel: "Gmail",
            where: "In your sent mail and in their mailbox, then in Google's backups.",
            howLong: "No limit. Once deleted, it stays in the trash for 30\u00a0days. Google takes about two months to erase it from its servers, and up to six months from its backups.",
            erase: "Delete it, then empty the trash. Their copy stays.",
            sources: [
              { label: "Trash", href: "https://support.google.com/mail/answer/7401?hl=en" },
              { label: "Retention", href: "https://policies.google.com/technologies/retention?hl=en" },
            ],
            read: READ,
          },
          {
            channel: "Outlook.com",
            where: "In your sent items and in their mailbox.",
            howLong: "No limit. Once deleted, it stays in the Deleted Items folder for 30\u00a0days, and can still be recovered for 30\u00a0more days. At work, your IT department sets these periods.",
            erase: "Delete it, then empty the Deleted Items folder. Their copy stays.",
            sources: [{ label: "Deleted items", href: "https://support.microsoft.com/en-us/outlook/mail/recover-and-restore-deleted-items-in-outlook" }],
            read: READ,
          },
          {
            channel: "SMS",
            where: "On both phones. It isn't end-\u2060to-\u2060end encrypted, and a third party can read it on the way.",
            howLong: "No limit. Once deleted, it stays for 30\u00a0days in Recently Deleted on an iPhone, or in the trash in Google\u00a0Messages.",
            erase: "Delete it, then empty Recently Deleted or the trash. Their copy stays, because a text can't be unsent.",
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
            howLong: "No limit. Once deleted, it stays in Recently Deleted for 30\u00a0days.",
            erase: "Unsend it within two minutes. It disappears for them too, if their device runs iOS\u00a016 or later. After that, you can only delete your own copy.",
            sources: [
              { label: "Deleting", href: "https://support.apple.com/guide/iphone/iph2c9c4bfcb/ios" },
              { label: "Unsending", href: "https://support.apple.com/guide/iphone/iphe67195653/ios" },
              { label: "iCloud", href: "https://support.apple.com/en-us/102651" },
            ],
            read: READ,
          },
          {
            channel: "WhatsApp",
            where: "On both phones and in their backups. A backup on iCloud or Google is end-\u2060to-\u2060end encrypted only if the person turned that option on.",
            howLong: "No limit. A disappearing message lasts 24\u00a0hours, 7\u00a0days or 90\u00a0days, unless it was kept, forwarded or backed up.",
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
            where: "On Slack's servers, where everyone in the conversation can read it.",
            howLong: "No limit on a paid plan, unless set otherwise. On the free plan, it's visible for 90\u00a0days and kept for a year at most.",
            erase: "Delete the message, if your company allows it. The company may still keep a record.",
            sources: [
              { label: "Retention", href: "https://slack.com/intl/en-gb/help/articles/203457187" },
              { label: "Free plan", href: "https://slack.com/intl/en-gb/help/articles/27204752526611" },
              { label: "Deleting", href: "https://slack.com/intl/en-gb/help/articles/202395258" },
            ],
            read: READ,
          },
          {
            channel: "Teams",
            where: "On Microsoft's servers, where everyone in the conversation can read it.",
            howLong: "No limit, unless your company sets one.",
            erase: "Delete the message, if your company allows it. The company may still keep a hidden copy.",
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
        body: "Change the password first, and send the new one another way. That makes the old one useless, even if it's still lying around somewhere. Then delete the message.",
      },
      instead: {
        title: "Better ways to send it",
        steps: [
          "Say it over the phone or in person. Nothing is left in writing. If the password is for a file you emailed, {authority} also advises sharing it another way, such as by phone.",
          "If several of you need it, or need it for a long time, it's best to give everyone their own account, as the {ncsc} advises. If you can't, keep it in a password manager, an app that stores passwords and lets you share them. When you change it, everyone gets the new one. Change it when someone leaves, too.",
          "In any other case, send a link that opens only once, like the ones from this site or {others}. After it's been read, all that's left in the conversation is a link that no longer works. You also choose how long the link lasts: pick the shortest time that works for them. If you add a passphrase, which they'll have to type to open the link, give it to them over the phone.",
        ],
        others: "another service",
        authority: { label: "Ireland's data protection authority", href: "https://dataprotection.ie/en/dpc-guidance/case-studies/data-breach-notification/disclosure-due-misdirected-email-0" },
        ncsc: { label: "UK's National Cyber Security Centre", href: "https://www.ncsc.gov.uk/collection/passwords/updating-your-approach" },
      },
      useless: {
        title: "When a one-\u2060time link doesn't help",
        cases: [
          "The other person will need the password again later. They'll copy it somewhere else, often into a message. A password manager works better.",
          "You're both already on Signal, with {signal} turned on. A message is enough.",
          "Someone else has access to your recipient's messages. They can open the link first, and you'll find out too late. Only a passphrase given over the phone stops them.",
          "Your device or your recipient's is infected. Spyware sees what's on the screen.",
          "Someone asks you for a password out of the blue. Don't send it, and call them at their usual number. No official source will ask you for personal information by email, says the {scams}.",
        ],
        signal: { label: "disappearing messages", href: "https://support.signal.org/hc/en-us/articles/360007320771" },
        scams: { label: "UK's National Cyber Security Centre", href: "https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams" },
      },
    },

    trust: {
      title: "Can you trust a site that makes one-\u2060time links?",
      answer: "Only partly.",
      intro:
        "You can check whether a site receives what it needs to read your secret and, sometimes, whether the program it sends you is the one it publishes. But nothing guarantees that this program will be the same on your next visit. Here's how to check, and who runs this site.",
      imitators: {
        title: "Check the site's address first",
        body: "These services have imitators. In 2020, {fake} was Google's second result for Privnote, a similar service. When a message contained a Bitcoin address, the fake site replaced it with one of its own, to steal the payment. So before you paste a secret, check the page's address. Here, it's {domain}.",
        fake: { label: "a fake site", href: "https://krebsonsecurity.com/2020/06/privnotes-com-is-phishing-bitcoin-from-users-of-private-messaging-service-privnote-com/" },
      },
      address: {
        title: "Look for a “#” in the link",
        parts: { sent: "Received by the site", kept: "Kept by your browser" },
        body: [
          "Many one-\u2060time links contain a “#”. Your browser sends the site what comes before it, {rule}. If the key that decrypts the secret comes after it, the site stores text it can't read.",
          "Without a “#”, the site receives the whole link. If that link is enough to open the secret, the site can read it too. {compare}",
          "A “#” doesn't prove everything, though, because the page's code can read what comes after it and send it. So you also have to look at what goes out.",
        ],
        compare: { text: "{link} shows, service by service, who can read what you send.", label: "Our comparison" },
        rule: { label: "never what comes after", href: "https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment" },
      },
      network: {
        title: "Look at what the page sends",
        intro: "Your browser can show you. Try it on a computer, in Chrome or Firefox, with a made-\u2060up password.",
        steps: [
          "Open the site, then the developer tools, with the F12 key on Windows, or Option, Command and I on a Mac. Choose the “Network” tab.",
          "Type the made-\u2060up password and create the link.",
          "Click each row that has just appeared, and read what is sent. It's under “Payload” in Chrome and under “Request” in Firefox.",
        ],
        expected: "You should find neither your text nor the link's key.",
        ours: "On this site, the secret goes out in the row named {row}. It contains your encrypted text, the duration you chose and two check codes that don't give the key away. The encrypted text is the same size for a word and for a page. In its response, the server gives the secret's reference, which you'll find in the link after “#v1.”. The key comes right after it, and isn't in anything that is sent. You may also see a row named {service}, where the page only asks whether the service is available.",
      },
      code: {
        title: "Compare the site with its source code",
        body: [
          "A site's source code is the text of its program. When it's public, anyone can see how the site works. That only helps if it's the program you actually get.",
          "Ours is {source}. Every day, a GitHub machine rebuilds the site from that source code and {daily}, file by file.",
          "If you're comfortable in a terminal, you can also {visit}. On a computer, your browser records what it receives, then a command compares it with the published source code, without asking the site for anything.",
        ],
        source: "on GitHub",
        daily: "compares the result with this site",
        visit: "check one of your own visits",
      },
      limits: {
        title: "What these checks don't show",
        body: [
          "These checks only cover a past visit. Next time, a site can send different code. A skilled hacker could even recognize the machine doing the checking, give it the right version and send everyone else the tampered one.",
          "You can't see what the server does either. If it only receives encrypted text, it can't read the secret, but it could keep a copy, or let the link open twice.",
          "As of late 2026, your browser doesn't do these checks for you. Mozilla {mozilla}. An experimental extension, {webcat}, does them for sites that have signed up, but ours hasn't.",
        ],
        mozilla: { label: "is working on it in a test version of Firefox", href: "https://hacks.mozilla.org/2026/05/trustworthy-javascript-for-the-open-web/" },
        webcat: { label: "WEBCAT", href: "https://addons.mozilla.org/firefox/addon/webcat/" },
      },
      promises: {
        title: "What to know before you trust us",
        items: [
          "The site's code can change. It's sent to you on every visit, so we, our host or a hacker could send you different code, and read the secrets that go through it.",
          "No independent expert has checked this site yet.",
          "Our host sees some things. Cloudflare sees IP addresses and connection times, and stores the encrypted secrets in the European Union. It's an American company, which {requests}. It could hand over all of that, but not the key, since it doesn't have it.",
        ],
        requests: { label: "receives requests from governments and courts", href: "https://www.cloudflare.com/transparency/" },
      },
      keeper: {
        title: "Who runs this site",
        body: "“We” is really just one person, who pays for the site out of their own pocket. They sell nothing, and the site has no ads and no trackers. The {legal} says how to reach them.",
        legal: "legal notice",
        support: "You can buy them a coffee, but the service stays the same for everyone.",
      },
      otherwise: {
        title: "If these limits bother you",
        body: "Share your secret in person, or through an encrypted chat app you both already use, such as Signal. An installed app only changes when it's updated, while a website is sent to you again on every visit.",
      },
    },
  };
}
