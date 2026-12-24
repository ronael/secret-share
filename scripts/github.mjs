// Ce que les scripts demandent à GitHub depuis un poste, par sa ligne de commande (gh) : lancer
// un workflow sur main, retrouver ce lancement, attendre qu'il finisse.
import { setTimeout as sleep } from "node:timers/promises";
import { deployConfig } from "../src/project/config/index.ts";
import { capture, Refusal } from "./cloudflare.mjs";
import { say } from "./language.mjs";

/** Les derniers lancements à la main de ce workflow : leur identifiant, leur adresse et leur titre ; null si GitHub ne répond pas. */
function dispatchedRuns(workflow) {
  const listed = capture("gh", ["run", "list", "--repo", deployConfig.githubRepo, "--workflow", workflow, "--event", "workflow_dispatch", "--limit", "20", "--json", "databaseId,url,displayTitle"]);
  return listed.status === 0 ? JSON.parse(listed.stdout) : null;
}

/**
 * Lance `workflow` sur main, avec ces champs ; rend l'identifiant et l'adresse du lancement. Le titre d'un
 * lancement porte ses champs (« run-name » du workflow) : quelqu'un d'autre peut en lancer un au même moment,
 * et c'est le sien que la personne irait sinon approuver.
 */
export async function dispatch(workflow, fields = {}) {
  // Sans la liste d'avant, un ancien lancement passerait pour le nouveau.
  const earlier = dispatchedRuns(workflow);
  if (earlier === null) throw new Refusal(say(`GitHub ne dit pas quels lancements de ${workflow} existent déjà : rien n'est lancé`, `GitHub does not say which runs of ${workflow} already exist: nothing was started`));
  const before = new Set(earlier.map(({ databaseId }) => databaseId));
  const values = Object.entries(fields).flatMap(([name, value]) => ["--raw-field", `${name}=${value}`]);
  const started = capture("gh", ["workflow", "run", workflow, "--repo", deployConfig.githubRepo, "--ref", "main", ...values]);
  if (started.status !== 0) throw new Refusal(say(`GitHub n'a pas lancé ${workflow} :\n${started.stderr}`, `GitHub did not start ${workflow}:\n${started.stderr}`));
  // GitHub montre le lancement au bout de quelques secondes.
  for (let tried = 0; tried < 20; tried++) {
    await sleep(2000);
    const run = dispatchedRuns(workflow)?.find(({ databaseId, displayTitle }) => !before.has(databaseId) && Object.values(fields).every((value) => displayTitle.includes(value)));
    if (run !== undefined) return { id: run.databaseId, url: run.url };
  }
  const page = `https://github.com/${deployConfig.githubRepo}/actions/workflows/${workflow}`;
  throw new Refusal(say(`${workflow} est lancé, mais GitHub ne le montre pas encore : ${page}`, `${workflow} is started, but GitHub does not show it yet: ${page}`));
}

/** Attend la fin d'un lancement, au plus `seconds` secondes ; rend sa conclusion (« success »…), ou null. */
export async function conclusionOf(id, seconds) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    const viewed = capture("gh", ["run", "view", String(id), "--repo", deployConfig.githubRepo, "--json", "status,conclusion"]);
    if (viewed.status === 0) {
      const { status, conclusion } = JSON.parse(viewed.stdout);
      if (status === "completed") return conclusion;
    }
    await sleep(5000);
  }
  return null;
}
