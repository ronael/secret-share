import { projectConfig } from "../../../../project/config/index";
import type { LegalMessages } from "./fr";

const DAY = 24 * 3600;
const { limits, ttl, legal, free } = projectConfig;

/** The legal notice in English, translated from the French version. */
export function legalEn(): LegalMessages {
  const named = legal.operator !== null;
  return {
    lead: "Legal notice",
    soft: "and rules of the service",
    publisher: {
      label: "Publisher",
      name: legal.operator ?? "A private individual, not a business",
      body: named ? null : "French law lets them stay anonymous. They gave their identity to the host, which only discloses it to the courts.",
      contact: named ? "Contact address" : "Contact",
      own: legal.url === null ? null : "Their own legal notice",
    },
    software: named
      ? {
          label: "Software",
          name: "Open source, MIT license",
          body: "The publisher installed it and runs it. The software's authors have no access to this site and are not responsible for it.",
          source: "Its source code",
        }
      : null,
    host:
      legal.host === null
        ? null
        : {
            label: "Host",
            country: "United States",
            storage: "Secrets and requests are stored, encrypted, in the European Union.",
          },
    rules: {
      title: "What is forbidden",
      body: [
        "Anything the law forbids, such as malware, a phishing page, stolen data, threats or child sexual abuse material.",
        "Without the link, the publisher cannot read what is sent through this site. They can therefore only act when someone reports a link to them.",
      ],
    },
    report: {
      title: "Report a link",
      write: `Write to {email}${named ? "" : ", in French or English"}. Give the whole link, what seems illegal and why, your name (except for child sexual abuse material), and state that you are reporting it in good faith.`,
      how: `${
        named
          ? "The publisher can erase whatever the link still contains, without opening it or using its key."
          : "A person reads every report, then erases whatever the link still contains, without opening it or using its key. You get a reply once it is done."
      } The publisher does not know who created the link, so cannot notify them.`,
      answered:
        "If you already answered a request that you now want to report, the publisher cannot find your answer. Change any password it contained and, if nobody has opened it yet, erase it with your status link.",
      authorities: "Authorities can write to the same address.",
    },
    data: {
      title: "What the service keeps",
      items: [
        {
          term: "Your secret",
          text: `Your browser encrypts it before sending it, and does not send the key to the server, which therefore cannot read it. The secret is erased once read. If nobody reads it, it is erased when its time runs out (${Math.max(...ttl.optionsSeconds) / DAY} days at most), after ${limits.openAttempts} failed attempts, if you erase it yourself, or if the publisher erases it after a report.`,
        },
        {
          term: "Your request",
          text: `It waits for an answer for ${limits.requestSeconds / DAY} days at most, or until you cancel it. The answer is a secret like any other, erased once read. For ${limits.requestSeconds / DAY} days, the request also keeps, in encrypted form, what is needed to open that answer. If you add a passkey (a key that your device unlocks with your face, your fingerprint or its PIN) or a passphrase, the request also keeps an encrypted copy of your private link's key, which is erased along with it. The server receives neither the passkey nor the passphrase. It cannot read any of this, and does not know who is asking or who answers.`,
        },
        {
          term: `A ${limits.tombstoneSeconds / DAY}-day trace`,
          text: `For ${limits.tombstoneSeconds / DAY} days, the server remembers why a link no longer works (already opened, expired, erased, canceled, too many attempts), so that it can explain it to anyone who opens the link. After that, the reason is erased too.`,
        },
        {
          term: "Daily totals",
          text: `${
            legal.host === null
              ? "How many secrets and requests are created, what becomes of the secrets (opened, expired, erased), the volume of files and the number of service errors."
              : "How many secrets and requests are created, and from which countries, what becomes of the secrets (opened, expired, erased), the volume of files, the number of service errors and, roughly, how much traffic it gets."
          } These numbers are kept for ${limits.totalsDays} days, and none of them points to a secret or a person.`,
        },
        {
          term: "Your IP address",
          text: `${
            legal.host === null
              ? `It is used to limit everyone to ${limits.creationsPerMinute} secrets or requests a minute. The service keeps this count in memory, for a minute at most, and never writes your address down.`
              : `It is used to limit everyone to ${limits.creationsPerMinute} secrets or requests a minute, and to slow things down for a few seconds when too many visits come from the same connection. Cloudflare keeps these counts for a minute at most, and the service never writes your address down. Cloudflare also works out your country from it, and the service counts that country in the day's totals when you create a secret or a request.`
          } On busy days, until midnight (UTC), it keeps a number calculated from your address, so that a single connection cannot use up the daily limit. Thousands of addresses share the same number, and it changes every day.`,
        },
        {
          term: "In your browser",
          text: "The site only keeps the language you chose, the fact that you have used a passkey there (but no part of the passkey itself) and, while you open a secret or wait for an answer, the link and what it needs to pick up where you left off in the same tab. Your browser itself may keep the address of a link you opened in its history.",
        },
        {
          term: "Nothing else",
          text: "There are no accounts, no cookies and no trackers, and the service keeps no visit log.",
        },
      ],
      host:
        legal.host === null
          ? "Like any site, this one receives the IP address of each visitor. The service does not record it, but the publisher, or the company hosting their machine, can see it and keep it."
          : "Like any host, Cloudflare sees the IP address of each visitor, and handles it under {policy}. It uses these addresses to produce visit statistics (pages viewed, countries, browsers, IP addresses), which the publisher can look up for roughly the last 30 days. Cloudflare also keeps, for 30 days, a technical history used to repair the service after a failure. It therefore still holds traces of what the service has erased, but never the content of secrets.",
      policy: "its privacy policy",
      rights: `The law lets you ask to see your personal data, or to have it erased. The service keeps nothing that says who you are, so the publisher will probably not be able to tell which data is yours. If you have a question, write to {email}. You can also contact ${named ? "the data protection authority in your country" : "the CNIL, the French data protection authority"}.`,
    },
    warranty: {
      title: "No warranty",
      body: `The service ${free ? "is free, needs no account, and is" : "is"} provided as is. It may refuse a secret once the daily limit is reached, and may shut down someday.`,
    },
    updated: named ? null : "Updated December 31, 2026.",
  };
}
