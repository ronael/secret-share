import { projectConfig } from "../../../../project/config/index";
import type { LegalMessages } from "./fr";

const DAY = 24 * 3600;
const { limits, ttl } = projectConfig;

/** The legal notice in English, translated from the French version. */
export function legalEn(): LegalMessages {
  return {
    title: "Legal notice",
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
      storage: "Encrypted secrets are stored in the European Union.",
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
      how: "A person reads every report. The link is destroyed without being opened: only the secret's identifier is used, never its key. You get an answer once it is done. The publisher does not know who created the secret, so cannot notify them.",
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
          term: `A ${limits.tombstoneSeconds / DAY}-day trace`,
          text: "The server still knows why the link no longer opens (already read, expired, erased, too many attempts), to tell anyone who arrives late. Then nothing is left.",
        },
        {
          term: "Daily totals",
          text: `How many secrets are created, how they end (opened, expired, erased), the volume of files, and how many requests failed because of the service. These are only numbers, kept for ${limits.totalsDays} days: none of them points to a secret or a person.`,
        },
        {
          term: "Your IP address",
          text: `Only when you create a secret, it keys the counter that limits everyone to ${limits.creationsPerMinute} secrets a minute. Cloudflare keeps that counter for a minute; the service never writes it down.`,
        },
        {
          term: "Nothing else",
          text: "No account, no cookie, no visitor analytics, no visit log. Your browser only remembers the language you chose.",
        },
      ],
      host: "Like any host, Cloudflare sees the addresses that connect, and handles them under {policy}.",
      policy: "its privacy policy",
      rights:
        "The service keeps nothing that identifies you, so there is nothing to access or erase. For any question, write to {email}. You can also contact the CNIL, the French data protection authority.",
    },
    warranty: {
      title: "No warranty",
      body: "The service is free, needs no account, and is provided as is. It may refuse a secret once the daily limit is reached, and could stop one day.",
    },
    updated: "Updated on 23 December 2026.",
  };
}
