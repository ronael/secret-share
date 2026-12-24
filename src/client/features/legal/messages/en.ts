import { projectConfig } from "../../../../project/config/index";
import type { LegalMessages } from "./fr";

const DAY = 24 * 3600;
const { limits, ttl } = projectConfig;

/** The legal notice in English, translated from the French version. */
export function legalEn(): LegalMessages {
  return {
    lead: "Legal notice",
    soft: "and service rules.",
    publisher: {
      label: "Publisher",
      name: "A private individual, on a non-professional basis",
      body: "French law lets them stay anonymous. They gave their identity to the host, which only discloses it to the courts.",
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
        "The publisher can't read what is stored without having its link, so they can only act on a link that someone reports to them.",
      ],
    },
    report: {
      title: "Report a link",
      write:
        "Write to {email}, in French or English. Give the whole link, what seems illegal and why, your name (except for child sexual abuse material), and state that you report it in good faith.",
      how: "A person reads every report. They destroy the link without opening it, using its identifier and never its key. You get an answer once it is done. The publisher does not know who created the link, so cannot notify them.",
      answered:
        "If you have already answered the request you are reporting, the publisher cannot find your secret. Erase it with your status link, and change what it contained.",
      authorities: "Authorities write to the same address.",
    },
    data: {
      title: "What the service keeps",
      items: [
        {
          term: "Your secret",
          text: `It's encrypted in your browser. The server never receives the key, so it can't read it. It is erased once read, when it expires (${Math.max(...ttl.optionsSeconds) / DAY} days at most), after ${limits.openAttempts} wrong passphrases, or when the person who sent it erases it.`,
        },
        {
          term: "Your secret request",
          text: `It waits for an answer for ${limits.requestSeconds / DAY} days at most, or until you cancel it. The answer is a secret like any other, erased once read; the request keeps the link to it, encrypted too, for ${limits.requestSeconds / DAY} days. If you add a passkey or a passphrase, it also keeps an encrypted copy of your private link's key, which is erased with it. The server receives neither the passkey nor the passphrase. It can't read any of this, and doesn't know who is asking or who answers.`,
        },
        {
          term: `A ${limits.tombstoneSeconds / DAY}-day trace`,
          text: "For that long, the server remembers why a link no longer works (already opened, expired, erased, cancelled, too many attempts), so that it can explain it to anyone who opens the link. After that, it forgets.",
        },
        {
          term: "Daily totals",
          text: `How many secrets and secret requests are created, how secrets end (opened, expired, erased), the volume of files, and the number of service errors. These numbers are kept for ${limits.totalsDays} days, and none of them points to a secret or a person.`,
        },
        {
          term: "Your IP address",
          text: `Only when you create a secret or a request, it keys the counter that limits everyone to ${limits.creationsPerMinute} creations a minute. Cloudflare keeps that counter for a minute; the service never writes this address down. On busy days, it keeps until midnight (UTC) a number worked out from it, so that a single connection cannot take all the room. Thousands of addresses get the same one, and it changes every day.`,
        },
        {
          term: "Nothing else",
          text: "There are no accounts, no cookies, no visitor analytics and no visit log. In your browser, the site only keeps the language you chose, the fact that you have used a passkey there (but nothing of the passkey itself) and, while you open a secret or wait for an answer, the link and what it needs to pick up in the same tab.",
        },
      ],
      host: "Like any host, Cloudflare sees the addresses that connect, and handles them under {policy}. It also keeps, for 30 days, a technical history used to repair the service after a failure. What the service has erased therefore stays in it for that long, except the content of secrets.",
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
