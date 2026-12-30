/** La santé du site vue du tableau de bord : ce que GitHub répond, et ce qu'il faut en conclure. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { finishedRuns, GithubRepository, releases } from "../../../src/dashboard/client/features/health/adapters/github";
import type { RepositoryState, Run } from "../../../src/dashboard/client/features/health/ports";
import { checkedDays, contactChecks, integrityCheck, siteCheck, testsCheck } from "../../../src/dashboard/client/features/health/usecases/health-checks";
import { dashboardConfig, projectConfig } from "../../../src/project/config";
import { lastUtcDays } from "../../../src/shared/day";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NOW = Date.UTC(2026, 11, 23, 12);

const run = (at: number, passed = true): Run => ({ at, passed, url: `https://example.test/${at}` });

function online(at: number, checks: readonly Run[], onlineSince = at): RepositoryState {
  return { deployment: { at, commit: "bff1c65", waiting: 0, compareUrl: "" }, onlineSince, checks, tests: null };
}
const NEVER: RepositoryState = { deployment: null, onlineSince: null, checks: [run(NOW - HOUR_MS, false)], tests: null };

describe("le site", () => {
  it("doit répondre, sauf s'il n'a jamais été mis en ligne", () => {
    expect(siteCheck({ answers: true, status: 200 }, false).state).toBe("fine");
    expect(siteCheck({ answers: false, status: 503 }, false)).toEqual({ name: "site", state: "problem", status: 503 });
    expect(siteCheck({ answers: false, status: null }, true).state).toBe("later");
  });
});

describe("le contrôle quotidien", () => {
  it("n'a rien à dire avant la première mise en ligne, même s'il échoue", () => {
    expect(integrityCheck(NEVER, NOW)).toEqual({ name: "integrity", state: "later", online: false });
  });

  it("vaut par son dernier passage", () => {
    const since = NOW - 9 * DAY_MS;
    expect(integrityCheck(online(since, [run(NOW - 6 * HOUR_MS), run(NOW - 30 * HOUR_MS, false)]), NOW)).toEqual({ name: "integrity", state: "fine", at: NOW - 6 * HOUR_MS });
    expect(integrityCheck(online(since, [run(NOW - 6 * HOUR_MS, false)]), NOW)).toMatchObject({ state: "problem", kind: "failed", at: NOW - 6 * HOUR_MS });
  });

  it("oublie les passages d'avant la dernière mise en ligne, qui jugeaient une autre version", () => {
    const old = run(NOW - 5 * HOUR_MS, false);
    expect(integrityCheck(online(NOW - HOUR_MS, [old]), NOW)).toEqual({ name: "integrity", state: "later", online: true });
  });

  it("inquiète quand il n'a plus lieu", () => {
    const late = dashboardConfig.alerts.checkHours * HOUR_MS;
    expect(integrityCheck(online(NOW - 9 * DAY_MS, [run(NOW - late)]), NOW)).toMatchObject({ state: "problem", kind: "late", at: NOW - late });
    expect(integrityCheck(online(NOW - late, []), NOW)).toMatchObject({ state: "problem", kind: "late", at: null });
    expect(integrityCheck(online(NOW - late + 1, []), NOW).state).toBe("later");
  });

  it("montre un jour sans passage, mais pas avant la mise en ligne ni aujourd'hui", () => {
    const days = lastUtcDays(NOW, 6);
    // En ligne depuis quatre jours ; un échec relancé avec succès le jour même ; un jour sans rien.
    const state = online(NOW - 4 * DAY_MS, [run(NOW - DAY_MS + HOUR_MS), run(NOW - DAY_MS, false), run(NOW - 3 * DAY_MS, false), run(NOW - 5 * DAY_MS)]);
    expect(checkedDays(state, days).map((day) => day.state)).toEqual(["before", "before", "failed", "absent", "passed", "before"]);
    expect(checkedDays(NEVER, days).every((day) => day.state === "before")).toBe(true);
  });
});

describe("le reste", () => {
  it("dit si les tests passent, et se tait s'ils n'ont jamais tourné", () => {
    expect(testsCheck({ ...NEVER, tests: run(NOW) }).state).toBe("fine");
    expect(testsCheck({ ...NEVER, tests: run(NOW, false) })).toMatchObject({ state: "problem", url: run(NOW).url });
    expect(testsCheck(NEVER).state).toBe("later");
  });

  it("rappelle la date de security.txt quand elle approche, pas avant", () => {
    const expires = Date.parse(projectConfig.contact.securityTxtExpires);
    expect(contactChecks(expires - 61 * DAY_MS)).toEqual([]);
    expect(contactChecks(expires - 60 * DAY_MS)).toEqual([{ name: "contact", state: "problem", expires }]);
  });
});

describe("ce que répond GitHub", () => {
  afterEach(() => vi.unstubAllGlobals());

  const githubRun = (conclusion: string | null, created_at: string, more: { run_started_at?: string; event?: string; head_branch?: string } = {}) => ({
    status: conclusion === null ? "in_progress" : "completed",
    conclusion,
    event: "schedule",
    head_branch: "main",
    created_at,
    html_url: `https://example.test/${created_at}`,
    ...more,
  });

  it("ne retient que les passages finis, à l'heure de leur dernier essai", () => {
    const runs = finishedRuns([
      githubRun(null, "2026-12-23T06:17:00Z"),
      githubRun("cancelled", "2026-12-22T06:17:00Z"),
      githubRun("timed_out", "2026-12-20T06:17:00Z"),
      githubRun("success", "2026-12-19T06:17:00Z", { run_started_at: "2026-12-21T09:00:00Z" }),
    ]);
    expect(runs.map(({ at, passed }) => [new Date(at).toISOString(), passed])).toEqual([
      ["2026-12-21T09:00:00.000Z", true],
      ["2026-12-20T06:17:00.000Z", false],
    ]);
  });

  it("lit la date d'une mise en ligne dans son étiquette, à l'heure UTC", () => {
    const refs = ["deploy-20261224-0905", "deploy-20261223-1405", "deploy-brouillon", "v1"].map((name) => ({ ref: `refs/tags/${name}` }));
    expect(releases(refs, Date.UTC(2026, 11, 24, 9, 5))).toEqual([
      { tag: "deploy-20261223-1405", at: Date.UTC(2026, 11, 23, 14, 5) },
      { tag: "deploy-20261224-0905", at: Date.UTC(2026, 11, 24, 9, 5) },
    ]);
  });

  /** Le dépôt public, tel que GitHub le raconte à cette page : il trie lui-même les passages par branche ou par événement, si on le demande. */
  function github(tags: readonly string[], runs = [githubRun("success", "2026-12-23T06:17:00Z"), githubRun("success", "2026-12-22T14:00:00Z", { event: "push" })]): string[] {
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      asked.push(url);
      expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
      expect(JSON.stringify(init.headers)).not.toMatch(/authorization/i);
      if (url.includes("/matching-refs/")) return Promise.resolve(Response.json(tags.map((tag) => ({ ref: `refs/tags/${tag}` }))));
      if (url.includes("/compare/")) return Promise.resolve(Response.json({ ahead_by: 3, base_commit: { sha: "c0ffee" }, html_url: "https://example.test/compare" }));
      const { searchParams } = new URL(url);
      const isWanted = (name: string, value: string) => (searchParams.get(name) ?? value) === value;
      return Promise.resolve(Response.json({ workflow_runs: runs.filter(({ event, head_branch }) => isWanted("event", event) && isWanted("branch", head_branch)) }));
    });
    return asked;
  }
  const reader = new GithubRepository({ repository: "qui/quoi", checksWorkflow: "integrity.yml", testsWorkflow: "ci.yml" });

  it("raconte la dernière mise en ligne et ce qui reste à publier", async () => {
    const asked = github(["deploy-20261220-0800", "deploy-20261222-0800"]);
    const state = await reader.read();
    expect(state).toMatchObject({
      deployment: { at: Date.UTC(2026, 11, 22, 8), commit: "c0ffee", waiting: 3, compareUrl: "https://example.test/compare" },
      onlineSince: Date.UTC(2026, 11, 20, 8),
      tests: { passed: true },
    });
    expect(state.checks).toHaveLength(1);
    // Sans compte, GitHub n'accepte que soixante demandes par heure.
    expect(asked).toHaveLength(4);
    expect(asked.every((url) => url.startsWith("https://api.github.com/repos/qui/quoi/"))).toBe(true);
  });

  it("ne croit pas une étiquette datée de l'avenir : elle ferait oublier tous les contrôles qui échouent d'ici là", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    try {
      github(["deploy-20261220-0800", "deploy-20991224-1200"], [githubRun("failure", "2026-12-23T06:17:00Z")]);
      const state = await reader.read();
      expect(state.deployment?.at).toBe(Date.UTC(2026, 11, 20, 8));
      expect(integrityCheck(state, NOW)).toMatchObject({ state: "problem", kind: "failed" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("ne compte que les contrôles lancés sur main, par l'horloge ou à la main", async () => {
    github([], [
      // Une pull request joue sa propre version de la tâche ; venue d'une copie du dépôt, sa branche peut aussi s'appeler « main ».
      githubRun("success", "2026-12-23T10:00:00Z", { event: "pull_request" }),
      githubRun("success", "2026-12-23T09:00:00Z", { event: "workflow_dispatch", head_branch: "essai" }),
      githubRun("success", "2026-12-23T08:00:00Z", { event: "workflow_dispatch" }),
      githubRun("failure", "2026-12-23T07:00:00Z", { event: "push" }),
      githubRun("failure", "2026-12-23T06:17:00Z"),
    ]);
    const { checks, tests } = await reader.read();
    expect(checks.map(({ at, passed }) => [new Date(at).toISOString(), passed])).toEqual([
      ["2026-12-23T08:00:00.000Z", true],
      ["2026-12-23T06:17:00.000Z", false],
    ]);
    // Les tests, eux, ne valent que par le dernier commit arrivé sur main.
    expect(tests).toMatchObject({ at: Date.UTC(2026, 11, 23, 7), passed: false });
  });

  it("sait qu'un site sans étiquette n'a jamais été mis en ligne", async () => {
    github([]);
    expect(await reader.read()).toMatchObject({ deployment: null, onlineSince: null });
  });
});
