/**
 * Les deux langues du site : la détection, les mises en forme, et des
 * dictionnaires complets, sans texte vide ni français resté dans l'anglais.
 */
import { describe, expect, it } from "vitest";
import { appMessages } from "../../src/client/app/messages";
import { plainMessages } from "../../src/client/app/plain-messages";
import type { CreationProblem } from "../../src/client/core/creation-problem";
import type { PasskeyRefusal } from "../../src/client/core/passkey";
import type { ServiceProblem } from "../../src/client/core/service-problem";
import type { WatchProblem } from "../../src/client/core/watch";
import { answerMessages } from "../../src/client/features/answer/messages";
import type { AnswerEnd, ClaimProblem } from "../../src/client/features/answer/store";
import { askMessages } from "../../src/client/features/ask/messages";
import type { AskEnd, SpareProblem } from "../../src/client/features/ask/store";
import { compareMessages } from "../../src/client/features/compare/messages";
import { createMessages } from "../../src/client/features/create/messages";
import type { CreateMode, CreateProblem } from "../../src/client/features/create/store";
import { followMessages } from "../../src/client/features/follow/messages";
import type { FollowEnd } from "../../src/client/features/follow/store";
import { guidesMessages } from "../../src/client/features/guides/messages";
import { landingMessages } from "../../src/client/features/landing/messages";
import { legalMessages } from "../../src/client/features/legal/messages";
import { type EndPhase, openMessages } from "../../src/client/features/open/messages";
import type { PassphraseProblem } from "../../src/client/features/open/store";
import { serviceMessages } from "../../src/client/features/service/messages";
import type { ServiceStatus } from "../../src/client/features/service/store";
import type { Dictionary } from "../../src/client/i18n/dictionary";
import { createFormat } from "../../src/client/i18n/format";
import { arrivalLocale, detectLocale, type Locale, regionalTag } from "../../src/client/i18n/locale";
import { projectConfig, publicPages } from "../../src/project/config";
import { nextUtcDay } from "../../src/shared/day";
import { GONE_REASONS, REQUEST_GONE_REASONS, SERVICE_STATES } from "../../src/shared/protocol";
import { splitBySafari, stillFrench, strings, type Texts, untidy } from "./support/texts";

const NBSP = "\u00a0";

describe("choix de la langue", () => {
  it("prend la première langue du navigateur que parle le site", () => {
    expect(detectLocale(["de-DE", "fr-CA", "en-US"])).toBe("fr");
    expect(detectLocale(["EN-us", "fr"])).toBe("en");
  });

  it("se rabat sur la langue de secours", () => {
    expect(detectLocale(["de-DE", "it"])).toBe(projectConfig.fallbackLocale);
    expect(detectLocale([])).toBe(projectConfig.fallbackLocale);
  });

  it("garde la langue d'une adresse qui en a une, et suit ailleurs le dernier choix, puis le navigateur", () => {
    for (const page of publicPages()) {
      const own = page.locale === projectConfig.fallbackLocale ? null : page.locale;
      expect(arrivalLocale(page, "en", ["en-US"]), page.path).toBe(own ?? "en");
      expect(arrivalLocale(page, "fr", ["en-US"]), page.path).toBe(own ?? "fr");
      expect(arrivalLocale(page, null, ["fr-FR"]), page.path).toBe(own ?? "fr");
      expect(arrivalLocale(page, null, ["de-DE"]), page.path).toBe(own ?? projectConfig.fallbackLocale);
    }
    // Une adresse inconnue, ou /new.
    expect(arrivalLocale(null, null, ["fr-FR"])).toBe("fr");
  });

  it("garde la variante régionale du navigateur pour les dates", () => {
    expect(regionalTag("fr", ["en-US", "fr-ca"])).toBe("fr-CA");
    expect(regionalTag("en", ["en-us"])).toBe("en-US");
    expect(regionalTag("en", ["en", "fr-FR"])).toBe("en-US");
    expect(regionalTag("fr", ["fr-not a tag", "fr"])).toBe("fr-FR");
  });
});

describe("mises en forme", () => {
  const fr = createFormat("fr", "fr-FR");
  const en = createFormat("en", "en-US");

  it("écrit les tailles avec les unités et la virgule de chaque langue", () => {
    expect(fr.size(2_600_000)).toBe(`2,6${NBSP}Mo`);
    expect(en.size(2_600_000)).toBe(`2.6${NBSP}MB`);
    expect(fr.size(1)).toBe(`1${NBSP}octet`);
    expect(en.size(0)).toBe(`0${NBSP}bytes`);
    expect(en.bytes(65_564)).toBe(`65,564${NBSP}bytes`);
    expect(fr.bytes(65_564)).toBe(`65\u202f564${NBSP}octets`);
    expect(fr.characters(1)).toBe(`1${NBSP}caractère`);
    expect(en.characters(2500)).toBe(`2,500${NBSP}characters`);
  });

  it("dit une liste comme dans une phrase", () => {
    expect(fr.list(["Send", "Cryptgeon", "PrivSend"])).toBe("Send, Cryptgeon et PrivSend");
    expect(en.list(["Send", "Cryptgeon", "PrivSend"])).toBe("Send, Cryptgeon, and PrivSend");
  });

  it("dit les durées et les échéances proches comme on les dit", () => {
    expect(fr.duration(3600)).toBe(`1${NBSP}heure`);
    expect(en.duration(7 * 86_400)).toBe(`7${NBSP}days`);
    expect(en.duration(900)).toBe(`15${NBSP}minutes`);
    expect(fr.shortDuration(86_400)).toBe(`24${NBSP}h`);
    expect(fr.shortDuration(7 * 86_400)).toBe(`7${NBSP}j`);
    expect(en.shortDuration(7 * 86_400)).toBe(`7${NBSP}d`);
    const now = new Date(2026, 11, 19, 22, 0).getTime();
    const tomorrow = new Date(2026, 11, 20, 9, 30).getTime();
    expect(fr.deadline(tomorrow, now)).toBe("demain à 09:30");
    expect(en.deadline(tomorrow, now)).toMatch(/^tomorrow at 9:30\sAM$/);
    expect(en.deadline(new Date(2026, 11, 19, 23, 5).getTime(), now)).toMatch(/^today at 11:05\sPM$/);
    expect(fr.shortDeadline(tomorrow, now)).toBe("demain à 09:30");
    expect(fr.time(tomorrow)).toBe("09:30");
    expect(en.time(tomorrow)).toMatch(/^9:30\sAM$/);
    expect(fr.shortDeadline(new Date(2026, 11, 26, 20, 19).getTime(), now)).toMatch(/^sam\. 26 déc\.,? (à )?20:19$/);
  });
});

const SERVICE_PROBLEMS: Record<ServiceProblem, true> = { network: true, server: true, throttled: true, blocked: true, quota: true };
const SERVICE_STATUSES = ["checking", ...SERVICE_STATES, ...Object.keys(SERVICE_PROBLEMS)] as Exclude<ServiceStatus, "silent">[];
const CREATION_PROBLEMS: Record<CreationProblem, true> = {
  "session-expired": true,
  "rate-limited": true,
  "daily-limit": true,
  "line-limit": true,
  ...SERVICE_PROBLEMS,
};
const CREATE_PROBLEMS: Record<CreateProblem, true> = {
  empty: true,
  "text-too-long": true,
  "file-too-large": true,
  "files-too-large": true,
  "too-many-files": true,
  folder: true,
  "file-changed": true,
  "passphrase-empty": true,
  ...CREATION_PROBLEMS,
};
const PASSPHRASE_PROBLEMS: Record<PassphraseProblem, true> = { "passphrase-required": true, "bad-passphrase": true };
const WATCH_PROBLEMS: Record<WatchProblem, true> = { refused: true, ...SERVICE_PROBLEMS };
const PASSKEY_REFUSALS: Record<PasskeyRefusal, true> = { cancelled: true, unsupported: true };
const SPARE_PROBLEMS: Record<SpareProblem, true> = { "too-short": true, "used-up": true, ...PASSKEY_REFUSALS, ...WATCH_PROBLEMS };
const CLAIM_PROBLEMS: ClaimProblem[] = [
  ...Object.keys({ "other-passkey": true, ...PASSKEY_REFUSALS, ...WATCH_PROBLEMS }).map((name) => ({ name }) as ClaimProblem),
  ...[0, 1, 4].map((attemptsLeft) => ({ name: "wrong-passphrase" as const, attemptsLeft })),
];
const GONE = [...GONE_REASONS, "unknown" as const].map((reason) => ({ name: "gone" as const, reason }));
const END_PHASES: EndPhase[] = [
  { name: "corrupt" },
  ...(["damaged", "newer", "exposed", "refused"] as const).map((reason) => ({ name: "invalid-link" as const, reason })),
  ...GONE,
];
const FOLLOW_ENDS: FollowEnd[] = [{ name: "damaged" }, ...GONE];
const ASK_ENDS: AskEnd[] = [
  { name: "damaged" },
  { name: "exposed" },
  { name: "unreadable" },
  ...[...REQUEST_GONE_REASONS, "unknown" as const].map((reason) => ({ name: "gone" as const, reason })),
];
const ANSWER_ENDS: AnswerEnd[] = [
  { name: "damaged" },
  { name: "unsafe" },
  ...["answered" as const, ...REQUEST_GONE_REASONS, "unknown" as const].flatMap((reason) =>
    [false, true].map((lost) => ({ name: "closed" as const, reason, lost })),
  ),
];

function build<M>(dictionary: Dictionary<M>, locale: Locale): M {
  return dictionary[locale](createFormat(locale, regionalTag(locale, [])));
}

/** Tous les textes du site, ceux qui dépendent d'un nombre ou d'une date compris. */
function everyText(locale: Locale): Texts {
  const create = build(createMessages, locale);
  const open = build(openMessages, locale);
  const follow = build(followMessages, locale);
  const ask = build(askMessages, locale);
  const answer = build(answerMessages, locale);
  const landing = build(landingMessages, locale);
  const service = build(serviceMessages, locale);
  const modes: CreateMode[] = ["text", "file"];
  const context = { bytes: 112_400_000, fileName: "a.pdf" };
  const { file } = create.composer;
  const calls = {
    problems: Object.keys(CREATE_PROBLEMS).flatMap((problem) => modes.map((mode) => create.problem(problem as CreateProblem, { ...context, mode }))),
    files: [
      file.archiveName(3),
      file.removeNamed("a.pdf"),
      file.removed("a.pdf"),
      ...[1, 3].flatMap((count) => [file.added(count, "a.pdf"), create.drop.more.body(count)]),
      ...[0, 1, 3].map((count) => file.total(count, "1 KB")),
    ],
    counter: [create.composer.over("1 KB"), create.composer.usage("1 KB", "64 KB")],
    sealed: [
      open.sealed.label({ kind: "text", expiresAt: 0 }),
      open.sealed.label({ kind: "file", expiresAt: 0, approxBytes: 5_000_000 }),
      open.sealed.expires("x"),
      ...Object.keys(PASSPHRASE_PROBLEMS).flatMap((problem) => [1, 3, null].map((left) => open.sealed.passphraseProblem(problem as PassphraseProblem, left))),
      ...Object.keys(SERVICE_PROBLEMS).flatMap((problem) =>
        [0, null, Number.MAX_SAFE_INTEGER].map((expiresAt) => open.sealed.serviceProblem(problem as ServiceProblem, expiresAt)),
      ),
    ],
    ends: END_PHASES.flatMap((phase) => Object.values(open.end(phase))),
    followed: [
      follow.waiting.label({ kind: "text", expiresAt: 0 }),
      follow.waiting.label({ kind: "file", expiresAt: 0, approxBytes: 100_000 }),
      follow.waiting.label({ kind: "file", expiresAt: 0, approxBytes: 5_000_000 }),
      follow.waiting.expires("x"),
      follow.waiting.checked("x"),
      follow.waiting.lastChecked("x"),
      ...Object.keys(WATCH_PROBLEMS).map((problem) => follow.problem(problem as WatchProblem)),
      ...FOLLOW_ENDS.flatMap((phase) => Object.values(follow.end(phase))),
    ],
    asked: [
      ask.checked("x"),
      ask.lastChecked("x"),
      ...Object.keys(CREATION_PROBLEMS).map((problem) => ask.creationProblem(problem as CreationProblem)),
      ...Object.keys(WATCH_PROBLEMS).map((problem) => ask.problem(problem as WatchProblem)),
      ...Object.keys(SPARE_PROBLEMS).map((problem) => ask.ways.problem(problem as SpareProblem)),
      ask.ways.passkey.name("x"),
      ask.ways.passphrase.name("x"),
      ...ASK_ENDS.flatMap((phase) => Object.values(ask.end(phase))),
    ],
    answered: [
      ...Object.keys(WATCH_PROBLEMS).flatMap((problem) => [answer.problem(problem as WatchProblem), answer.undelivered.problem(problem as WatchProblem)]),
      ...CLAIM_PROBLEMS.map((problem) => answer.own.problem(problem)),
      ...ANSWER_ENDS.flatMap((phase) => Object.values(answer.end(phase))),
    ],
    received: [open.file.riskyInside("exe"), open.file.failed(1), open.file.noRoom(1), open.text.copyValue("x"), open.text.copyLine(2)],
    chunks: [landing.files.chunks(40)],
    unpadded: [landing.proof.unpadded("33 x")],
    light: SERVICE_STATUSES.map((status) => service.status(status)),
  };
  return [
    ...strings(build(appMessages, locale), "app"),
    ...strings(create, "create"),
    ...strings(open, "open"),
    ...strings(follow, "follow"),
    ...strings(ask, "ask"),
    ...strings(answer, "answer"),
    ...strings(build(guidesMessages, locale), "guides"),
    ...strings(landing, "landing"),
    ...strings(build(compareMessages, locale), "compare"),
    ...strings(build(legalMessages, locale), "legal"),
    ...strings(plainMessages[locale], "plain"),
    ...publicPages()
      .filter((page) => page.locale === locale)
      .flatMap(({ name, title, description }) => strings({ title, description }, `pages.${name}`)),
    ...strings(calls, "calls"),
  ];
}

describe("dictionnaires", () => {
  it.each(projectConfig.locales)("n'ont aucun texte vide ni d'espace en trop (%s)", (locale) => {
    expect(untidy(everyText(locale))).toEqual([]);
  });

  it.each(projectConfig.locales)("n'ont aucune ligne qui commencerait par « : » sur un iPhone (%s)", (locale) => {
    expect(splitBySafari(everyText(locale))).toEqual([]);
  });

  it("ne laissent pas de français dans l'anglais", () => {
    expect(stillFrench(everyText("en"))).toEqual([]);
  });

  it.each(projectConfig.locales)("montrent sur l'accueil les mots de la vraie page d'ouverture (%s)", (locale) => {
    const { trial } = build(landingMessages, locale).received;
    const open = build(openMessages, locale);
    const late = open.end({ name: "gone", reason: "opened" });
    expect(trial).toMatchObject({
      sealed: open.sealed.label({ kind: "text", expiresAt: 0 }),
      decrypted: open.decrypted,
      late: `${late.lead} ${late.soft}`,
      open: open.sealed.open,
    });
  });

  it("disent ce que pèsent des fichiers trop lourds, et ce qu'il faut en retirer", () => {
    const problem = (locale: Locale) => build(createMessages, locale).problem("files-too-large", { mode: "file", bytes: 112_400_000, fileName: "" });
    expect(problem("fr")).toMatch(/112,4\sMo en tout.* 12,4\sMo/);
    expect(problem("en")).toMatch(/112\.4\sMB.* 12\.4\sMB/);
  });

  it("disent bien les essais qui restent", () => {
    expect(build(openMessages, "fr").sealed.passphraseProblem("bad-passphrase", 1)).toContain(`1${NBSP}essai,`);
    expect(build(openMessages, "en").sealed.passphraseProblem("bad-passphrase", 3)).toContain(`3${NBSP}attempts left`);
  });

  it("ne promettent un secret pour demain que s'il est encore là à la réouverture du service", () => {
    const quota = (locale: Locale, expiresAt: number | null) => build(openMessages, locale).sealed.serviceProblem("quota", expiresAt);
    const reopening = nextUtcDay(Date.now());
    expect(quota("fr", reopening + 1)).toContain("Le secret est toujours là");
    expect(quota("fr", reopening)).toContain("ce secret aura expiré avant");
    expect(quota("fr", null)).toContain("sauf s'il expire avant");
    expect(quota("en", reopening + 1)).toContain("still there");
    expect(quota("en", reopening)).toContain("this secret will have expired by then");
    expect(quota("en", null)).toContain("unless it expires before then");
  });

  it("disent d'un moyen refusé, ou d'une phrase qui n'ouvre plus rien, qu'il reste le lien privé", () => {
    // Le serveur ne dit pas si la phrase a usé ses essais, ou si la demande n'accepte plus rien : la page ne parle
    // donc ni d'erreurs, ni d'une autre phrase, qui serait peut-être refusée aussi.
    for (const [locale, way, untrue] of [["fr", "lien privé", /erreur|autre/i], ["en", "private link", /mistake|another/i]] as const) {
      const { problem, passphrase } = build(askMessages, locale).ways;
      for (const text of [problem("used-up"), passphrase.spent]) {
        expect(text).toContain(way);
        expect(text).not.toMatch(untrue);
      }
    }
  });

  it("disent, d'un lien dont la clé est partie dans l'adresse, de faire effacer ce qui attend encore", () => {
    // Un nouveau lien ne ferme pas l'ancien : qui a vu passer cette adresse peut toujours s'en servir.
    for (const [locale, advice] of [["fr", /effacer [^.]* avec son lien de suivi/], ["en", /erase [^.]* with their status link/]] as const) {
      expect(build(openMessages, locale).end({ name: "invalid-link", reason: "exposed" }).body).toMatch(advice);
      expect(build(askMessages, locale).end({ name: "exposed" }).body).toMatch(advice);
    }
  });

  it("ne mettent en cause la connexion que si rien n'est revenu du serveur", () => {
    for (const problem of ["server", "quota"] as const) {
      const said = projectConfig.locales.flatMap((locale) => [
        build(createMessages, locale).problem(problem, { mode: "text", bytes: 0, fileName: "" }),
        build(openMessages, locale).sealed.serviceProblem(problem, null),
        build(followMessages, locale).problem(problem),
        build(askMessages, locale).problem(problem),
        build(askMessages, locale).creationProblem(problem),
        build(askMessages, locale).ways.problem(problem),
        build(answerMessages, locale).problem(problem),
        build(answerMessages, locale).undelivered.problem(problem),
        build(answerMessages, locale).own.problem({ name: problem }),
        build(serviceMessages, locale).status(problem),
      ]);
      expect(said.filter((text) => /conne[xc]/i.test(text))).toEqual([]);
    }
  });
});
