/** Ce que le site et son dépôt signalent d'eux-mêmes. */
import { dashboardConfig, projectConfig } from "../../../../../project/config/index";
import { utcDay } from "../../../../../shared/day";
import type { Unanswered } from "../../../core/check";
import type { RepositoryState, Run, SiteAnswer } from "../ports";

export type HealthCheck =
  | Unanswered<"site" | "integrity" | "tests">
  | { readonly name: "site"; readonly state: "fine" | "later" }
  | { readonly name: "site"; readonly state: "problem"; readonly status: number | null }
  | { readonly name: "integrity"; readonly state: "fine"; readonly at: number }
  /** Rien à contrôler avant la mise en ligne ; juste après, le premier passage est pour bientôt. */
  | { readonly name: "integrity"; readonly state: "later"; readonly online: boolean }
  | { readonly name: "integrity"; readonly state: "problem"; readonly kind: "failed"; readonly at: number; readonly url: string }
  /** `at` null : aucun passage depuis la mise en ligne. */
  | { readonly name: "integrity"; readonly state: "problem"; readonly kind: "late"; readonly at: number | null }
  | { readonly name: "tests"; readonly state: "fine" }
  | { readonly name: "tests"; readonly state: "later" }
  | { readonly name: "tests"; readonly state: "problem"; readonly url: string }
  /** L'adresse où signaler une faille, qui porte une date de fin : on n'en parle que si elle approche. */
  | { readonly name: "contact"; readonly state: "problem"; readonly expires: number };

const HOUR_MS = 60 * 60 * 1000;
const LATE_MS = dashboardConfig.alerts.checkHours * HOUR_MS;
/** Assez tôt pour repousser la date avec une mise en ligne ordinaire. */
const CONTACT_NOTICE_MS = 60 * 24 * HOUR_MS;

/** Un site qui n'a jamais été mis en ligne n'a pas à répondre. */
export function siteCheck(answer: SiteAnswer, neverOnline: boolean): HealthCheck {
  if (answer.answers) return { name: "site", state: "fine" };
  return neverOnline ? { name: "site", state: "later" } : { name: "site", state: "problem", status: answer.status };
}

/**
 * Le dernier contrôle quotidien. Un passage d'avant la dernière mise en ligne a jugé une autre
 * version : il ne dit rien de celle-ci.
 */
export function integrityCheck({ deployment, checks }: RepositoryState, now: number): HealthCheck {
  if (deployment === null) return { name: "integrity", state: "later", online: false };
  const last = checks.find(({ at }) => at >= deployment.at);
  if (last === undefined) {
    return now - deployment.at < LATE_MS ? { name: "integrity", state: "later", online: true } : { name: "integrity", state: "problem", kind: "late", at: null };
  }
  if (!last.passed) return { name: "integrity", state: "problem", kind: "failed", at: last.at, url: last.url };
  return now - last.at < LATE_MS ? { name: "integrity", state: "fine", at: last.at } : { name: "integrity", state: "problem", kind: "late", at: last.at };
}

export function testsCheck({ tests }: RepositoryState): HealthCheck {
  if (tests === null) return { name: "tests", state: "later" };
  return tests.passed ? { name: "tests", state: "fine" } : { name: "tests", state: "problem", url: tests.url };
}

export function contactChecks(now: number): readonly HealthCheck[] {
  const expires = Date.parse(projectConfig.contact.securityTxtExpires);
  return expires - now > CONTACT_NOTICE_MS ? [] : [{ name: "contact", state: "problem", expires }];
}

/** Une case de la frise des contrôles. */
export interface CheckedDay {
  /** Le jour UTC. */
  readonly day: string;
  /** `before` : rien à contrôler ce jour-là, ou pas encore. */
  readonly state: "passed" | "failed" | "absent" | "before";
}

/**
 * Un jour par case, d'après son dernier passage : un contrôle qui échoue se relance souvent le jour
 * même. Rien ne compte avant la première mise en ligne ; et aujourd'hui sans passage n'est pas une
 * absence, puisqu'il viendra.
 */
export function checkedDays({ checks, onlineSince }: RepositoryState, days: readonly string[]): readonly CheckedDay[] {
  const byDay = new Map<string, Run>();
  for (const run of checks) {
    const day = utcDay(run.at);
    if (onlineSince !== null && run.at >= onlineSince && !byDay.has(day)) byDay.set(day, run);
  }
  return days.map((day, index) => {
    const run = byDay.get(day);
    if (run !== undefined) return { day, state: run.passed ? "passed" : "failed" };
    const expected = onlineSince !== null && day > utcDay(onlineSince) && index < days.length - 1;
    return { day, state: expected ? "absent" : "before" };
  });
}
