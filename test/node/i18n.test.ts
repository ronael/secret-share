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
import type { PhotosMeant } from "../../src/client/features/create/messages/fr";
import type { Clue } from "../../src/client/features/create/photo/read-photo";
import type { CreateMode, CreateProblem } from "../../src/client/features/create/store";
import { followMessages } from "../../src/client/features/follow/messages";
import type { FollowEnd } from "../../src/client/features/follow/store";
import { guidesMessages } from "../../src/client/features/guides/messages";
import { landingMessages } from "../../src/client/features/landing/messages";
import { legalMessages } from "../../src/client/features/legal/messages";
import { type EndPhase, openMessages, type Source } from "../../src/client/features/open/messages";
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
  "photo-not-cleaned": true,
  "photo-hides-part": true,
  "photo-not-stamped": true,
  "stamped-too-large": true,
  "watermark-empty": true,
  "passphrase-empty": true,
  ...CREATION_PROBLEMS,
};
const PHOTOS_MEANT = Object.keys({ only: true, one: true, several: true } satisfies Record<PhotosMeant, true>) as PhotosMeant[];
const PHOTO_CLUES: Clue[][] = [["place"], ["date"], ["device"], ["place", "date"], ["place", "device"], ["date", "device"], ["place", "date", "device", "other"], ["date", "video", "other"], ["video", "other"], ["other"], []];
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
const SOURCES = Object.keys({ sent: true, asked: true, "asked-here": true } satisfies Record<Source, true>) as Source[];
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
    problems: Object.keys(CREATE_PROBLEMS).flatMap((problem) =>
      modes.flatMap((mode) => [1, 3].map((photos) => create.problem(problem as CreateProblem, { ...context, mode, photos }))),
    ),
    files: [
      file.archiveName(3),
      file.removeNamed("a.pdf"),
      file.removed("a.pdf"),
      ...[1, 3].flatMap((count) => [file.added(count, "a.pdf"), create.drop.more.body(count)]),
      ...[0, 1, 3].map((count) => file.total(count, "1 KB")),
    ],
    counter: [create.composer.over("1 KB"), create.composer.usage("1 KB", "64 KB")],
    photos: PHOTOS_MEANT.flatMap((meant) => PHOTO_CLUES.map((clues) => create.composer.photos.tells(meant, new Set(clues)))),
    sealed: [
      open.sealed.label({ kind: "text", expiresAt: 0 }),
      open.sealed.label({ kind: "file", expiresAt: 0, approxBytes: 5_000_000 }),
      open.sealed.expires("x"),
      ...Object.keys(PASSPHRASE_PROBLEMS).flatMap((problem) => [1, 3, null].map((left) => open.sealed.passphraseProblem(problem as PassphraseProblem, left))),
      ...Object.keys(SERVICE_PROBLEMS).flatMap((problem) =>
        [0, null, Number.MAX_SAFE_INTEGER].flatMap((expiresAt) =>
          [false, true].map((lostTry) => open.sealed.serviceProblem(problem as ServiceProblem, expiresAt, lostTry)),
        ),
      ),
      ...SOURCES.flatMap((source) => [
        open.sealed.where("text", source),
        open.sealed.where("file", source),
        open.sealed.inApp("ios", source),
        open.sealed.inApp("android", source),
        open.sealed.noRoom(source),
        open.file.noRoom(1, source),
      ]),
    ],
    ends: END_PHASES.flatMap((phase) => [open.end(phase), open.answerEnd(phase)].flatMap((end) => Object.values(end))),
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
    received: [open.file.riskyInside("exe"), open.file.failed(1), open.text.copyValue("x"), open.text.copyLine(2)],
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

  it("disent d'une photo ce qu'on y a trouvé, et rien de plus", () => {
    const [fr, en] = [build(createMessages, "fr").composer.photos, build(createMessages, "en").composer.photos];
    const all = new Set<Clue>(["place", "date", "device", "other"]);
    expect(fr.tells("only", all)).toBe("Cette photo dit où et quand elle a été prise, et avec quel appareil.");
    expect(en.tells("only", all)).toBe("This photo says where and when it was taken, and with which device.");
    expect(fr.tells("one", new Set(["date"]))).toBe("Une de ces photos dit quand elle a été prise.");
    expect(en.tells("one", new Set(["date"]))).toBe("One of these photos says when it was taken.");
    expect(fr.tells("several", new Set(["device"]))).toBe("Ces photos disent avec quel appareil elles ont été prises.");
    expect(en.tells("several", new Set(["device"]))).toBe("These photos say which device they were taken with.");
    expect(fr.tells("only", new Set(["other"]))).toBe("Cette photo contient des informations qui ne se voient pas.");
    expect(en.tells("several", new Set(["other"]))).toBe("These photos contain information you can't see.");
    // La vidéo d'une photo animée s'en va avec le reste : autant le savoir avant.
    expect(fr.tells("several", new Set(["date", "video", "other"]))).toBe("Ces photos disent quand elles ont été prises. Une courte vidéo s'y trouve aussi.");
    expect(en.tells("only", new Set(["video", "other"]))).toBe("This photo contains information you can't see. There's a short video in there too.");
    // On n'a pas su la lire : rien ne dit qu'elle en contient.
    expect(fr.tells("only", new Set())).toBe("Cette photo contient peut-être des informations qui ne se voient pas.");
    expect(fr.tells("several", new Set())).toBe("Ces photos contiennent peut-être des informations qui ne se voient pas.");
    expect(en.tells("only", new Set())).toBe("This photo may contain information you can't see.");
  });

  it("préviennent qu'une photo illisible ne part pas seule telle quelle, si d'autres sont choisies : l'option vaut pour toutes", () => {
    const problem = (locale: Locale, photos: number) => build(createMessages, locale).problem("photo-not-cleaned", { mode: "file", bytes: 1000, fileName: "a.jpg", photos });
    expect(problem("fr", 1)).toBe(`On n'a pas su retirer les informations cachées de «${NBSP}a.jpg${NBSP}». Retirez ce fichier de la liste, ou désactivez l'option pour l'envoyer tel quel.`);
    expect(problem("fr", 2)).toBe(
      `On n'a pas su retirer les informations cachées de «${NBSP}a.jpg${NBSP}». Retirez ce fichier de la liste, ou désactivez l'option${NBSP}: toutes vos photos partiront alors avec leurs informations cachées.`,
    );
    expect(problem("en", 1)).toBe("We couldn't remove the hidden information from “a.jpg”. Take this file off the list, or turn the option off to send it as it is.");
    expect(problem("en", 2)).toBe("We couldn't remove the hidden information from “a.jpg”. Take this file off the list, or turn the option off: all your photos will then be sent with their hidden information.");
  });

  it("disent d'une photo recadrée que la partie coupée est encore là, et comment s'en défaire", () => {
    const problem = (locale: Locale) => build(createMessages, locale).problem("photo-hides-part", { mode: "file", bytes: 1000, fileName: "a.avif", photos: 1 });
    expect(problem("fr")).toBe(`La photo «${NBSP}a.avif${NBSP}» a été recadrée, mais la partie coupée est encore dans le fichier. Faites-\u2060en une capture d'écran, et choisissez-\u2060la à sa place.`);
    expect(problem("en")).toBe("The photo “a.avif” was cropped, but the part cut out is still in the file. Take a screenshot of the photo, and choose that instead.");
  });

  it("disent ce que pèsent des fichiers trop lourds, et ce qu'il faut en retirer", () => {
    const problem = (locale: Locale) => build(createMessages, locale).problem("files-too-large", { mode: "file", bytes: 112_400_000, fileName: "" });
    expect(problem("fr")).toMatch(/112,4\sMo en tout.* 12,4\sMo/);
    expect(problem("en")).toMatch(/112\.4\sMB.* 12\.4\sMB/);
  });

  it("ne disent pas le service plein à qui envoie un fichier : un plus petit, ou un texte, passerait peut-être encore", () => {
    const refused = (locale: Locale, mode: "text" | "file") => build(createMessages, locale).problem("daily-limit", { mode, bytes: 90_000_000, fileName: "plan.pdf" });
    expect(refused("fr", "text")).toMatch(/^L'envoi n'a pas abouti, car le service a atteint sa limite pour aujourd'hui\. /);
    expect(refused("fr", "file")).toMatch(/^Le service est trop près de sa limite du jour pour accepter cet envoi\. /);
    expect(refused("en", "text")).toMatch(/^Sending failed, because the service has reached its limit for today\. /);
    expect(refused("en", "file")).toMatch(/^The service is too close to its daily limit to accept what you're sending\. /);
  });

  it("disent bien les essais qui restent", () => {
    expect(build(openMessages, "fr").sealed.passphraseProblem("bad-passphrase", 1)).toContain(`1${NBSP}essai,`);
    expect(build(openMessages, "en").sealed.passphraseProblem("bad-passphrase", 3)).toContain(`3${NBSP}attempts left`);
  });

  it("ne promettent un secret pour demain que s'il est encore là à la réouverture du service", () => {
    const quota = (locale: Locale, expiresAt: number | null) => build(openMessages, locale).sealed.serviceProblem("quota", expiresAt, false);
    const reopening = nextUtcDay(Date.now());
    expect(quota("fr", reopening + 1)).toContain("Le secret est toujours là");
    expect(quota("fr", reopening)).toContain("ce secret aura expiré avant");
    expect(quota("fr", null)).toContain("sauf s'il expire avant");
    expect(quota("en", reopening + 1)).toContain("still there");
    expect(quota("en", reopening)).toContain("this secret will have expired by then");
    expect(quota("en", null)).toContain("unless it expires before then");
  });

  it("après un essai perdu, qui a pu ouvrir le secret, disent de garder la page au lieu de promettre qu'il attend", () => {
    const later = nextUtcDay(Date.now()) + 1;
    for (const [locale, keep, promise] of [
      ["fr", /sans fermer cette page|Gardez cette page ouverte/, /toujours là|Rien n'a été ouvert/],
      ["en", /without closing this page|Keep this page open/, /still there|Nothing was opened/],
    ] as const) {
      const { serviceProblem } = build(openMessages, locale).sealed;
      for (const problem of ["throttled", "blocked", "quota"] as const) {
        for (const expiresAt of [null, later]) {
          expect(serviceProblem(problem, expiresAt, false)).toMatch(promise);
          expect(serviceProblem(problem, expiresAt, true)).not.toMatch(promise);
          expect(serviceProblem(problem, expiresAt, true)).toMatch(keep);
        }
      }
    }
  });

  it("ne parlent pas d'une phrase de passe comme si le lien en avait forcément une", () => {
    // Le serveur compte les mauvais essais de n'importe quel lien, avec ou sans elle.
    for (const [locale, tried] of [["fr", /quelqu'un a essayé 5\sfois de l'ouvrir/], ["en", /someone tried to open it 5\stimes/]] as const) {
      expect(build(openMessages, locale).end({ name: "gone", reason: "attempts" }).body).toMatch(tried);
      expect(build(openMessages, locale).answerEnd({ name: "gone", reason: "attempts" }).body).toMatch(tried);
      expect(build(followMessages, locale).end({ name: "gone", reason: "attempts" }).body).toMatch(tried);
    }
  });

  it("d'une demande annulée, disent à qui y avait déjà répondu de changer le mot de passe et d'effacer sa réponse", () => {
    // Personne ne peut annuler une demande qui a sa réponse : si elle l'est, c'est qu'on nous l'a signalée.
    for (const [locale, change, erase] of [
      ["fr", /changez le mot de passe/, /effacez votre réponse avec votre lien de suivi/],
      ["en", /change the password/, /erase your answer with your status link/],
    ] as const) {
      const { end } = build(answerMessages, locale);
      const cancelled = (lost: boolean) => end({ name: "closed", reason: "cancelled", lost }).body;
      expect(cancelled(false)).toMatch(change);
      expect(cancelled(false)).toMatch(erase);
      // Refusée à l'instant, sa réponse n'est arrivée à personne, et la page l'a déjà effacée.
      expect(cancelled(true)).not.toMatch(change);
    }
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

  it("ne disent pas à qui a fait une demande de réclamer un lien, ou de rouvrir ailleurs ce qui ne s'ouvre qu'ici", () => {
    // Personne ne lui a envoyé de lien : s'il n'y a plus rien à ouvrir, il lui reste à refaire une demande.
    for (const [locale, askForLink, elsewhere] of [
      ["fr", /nouveau lien|qui vous l'a envoyé|ouvrez ce lien|ouvrez plutôt le lien/, /rouvrez|sur l'appareil où/i],
      ["en", /new link|sent it to you|open this link|open the link/, /reopen|on the device where/i],
    ] as const) {
      const { sealed, file, answerEnd } = build(openMessages, locale);
      const said = (source: Source) => [sealed.where("file", source), sealed.inApp("ios", source), sealed.noRoom(source), file.noRoom(1, source)];
      const toAsker = [...said("asked"), ...said("asked-here"), ...END_PHASES.map((phase) => answerEnd(phase).body)];
      expect(toAsker.filter((text) => askForLink.test(text))).toEqual([]);
      expect(said("asked-here").filter((text) => elsewhere.test(text))).toEqual([]);
    }
  });

  it.each(projectConfig.locales)("citent, à qui fait une demande, la question que lui posera la page du lien envoyé (%s)", (locale) => {
    // Il reviendra par là, parfois des jours plus tard : des mots différents, et il ne trouverait pas où aller.
    const { passkey, passphrase } = build(askMessages, locale).ways;
    const { waiting, answered } = build(answerMessages, locale).own;
    expect(answered.question).toBe(waiting.question);
    for (const { text } of [passkey, passphrase]) expect(text).toContain(waiting.question);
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
        build(openMessages, locale).sealed.serviceProblem(problem, null, false),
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
