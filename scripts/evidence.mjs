// Les preuves qu'une version peut partir, telles que GitHub les garde : l'étiquette deploy-… qu'une mise en ligne
// pose une fois le site contrôlé, l'approbation qu'une personne lui a donnée, et la CI de son commit, avec les
// listes d'empreintes de ce qu'elle a construit. La mise en ligne (deploy.mjs) et l'image Docker (image.mjs)
// demandent les mêmes. `gh` est leur façon de l'interroger, avec le jeton que le workflow leur donne.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deployConfig } from "../src/project/config/index.ts";
import { Refusal } from "./cloudflare.mjs";
import { SENT_LIST } from "./fingerprints.mjs";
import { say } from "./language.mjs";

const repo = deployConfig.githubRepo;

/** Une étiquette publiée, telle que git la liste : son commit, le nom que pose deploy.mjs, et rien autour. */
const PUBLISHED_TAG = /^([0-9a-f]+)\trefs\/tags\/(deploy-\d{8}-\d{4})$/;

/** La fin de la minute que dit le nom d'une étiquette : il ne va pas jusqu'aux secondes. */
export function endOf(tag) {
  const [, year, month, day, hour, minute] = /^deploy-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)$/.exec(tag).map(Number);
  return Date.UTC(year, month - 1, day, hour, minute + 1);
}

/**
 * Les étiquettes deploy-… parmi celles que liste « git ls-remote --tags --refs », avec leur commit, de la plus ancienne
 * à la plus récente. Datée de l'avenir, une fausse passerait longtemps pour la dernière : elle n'y est pas.
 */
export function publishedTags(listed) {
  const published = listed.split("\n").flatMap((line) => {
    const [, commit, tag] = PUBLISHED_TAG.exec(line) ?? [];
    return tag === undefined ? [] : [{ tag, commit }];
  });
  return published.filter(({ tag }) => endOf(tag) <= Date.now() + 60_000).toSorted((a, b) => (a.tag < b.tag ? -1 : 1));
}

/**
 * Vrai si l'une des personnes que l'environnement demandait a déjà approuvé une mise en ligne de ce commit,
 * partie de main. Le lancement en cours ne compte pas : son approbation, donnée pour « la même version »,
 * ferait passer pour approuvée une étiquette que quelqu'un vient de poser sur des commits jamais relus.
 */
export function isApproved(gh, sha) {
  const runs = JSON.parse(
    gh([
      "api",
      `repos/${repo}/actions/workflows/${deployConfig.workflow}/runs?head_sha=${sha}&event=workflow_dispatch&per_page=100`,
      "--jq",
      '[.workflow_runs[] | select(.head_branch == "main") | .id]',
    ]),
  );
  const approvals = `[.[] | select(.state == "approved" and any(.environments[]; .name == "${deployConfig.environment}"))] | length`;
  const earlier = runs.filter((id) => String(id) !== process.env.GITHUB_RUN_ID);
  return earlier.some((id) => Number(gh(["api", `repos/${repo}/actions/runs/${id}/approvals`, "--jq", approvals])) > 0);
}

/** Ce que la CI doit avoir joué : un job vidé de ses étapes, ou sauté, serait vert lui aussi. */
const TESTING_STEPS = ["Run pnpm install --frozen-lockfile", "Run pnpm check", "Run pnpm e2e"];

/** La CI de ce commit, qui doit être verte et avoir tout joué : rend l'identifiant de son lancement. */
export function greenCi(gh, head) {
  const runs = JSON.parse(gh(["run", "list", "--repo", repo, "--workflow", "ci.yml", "--branch", "main", "--commit", head, "--event", "push", "--json", "databaseId,status,conclusion", "--limit", "1"]));
  const latest = runs[0];
  if (latest === undefined) throw new Refusal(say("la CI n'a pas tourné sur ce commit", "the CI has not run on this commit"));
  if (latest.status !== "completed" || latest.conclusion !== "success") {
    const state = latest.conclusion ? `${latest.status}, ${latest.conclusion}` : latest.status;
    throw new Refusal(say(`la CI de ce commit n'est pas verte (${state})`, `this commit's CI is not green (${state})`));
  }
  const { jobs } = JSON.parse(gh(["run", "view", String(latest.databaseId), "--repo", repo, "--json", "jobs"]));
  const played = jobs.filter(({ name }) => name === "check").flatMap(({ steps }) => steps.filter(({ conclusion }) => conclusion === "success").map(({ name }) => name));
  const missing = TESTING_STEPS.filter((name) => !played.includes(name));
  if (missing.length > 0) {
    throw new Refusal(say(`la CI de ce commit est verte sans avoir joué : ${missing.join(", ")}`, `this commit's CI is green without having run: ${missing.join(", ")}`));
  }
  return latest.databaseId;
}

/** Les listes d'empreintes que la CI garde de ce qu'elle a construit : de tout ce qui part, et celle que suit le contrôle en ligne. */
export async function ciLists(gh, ciRun) {
  const directory = await mkdtemp(join(tmpdir(), "secret-share-ci-"));
  try {
    gh(["run", "download", String(ciRun), "--repo", repo, "--name", "manifest", "--dir", directory]);
    const [sent, manifest] = await Promise.all([SENT_LIST, "manifest.json"].map((file) => readFile(join(directory, file), "utf8")));
    return { sent: JSON.parse(sent), manifest };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
