// Mise en production, depuis GitHub, après l'approbation de la personne qui tient le service.
//
// Le jeton Cloudflare n'existe que dans l'environnement « production » du dépôt. GitHub ne le
// donne qu'au workflow .github/workflows/deploy.yml, pour main, une fois la mise en ligne
// approuvée, depuis un téléphone aussi bien qu'un ordinateur. Ce workflow lance ce script deux fois.
//
// Avec --summary, avant l'approbation et sans jeton : il refuse tant que la configuration contient des
// valeurs à renseigner (dans une copie, celles de l'instance d'origine aussi), si main a bougé, si la
// dernière mise en ligne n'a pas été approuvée ou si la CI de ce commit n'est pas verte ; et il écrit, sur
// la page du lancement, ce que l'approbation laisserait partir. passkey.yml s'en sert aussi.
//
// Avec --ci, après l'approbation : il refait ces vérifications, puis exige que les fichiers à envoyer,
// construits à part par un job qui n'a pas le jeton, soient un à un ceux de la CI. Il déploie, puis
// contrôle le site en ligne dans Chrome (scripts/live-check.mjs) : si le contrôle échoue, il revient de
// lui-même à la dernière version approuvée. Sinon, il pose l'étiquette deploy-…, la trace de ce qui est
// en ligne, puis met en ligne le tableau de bord privé.
//
// Sans l'un ni l'autre, sur un poste, il fait les mêmes vérifications, lance le workflow et donne
// l'adresse où l'approuver : ni la construction, ni les tests, ni aucune dépendance ne tournent alors
// sur le poste.
//
// Usage : pnpm deploy:dry-run   les vérifications, rien n'est lancé
//         pnpm deploy:prod      lance la mise en ligne, que GitHub fait approuver
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { dashboardConfig, deployConfig, projectConfig } from "../src/project/config/index.ts";
import { askWrangler, capture, cloudflareEnv, DASHBOARD_FILE, readWranglerConfig, Refusal, root, SITE_FILE, takeSecret, wranglerSucceeds } from "./cloudflare.mjs";
import { SENT_LIST, sentFiles } from "./fingerprints.mjs";
import { dispatch } from "./github.mjs";
import { printable, say } from "./language.mjs";
import { publishedAddress } from "./new-address.mjs";
import { originalValues } from "./original.mjs";
import { hadPasskeyLink } from "./passkey.mjs";
import { sensitive } from "./review-commits.mjs";
import { ensureAccountName } from "./workers-dev.mjs";

const dryRun = process.argv.includes("--dry-run");
const ci = process.argv.includes("--ci");
const summary = process.argv.includes("--summary");
// Pris avant toute autre chose, puis donnés seulement à wrangler et à gh : rien d'autre de ce que
// lance le script ne les reçoit.
const cloudflareToken = takeSecret("CLOUDFLARE_API_TOKEN");
const githubToken = takeSecret("GH_TOKEN");
const repo = deployConfig.githubRepo;

/** Le site est en ligne, mais quelque chose reste à régler. Avant cela, un `Refusal` : rien n'est parti. */
class Incident extends Error {}

/** Lance une commande et rend sa sortie ; échoue avec son message d'erreur. */
function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", env });
  if (result.error) throw new Refusal(say(`${command} introuvable (${result.error.message})`, `${command} not found (${result.error.message})`));
  if (result.status !== 0) throw new Refusal(say(`${command} ${args[0]} a échoué :\n${result.stderr.trim()}`, `${command} ${args[0]} failed:\n${result.stderr.trim()}`));
  return result.stdout.trim();
}

/** L'environnement de gh : sur GitHub, avec le jeton que le workflow lui donne ; ailleurs, gh a le sien. */
function githubEnv() {
  return githubToken === undefined ? process.env : { ...process.env, GH_TOKEN: githubToken };
}

function gh(args) {
  return run("gh", args, githubEnv());
}

function step(message) {
  console.log(`\n${message}`);
}

/**
 * Vrai si l'une des personnes que l'environnement demandait a déjà approuvé une mise en ligne de ce commit,
 * partie de main. Le lancement en cours ne compte pas : son approbation, donnée pour « la même version »,
 * ferait passer pour approuvée une étiquette que quelqu'un vient de poser sur des commits jamais relus.
 */
function isApproved(sha) {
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

async function checkConfiguration() {
  const wrangler = await readWranglerConfig(SITE_FILE);
  const vars = wrangler.vars ?? {};
  const missing = [];
  if (!/^[0-9a-f]{32}$/.test(wrangler.account_id ?? "")) {
    missing.push(say("account_id dans wrangler.jsonc : l'identifiant du compte Cloudflare dédié", "account_id in wrangler.jsonc: the ID of the dedicated Cloudflare account"));
  }
  if (projectConfig.domain.endsWith(".invalid")) {
    missing.push(
      say(
        "domain dans src/project/config/index.ts et routes dans wrangler.jsonc : le domaine dédié",
        "domain in src/project/config/index.ts and routes in wrangler.jsonc: the dedicated domain",
      ),
    );
  }
  // Création réservée : le Worker vérifie lui-même le jeton d'Access, il lui faut l'équipe et l'audience.
  if (projectConfig.creation === "private") {
    if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(vars.ACCESS_TEAM_DOMAIN ?? "") || vars.ACCESS_TEAM_DOMAIN.startsWith("a-renseigner")) {
      missing.push(say("ACCESS_TEAM_DOMAIN dans wrangler.jsonc : le domaine de l'équipe Zero Trust", "ACCESS_TEAM_DOMAIN in wrangler.jsonc: the Zero Trust team domain"));
    }
    if (!/^[0-9a-f]{32,}$/.test(vars.ACCESS_AUD ?? "")) {
      missing.push(
        say(
          "ACCESS_AUD dans wrangler.jsonc : l'« Application Audience (AUD) Tag » de l'application Access",
          'ACCESS_AUD in wrangler.jsonc: the Access application\'s "Application Audience (AUD) Tag"',
        ),
      );
    }
  }
  // Création ouverte : personne ne peut lire ce qui est déposé, seul un signalement permet d'agir.
  if (projectConfig.creation === "public" && !/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(projectConfig.contact.abuse ?? "")) {
    missing.push(
      say(
        "contact.abuse dans src/project/config/index.ts : l'adresse où signaler un lien abusif, obligatoire quand la création est ouverte à tous",
        "contact.abuse in src/project/config/index.ts: the address for reporting an abusive link, required when creation is open to everyone",
      ),
    );
  }
  if (repo === null) {
    missing.push(say("githubRepo dans src/project/config/index.ts : le dépôt GitHub « propriétaire/nom »", 'githubRepo in src/project/config/index.ts: the GitHub repository, "owner/name"'));
  }
  for (const place of originalValues()) missing.push(say(`${place} : encore la valeur de l'instance d'origine`, `${place}: still the original instance's value`));
  if (missing.length > 0) throw new Refusal(`${say("valeurs à renseigner :", "values to fill in:")}\n  ${missing.join("\n  ")}`);
  if (!["eu", "none"].includes(vars.DO_JURISDICTION)) throw new Refusal(say("DO_JURISDICTION doit valoir « eu » (ou « none »)", 'DO_JURISDICTION must be "eu" (or "none")'));
  if (vars.DO_JURISDICTION === "none") {
    console.log(
      say(
        "  Attention : DO_JURISDICTION vaut « none », les Durable Objects ne sont pas gardés dans l'UE.",
        '  Warning: DO_JURISDICTION is "none", the Durable Objects are not kept in the EU.',
      ),
    );
  }
  return wrangler;
}

/** wrangler envoie les fichiers tels qu'ils sont sur le disque : ils doivent être ceux du commit. */
function checkClean() {
  if (run("git", ["status", "--porcelain"]) !== "") throw new Refusal(say("des changements ne sont pas commités", "some changes are not committed"));
}

function checkGit() {
  checkClean();
  const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  // Sur GitHub, le commit lancé peut être extrait tel quel, hors de toute branche.
  const onMain = branch === "main" || ((ci || summary) && branch === "HEAD" && process.env.GITHUB_REF === "refs/heads/main");
  if (!onMain) throw new Refusal(say(`on ne met en ligne que main (branche actuelle : ${branch})`, `only main goes live (current branch: ${branch})`));
  run("git", ["fetch", "--quiet", "--tags", "origin", "main"]);
  const head = run("git", ["rev-parse", "HEAD"]);
  // Le nom entier : une étiquette nommée « origin/main » passerait sinon devant la branche.
  if (head !== run("git", ["rev-parse", "refs/remotes/origin/main"])) {
    throw new Refusal(
      ci || summary
        ? say("main a avancé depuis le lancement : relancez la mise en ligne", "main moved on since the launch: run the deployment again")
        : say("main et origin/main diffèrent : poussez ou récupérez d'abord", "main and origin/main differ: push or pull first"),
    );
  }
  return head;
}

/** Une étiquette de mise en ligne publiée, telle que git la liste : le nom que pose `tagDeployment`, et rien autour. */
const PUBLISHED_TAG = /^[0-9a-f]+\trefs\/tags\/(deploy-\d{8}-\d{4})$/;

/** La fin de la minute que dit le nom d'une étiquette : il ne va pas jusqu'aux secondes. */
function endOf(tag) {
  const [, year, month, day, hour, minute] = /^deploy-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)$/.exec(tag).map(Number);
  return Date.UTC(year, month - 1, day, hour, minute + 1);
}

/**
 * L'étiquette de la dernière mise en ligne publiée sur GitHub ; null s'il n'y en a pas. Qui peut écrire dans le
 * dépôt peut y poser une étiquette, ou ramener main en arrière. Une fausse, sur un commit piégé, le ferait
 * disparaître de ce qu'on relit avant d'approuver ; et un main revenu à une vieille version la ferait passer pour
 * celle qui est en ligne. Il faut donc qu'elle ait été approuvée, et que `head` en descende.
 */
function lastDeployment(head) {
  // Une étiquette restée sur ce poste, d'une mise en ligne arrêtée avant GitHub, ne compte pas. Datée de l'avenir, une
  // fausse passerait longtemps pour la dernière.
  const lines = run("git", ["ls-remote", "--tags", "--refs", "origin"]).split("\n");
  const published = lines.flatMap((line) => PUBLISHED_TAG.exec(line)?.[1] ?? []);
  const tag = published.filter((name) => endOf(name) <= Date.now() + 60_000).toSorted().at(-1);
  if (tag === undefined) return null;
  if (!isApproved(run("git", ["rev-parse", `refs/tags/${tag}^{commit}`]))) {
    throw new Refusal(
      say(
        `aucune mise en ligne approuvée n'a posé l'étiquette ${tag}. Cherchez qui l'a posée avant de mettre quoi que ce soit en ligne. Si elle a plus de 90 jours, GitHub a effacé l'approbation : docs/deploy.fr.md dit comment repartir. Si vous rejouez un lancement arrêté en route, lancez-en plutôt un neuf (pnpm deploy:prod)`,
        `no approved deployment created tag ${tag}. Find out who created it before deploying anything. If it is over 90 days old, GitHub has erased the approval: docs/deploy.md says how to start over. If you are re-running a launch that stopped halfway, start a new one instead (pnpm deploy:prod)`,
      ),
    );
  }
  if (capture("git", ["merge-base", "--is-ancestor", `refs/tags/${tag}`, head]).status !== 0) {
    throw new Refusal(
      say(
        `main ne descend pas de ${tag}, la dernière mise en ligne : une version plus ancienne repartirait sans que rien ne le dise. Cherchez qui a ramené main en arrière. Pour revenir sur un changement, défaites-le avec « git revert »`,
        `main does not descend from ${tag}, the last deployment: an older version would go out without anything saying so. Find out who moved main back. To undo a change, use \`git revert\``,
      ),
    );
  }
  return tag;
}

/**
 * Ce que l'approbation laisse partir : chaque commit depuis la dernière mise en ligne, l'ampleur du
 * changement, puis les fichiers à relire. Deux colonnes de texte, `indent` devant chaque ligne.
 */
function changesSince(tag, indent) {
  if (tag === null) return [say("Première mise en ligne : relisez tout le dépôt avant de l'approuver.", "First deployment: review the whole repository before approving it.")];
  const range = `refs/tags/${tag}..HEAD`;
  const commits = run("git", ["log", "--oneline", "--no-decorate", range]);
  if (commits === "") return [say(`Rien de nouveau depuis ${tag} : c'est la version déjà en ligne.`, `Nothing new since ${tag}: it is the version already online.`)];
  const block = (text) => printable(text).replace(/^/gm, indent);
  const files = run("git", ["diff", "--name-only", "--no-renames", "-z", range]).split("\0").filter(Boolean);
  const listed = sensitive(files).flatMap(([kind, paths]) => [`${kind} :`, block(paths.map((path) => path.replaceAll("\n", "\ufffd")).join("\n"))]);
  return [
    say(`Depuis ${tag} :`, `Since ${tag}:`),
    block(commits),
    block(run("git", ["diff", "--shortstat", range]).trim()),
    ...(listed.length === 0 ? [] : [say("À relire avant d'approuver.", "To review before approving."), ...listed]),
  ];
}

/** Ce que la CI doit avoir joué : un job vidé de ses étapes, ou sauté, serait vert lui aussi. */
const TESTING_STEPS = ["Run pnpm install --frozen-lockfile", "Run pnpm check", "Run pnpm e2e"];

/** La CI de ce commit, qui doit être verte et avoir tout joué : rend l'identifiant de son lancement. */
function greenCi(head) {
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

/**
 * Ce qui part a été construit deux fois, par deux machines : ici, chaque fichier reçu est recompté, puis
 * comparé à la liste de la CI. Rien ne manque, rien n'est en trop, pas même un fichier que Cloudflare lirait
 * sans le servir. Celle que le contrôle en ligne suivra (manifest.json) doit être la même aussi.
 */
async function checkSameFiles(ciRun) {
  const directory = await mkdtemp(join(tmpdir(), "secret-share-ci-"));
  try {
    gh(["run", "download", String(ciRun), "--repo", repo, "--name", "manifest", "--dir", directory]);
    const expected = JSON.parse(await readFile(join(directory, SENT_LIST), "utf8"));
    const received = await sentFiles(join(root, "dist"));
    const different = [...new Set([...Object.keys(expected), ...Object.keys(received)])].filter((file) => expected[file] !== received[file]);
    const [there, here] = await Promise.all([directory, join(root, "dist")].map((folder) => readFile(join(folder, "manifest.json"), "utf8")));
    if (there !== here) different.push("manifest.json");
    if (different.length > 0 || Object.keys(received).length === 0) {
      const files = printable(different.join(", "));
      throw new Refusal(say(`les fichiers à envoyer diffèrent de ceux de la CI : ${files}`, `the files to send differ from the CI's: ${files}`));
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Les derniers « versions » ou « deployments » du site. wrangler écrit parfois une ligne de plus, pour annoncer une version de lui-même. */
function askList(what, env) {
  const answer = askWrangler([what, "list", "--json", "--config", SITE_FILE], env) ?? "";
  return JSON.parse(answer.slice(answer.indexOf("["), answer.lastIndexOf("]") + 1));
}

/**
 * L'identifiant de la version qu'on avait envoyée quand l'étiquette `last` a été posée : approuvée, puis contrôlée. La
 * version d'avant celle qu'on vient d'envoyer peut en être une autre, mise en ligne avec un jeton volé, et c'est elle que
 * « wrangler rollback » choisirait seul. Null si on ne la retrouve pas : Cloudflare ne montre que les plus récentes.
 */
function approvedVersion(last, env) {
  try {
    // L'étiquette suit l'envoi et le contrôle. Une version peut aussi avoir été envoyée pendant ce temps, sans servir.
    const served = new Set(askList("deployments", env).flatMap(({ versions }) => versions.map(({ version_id: id }) => id)));
    const sent = askList("versions", env).map(({ id, metadata }) => ({ id, date: Date.parse(metadata.created_on) }));
    return sent.toSorted((a, b) => a.date - b.date).findLast(({ id, date }) => served.has(id) && date < endOf(last))?.id ?? null;
  } catch {
    // Une réponse illisible ne doit pas cacher le message qui suit : il dit comment revenir à la main.
    return null;
  }
}

/** Le site est en ligne mais ne passe pas le contrôle : revient de lui-même à la dernière version approuvée, s'il la retrouve. */
function stopAfterFailedCheck(problems, head, last, env) {
  console.error(say(`  Déployé, mais le site ne passe pas le contrôle :\n    ${problems.join("\n    ")}`, `  Deployed, but the site fails the check:\n    ${problems.join("\n    ")}`));
  // La première fois, il n'y a pas de version précédente.
  const short = head.slice(0, 7);
  const version = last === null ? null : approvedVersion(last, env);
  const back = version !== null && wranglerSucceeds(["rollback", version, "--message", say(`Contrôle en ligne échoué pour ${short}`, `Live check failed for ${short}`), "--yes", "--config", SITE_FILE], env);
  throw new Incident(
    [
      say(
        "Cherchez ce qui modifie les réponses (options de la zone Cloudflare, en particulier) ou fait échouer le parcours (juridiction des Durable Objects, R2).",
        "Look for what changes the responses (the Cloudflare zone's settings, in particular) or breaks the run (Durable Objects jurisdiction, R2).",
      ),
      back
        ? say(`La dernière version approuvée, celle de ${last}, est de nouveau en ligne.`, `The last approved version, the one of ${last}, is live again.`)
        : say(
            "Le site reste en ligne tel quel. Pour revenir à une version précédente : tableau de bord Cloudflare, Workers, ce Worker, onglet Deployments.",
            "The site stays live as it is. To go back to a previous version: Cloudflare dashboard, Workers, this Worker, Deployments tab.",
          ),
    ].join("\n"),
  );
}

/** L'étiquette deploy-…, posée sur GitHub une fois le site contrôlé : la trace de ce qui est en ligne. */
function tagDeployment(head) {
  const stamp = new Date().toISOString().slice(0, 16).replaceAll("-", "").replace(":", "").replace("T", "-");
  const tag = `deploy-${stamp}`;
  const created = capture("gh", ["api", `repos/${repo}/git/refs`, "--raw-field", `ref=refs/tags/${tag}`, "--raw-field", `sha=${head}`], githubEnv());
  if (created.status !== 0) {
    const again = `gh api repos/${repo}/git/refs -f ref=refs/tags/${tag} -f sha=${head}`;
    throw new Incident(
      say(
        `Déployé et vérifié, mais GitHub n'a pas posé l'étiquette (${created.stderr}) : le contrôle quotidien échouera sans elle. À poser depuis un poste :\n  ${again}`,
        `Deployed and checked, but GitHub did not create the tag (${created.stderr}): the daily check will fail without it. Create it from a computer:\n  ${again}`,
      ),
    );
  }
  return tag;
}

/** Le tableau de bord, une fois le site en ligne et contrôlé : un échec ici ne le touche pas. */
function deployDashboard(env) {
  step(say("9. Tableau de bord", "9. Dashboard"));
  if (!wranglerSucceeds(["deploy", "--config", DASHBOARD_FILE], env)) {
    throw new Incident(
      say(
        "Le site est en ligne et vérifié, mais pas le tableau de bord. Relancez la mise en ligne : la même version repartira, tableau compris.",
        "The site is live and checked, but not the dashboard. Run the deployment again: the same version will go out, dashboard included.",
      ),
    );
  }
  console.log(say(`\nTableau de bord : https://${dashboardConfig.domain}/`, `\nDashboard: https://${dashboardConfig.domain}/`));
  // Le lien qui crée la passkey ne s'affiche jamais ici : le journal d'un dépôt public se lit de partout.
  if (hadPasskeyLink(env) !== true) {
    console.log(
      say(
        "  Le tableau n'a peut-être pas encore de passkey : depuis un poste, pnpm passkey donne le lien qui la crée.",
        "  The dashboard may not have a passkey yet: from a computer, pnpm passkey gives the link that creates it.",
      ),
    );
  }
}

/** Le nom workers.dev, s'il manque : celui que propose workers-dev.mjs, sans personne pour en taper un autre. */
function suggestedNameOnly() {
  let offered = false;
  return () => {
    if (offered) {
      throw new Refusal(
        say(
          "le nom workers.dev tiré du domaine est pris : réservez-en un depuis la page Workers & Pages du compte, puis relancez",
          "the workers.dev name drawn from the domain is taken: reserve one from the account's Workers & Pages page, then run this again",
        ),
      );
    }
    offered = true;
    return Promise.resolve("");
  };
}

/** Sur GitHub, une fois la mise en ligne approuvée : déploie, contrôle, pose l'étiquette. */
async function deploy(wrangler, head, last) {
  step("5. Cloudflare");
  if (cloudflareToken === undefined) {
    const environment = deployConfig.environment;
    throw new Refusal(
      say(
        `jeton absent : ajoutez CLOUDFLARE_API_TOKEN aux secrets de l'environnement « ${environment} » du dépôt`,
        `no token: add CLOUDFLARE_API_TOKEN to the secrets of the repository's "${environment}" environment`,
      ),
    );
  }
  const env = cloudflareEnv(wrangler.account_id, cloudflareToken);
  await ensureAccountName(env, suggestedNameOnly());

  step(say("6. Déploiement", "6. Deployment"));
  const wranglerDoes = (args) => {
    if (wranglerSucceeds(args, env)) return;
    const command = `wrangler ${args.slice(0, 4).join(" ")}`;
    throw new Refusal(say(`${command} a échoué. Une fois la cause réglée, relancez la mise en ligne`, `${command} failed. Once the cause is fixed, run the deployment again`));
  };
  // Le dernier filet d'abord : R2 efface de lui-même ce que le service aurait oublié.
  const [bucket] = wrangler.r2_buckets;
  wranglerDoes(["r2", "bucket", "lifecycle", "set", bucket.bucket_name, "--file", "r2-lifecycle.json", "--jurisdiction", bucket.jurisdiction, "--force"]);
  // Le fichier nommé, toujours : sans lui, wrangler suit .wrangler/deploy/config.json s'il existe, un dossier que
  // git ignore, et mettrait en ligne une configuration que personne n'a relue.
  wranglerDoes(["deploy", "--config", SITE_FILE]);

  step(say("7. Vérification en ligne", "7. Live check"));
  // Chargé ici seulement : il apporte Playwright, que le poste n'a pas à faire tourner pour lancer la mise en ligne.
  const { checkLiveSite, FULL_DAY } = await import("./live-check.mjs");
  const ip = await publishedAddress(projectConfig.domain);
  let problems = [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    problems = await checkLiveSite(undefined, ip);
    if (problems.every((problem) => problem === FULL_DAY)) break;
    // Un essai crée jusqu'à deux secrets : cette pause les garde sous la limite par adresse (`limits.creationsPerMinute`).
    await sleep(10_000);
  }
  if (problems.some((problem) => problem !== FULL_DAY)) stopAfterFailedCheck(problems, head, last, env);
  let tried = say("deux secrets de test, un texte et un fichier, s'ouvrent une fois", "two test secrets, a text and a file, open once");
  if (projectConfig.creation === "private") tried = say("la page où l'on crée est fermée à qui n'est pas admis", "the page for creating secrets is closed to anyone not admitted");
  // Revenir en arrière n'y changerait rien, et laisserait à qui remplit la journée le pouvoir d'empêcher une correction.
  if (problems.length > 0) tried = say(`la nouvelle version reste en ligne, mais ${FULL_DAY}`, `the new version stays online, but ${FULL_DAY}`);
  console.log(say(`  Chaque fichier servi a l'empreinte de la construction, et ${tried}.`, `  Every file served carries the build's fingerprint, and ${tried}.`));

  step(say("8. Étiquette", "8. Tag"));
  const tag = tagDeployment(head);
  console.log(say(`\nEn ligne : https://${projectConfig.domain}/ (${tag}).`, `\nLive: https://${projectConfig.domain}/ (${tag}).`));
  deployDashboard(env);
}

/** Avant l'approbation : ce qu'elle laisserait partir, ou pourquoi rien ne partira, sur la page du lancement. */
async function summarize() {
  const page = [];
  try {
    await checkConfiguration();
    const head = checkGit();
    page.push(say(`## Approuver, c'est lancer \`${head.slice(0, 7)}\` avec le jeton Cloudflare`, `## Approving runs \`${head.slice(0, 7)}\` with the Cloudflare token`));
    const last = lastDeployment(head);
    // Quatre espaces devant : du texte brut, où un titre de commit ne peut ni fermer un bloc, ni en cacher un autre.
    page.push(...changesSince(last, "    "));
    if (last !== null) page.push(say(`[Voir les différences](https://github.com/${repo}/compare/${last}...${head})`, `[See the differences](https://github.com/${repo}/compare/${last}...${head})`));
    greenCi(head);
    page.push(say("La CI de ce commit est verte, et elle a joué tous les tests.", "This commit's CI is green, and it ran every test."));
  } catch (error) {
    if (error instanceof Refusal) page.push(say("**Rien ne partira :**", "**Nothing will go out:**"), printable(error.message).replace(/^/gm, "    "));
    throw error;
  } finally {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${page.join("\n\n")}\n`);
  }
}

async function main() {
  if ((ci || summary) && process.env.GITHUB_ACTIONS !== "true") {
    throw new Refusal(say(`--ci et --summary ne servent que dans le workflow ${deployConfig.workflow}, sur GitHub`, `--ci and --summary only run in the ${deployConfig.workflow} workflow, on GitHub`));
  }
  if (summary) {
    await summarize();
    return;
  }
  step("1. Configuration");
  const wrangler = await checkConfiguration();
  step(say("2. Dépôt", "2. Repository"));
  const head = checkGit();
  console.log(`  main = origin/main = ${head}`);
  step(say("3. Ce qui change", "3. What changes"));
  const last = lastDeployment(head);
  console.log(changesSince(last, "    ").map((part) => (part.startsWith("    ") ? part : `  ${part}`)).join("\n\n"));
  if (last !== null) console.log(`\n  ${say("Le détail :", "In detail:")} git diff ${last}..HEAD`);
  step("4. CI");
  const ciRun = greenCi(head);
  if (ci) {
    await checkSameFiles(ciRun);
    console.log(say("  CI verte, fichiers identiques à ceux de la CI.", "  CI green, files identical to the CI's."));
    await deploy(wrangler, head, last);
    return;
  }
  console.log(say("  CI verte.", "  CI green."));
  if (dryRun) {
    console.log(
      say(
        "\nSimulation terminée : les réglages, le dépôt et la CI sont bons, rien n'a été lancé. L'environnement GitHub, son jeton et votre compte Cloudflare n'ont pas été essayés.",
        "\nDry run done: the settings, the repository and the CI are fine, nothing was started. The GitHub environment, its token and your Cloudflare account were not tried.",
      ),
    );
    return;
  }
  step(say("5. Lancement", "5. Launch"));
  const { url } = await dispatch(deployConfig.workflow);
  console.log(
    say(
      `  GitHub construit les fichiers, puis vous demande votre approbation, d'ici deux minutes, sur votre téléphone ou ici :\n  ${url}`,
      `  GitHub builds the files, then asks for your approval, within two minutes, on your phone or here:\n  ${url}`,
    ),
  );
}

try {
  await main();
} catch (error) {
  if (error instanceof Refusal) console.error(say(`\nDéploiement refusé : ${error.message}`, `\nDeployment refused: ${error.message}`));
  else if (error instanceof Incident) console.error(`\n${error.message}`);
  else throw error;
  process.exit(1);
}
