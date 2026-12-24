import { projectConfig } from "../../../../project/config/index";
import type { LegalMessages } from "./fr";

const DAY = 24 * 3600;
const { limits, ttl } = projectConfig;

/** The legal notice in English, translated from the French version. */
export function legalEn(): LegalMessages {
  return {
    lead: "Legal notice.",
    soft: "And the rules of the service.",
    publisher: {
      label: "Publisher",
      name: "A private individual, on a non-professional basis",
      body: "As French law allows, they remain anonymous: they gave their identity to the host, which keeps it confidential, except from the courts.",
      contact: "Contact",
    },
    host: {
      label: "Host",
      country: "United States",
      storage: "Secrets and requests are stored, encrypted, in the European Union.",
    },
    rules: {
      title: "What is forbidden",
      body: [
        "Anything the law forbids, such as malware, a phishing page, stolen data, threats or child sexual abuse material.",
        "No one can read what is stored, not even the publisher: they can only act on a link someone reports.",
      ],
    },
    report: {
      title: "Report a link",
      write:
        "Write to {email}, in French or English. Give the whole link, what seems illegal and why, your name (except for child sexual abuse material), and state that you report it in good faith.",
      how: "A person reads every report. The link is destroyed without being opened: only its identifier is used, never its key. You get an answer once it is done. The publisher does not know who created the link, so cannot notify them.",
      answered:
        "If you have already answered the request you are reporting, the publisher cannot find your secret: erase it with your status link, and change what it contained.",
      authorities: "Authorities write to the same address.",
    },
    data: {
      title: "What the service keeps",
      items: [
        {
          term: "Your secret",
          text: `Encrypted in your browser: the server never receives the key, and cannot read it. It is erased once read, when it expires (${Math.max(...ttl.optionsSeconds) / DAY} days at most), after ${limits.openAttempts} wrong passphrases, or when the person who sent it erases it.`,
        },
        {
          term: "Your secret request",
          text: `It waits for an answer for ${limits.requestSeconds / DAY} days at most, or until you cancel it. The answer is a secret like any other, erased once read; the request keeps the link to it, encrypted too, for ${limits.requestSeconds / DAY} days. For each way back you add, passkey or passphrase, it also keeps an encrypted copy of your private link's key, erased with it. The server can read none of this; it receives neither the passkey nor the passphrase, and does not know who is asking or who answers.`,
        },
        {
          term: `A ${limits.tombstoneSeconds / DAY}-day trace`,
          text: "The server still knows why a link no longer works (already read, expired, erased, cancelled, too many attempts), to tell anyone who arrives late. Then nothing is left.",
        },
        {
          term: "Daily totals",
          text: `How many secrets and secret requests are created, how secrets end (opened, expired, erased), the volume of files, and the number of service errors. These are only numbers, kept for ${limits.totalsDays} days: none of them points to a secret or a person.`,
        },
        {
          term: "Your IP address",
          text: `Only when you create a secret or a request, it keys the counter that limits everyone to ${limits.creationsPerMinute} creations a minute. Cloudflare keeps that counter for a minute; the service never writes this address down. On busy days, it keeps until midnight (UTC) a number worked out from it, so that a single connection cannot take all the room. Thousands of addresses get the same one, and it changes every day.`,
        },
        {
          term: "Nothing else",
          text: "No account, no cookie, no visitor analytics, no visit log. In your browser, the site only keeps the language you chose, a simple mark if you used a passkey there, with nothing of the passkey itself, and, while you open a secret or wait for an answer, the link and what it takes to pick up in the same tab.",
        },
      ],
      host: "Like any host, Cloudflare sees the addresses that connect, and handles them under {policy}. It also keeps, for 30 days, a technical history used to repair the service after a failure: what the service has erased stays in it for a while, except the content of secrets.",
      policy: "its privacy policy",
      rights:
        "The service keeps nothing that identifies you, so there is nothing to access or erase. For any question, write to {email}. You can also contact the CNIL, the French data protection authority.",
    },
    warranty: {
      title: "No warranty",
      body: "The service is free, needs no account, and is provided as is. It may refuse a secret once the daily limit is reached, and could stop one day.",
    },
    updated: "Updated on 24 December 2026.",
  };
}
