// Mise en production, depuis le Mac qui tient la clé GPG et le jeton Cloudflare.
//
// Aucun déploiement ne part de GitHub : un accès volé au dépôt ne suffit pas à
// changer le code servi. Le script refuse tant que la configuration contient des
// valeurs à renseigner, que la clé publique publiée n'est pas celle qui signe,
// ou que l'arbre n'est pas propre sur main à jour avec origin/main. Il montre
// ensuite ce qui change depuis le dernier déploiement signé et demande « oui »
// (« yes » si le système est en anglais : le script parle la langue du système) :
// rien de ce qui a été récupéré ne tourne sur ce Mac avant cette relecture, à part
// ce script lui-même. Il lance alors pnpm check, exige que la CI de ce commit soit
// verte et ait construit les mêmes fichiers, signe une étiquette deploy-… avec la
// clé épinglée, déploie avec le jeton du trousseau macOS, contrôle le site en ligne
// dans Chrome (scripts/live-check.mjs) et pousse l'étiquette. Si le contrôle échoue,
// il propose de revenir à la version précédente. Le tableau de bord privé part en dernier,
// si ses réglages sont renseignés (README, « Le tableau de bord »).
//
// Usage : pnpm deploy:dry-run   toutes les vérifications, rien n'est signé ni déployé
//         pnpm deploy:prod      la mise en ligne
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { dashboardConfig, deployConfig, projectConfig } from "../src/project/config/index.ts";
import { say } from "./language.mjs";
import { checkLiveSite } from "./live-check.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dryRun = process.argv.includes("--dry-run");

const SITE_FILE = "wrangler.jsonc";
const DASHBOARD_FILE = "wrangler.dashboard.jsonc";

/** Rien n'est parti. */
class Refusal extends Error {}
/** Le site est en ligne, mais quelque chose reste à régler. */
class Incident extends Error {}

/** Lance une commande et rend sa sortie ; échoue avec son message d'erreur. */
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (result.error) throw new Refusal(say(`${command} introuvable (${result.error.message})`, `${command} not found (${result.error.message})`));
  if (result.status !== 0) throw new Refusal(say(`${command} ${args[0]} a échoué :\n${result.stderr.trim()}`, `${command} ${args[0]} failed:\n${result.stderr.trim()}`));
  return result.stdout.trim();
}

/** Lance une commande et rend son code et ses deux sorties, sans échouer. */
function capture(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  return { status: result.error ? -1 : result.status, stdout: (result.stdout ?? "").trim(), stderr: (result.stderr ?? "").trim() };
}

/** Lance le wrangler du projet, dont la sortie s'affiche ; vrai s'il a réussi. */
function wranglerSucceeds(args, env) {
  return spawnSync(join(root, "node_modules", ".bin", "wrangler"), args, { cwd: root, stdio: "inherit", env }).status === 0;
}

function step(message) {
  console.log(`\n${message}`);
}

/** Un titre de commit peut contenir des caractères invisibles, qui effaceraient des lignes à l'écran. */
function printable(text) {
  return text.replace(/[^\P{C}\n]/gu, "\ufffd");
}

/** Vrai si l'étiquette est signée par la clé épinglée. */
function isSigned(tag) {
  const { status, stderr } = capture("git", ["verify-tag", "--raw", tag]);
  const validSig = stderr.split("\n").find((line) => line.startsWith("[GNUPG:] VALIDSIG "));
  return status === 0 && validSig?.trim().split(" ").at(-1) === deployConfig.signingKeyFingerprint;
}

/** Une configuration de wrangler sans ses commentaires de ligne (aucune de ses chaînes ne contient « // »). */
async function readWranglerConfig(file) {
  const source = await readFile(join(root, file), "utf8");
  const json = source
    .split("\n")
    .map((line) => (line.trimStart().startsWith("//") ? "" : line))
    .join("\n");
  return JSON.parse(json);
}

/** Ce qui manque à un Worker pour vérifier lui-même le jeton de Cloudflare Access : l'équipe, l'audience, ou les deux. */
function missingAccess(file, vars) {
  const missing = [];
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(vars.ACCESS_TEAM_DOMAIN ?? "") || vars.ACCESS_TEAM_DOMAIN.startsWith("a-renseigner")) {
    missing.push(say(`ACCESS_TEAM_DOMAIN dans ${file} : le domaine de l'équipe Zero Trust`, `ACCESS_TEAM_DOMAIN in ${file}: the Zero Trust team domain`));
  }
  if (!/^[0-9a-f]{32,}$/.test(vars.ACCESS_AUD ?? "")) {
    missing.push(
      say(
        `ACCESS_AUD dans ${file} : l'« Application Audience (AUD) Tag » de l'application Access`,
        `ACCESS_AUD in ${file}: the Access application's "Application Audience (AUD) Tag"`,
      ),
    );
  }
  return missing;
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
  // Création réservée : seul Access dit qui peut créer un secret.
  if (projectConfig.creation === "private") missing.push(...missingAccess(SITE_FILE, vars));
  // Création ouverte : personne ne peut lire ce qui est déposé, seul un signalement permet d'agir.
  if (projectConfig.creation === "public" && !/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(projectConfig.contact.abuse ?? "")) {
    missing.push(
      say(
        "contact.abuse dans src/project/config/index.ts : l'adresse où signaler un lien abusif, obligatoire quand la création est ouverte à tous",
        "contact.abuse in src/project/config/index.ts: the address for reporting an abusive link, required when creation is open to everyone",
      ),
    );
  }
  if (deployConfig.githubRepo === null) {
    missing.push(say("githubRepo dans src/project/config/index.ts : le dépôt GitHub « propriétaire/nom »", 'githubRepo in src/project/config/index.ts: the GitHub repository, "owner/name"'));
  }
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

/**
 * Vrai si le tableau de bord part avec le site. Il est facultatif : sans aucun de ses deux
 * réglages d'Access, il reste hors ligne. Un seul des deux est un oubli.
 */
async function includesDashboard() {
  const { vars } = await readWranglerConfig(DASHBOARD_FILE);
  const missing = missingAccess(DASHBOARD_FILE, vars);
  if (missing.length === 1) throw new Refusal(`${say("valeur à renseigner :", "value to fill in:")}\n  ${missing[0]}`);
  if (missing.length === 0) return true;
  console.log(
    say(
      "  Le tableau de bord reste hors ligne : ses réglages ne sont pas renseignés (README, « Le tableau de bord »).",
      '  The dashboard stays offline: its settings are not filled in (README, "The dashboard").',
    ),
  );
  return false;
}

/** La commande qui exporte la clé publique, avec sa seule identité sans adresse. */
function exportArgs(armor) {
  return [
    ...(armor ? ["--armor"] : []),
    "--export-options",
    "export-minimal",
    "--export-filter",
    `keep-uid=uid = ${deployConfig.signingKeyIdentity}`,
    "--export",
    deployConfig.signingKeyFingerprint,
  ];
}

/**
 * Le contrôle quotidien vérifie chaque étiquette avec la clé publique du dépôt :
 * elle doit être celle qui signe, à jour (une prolongation change sa date
 * d'expiration), et ne porter aucune adresse.
 */
async function checkPublishedKey() {
  const { signingKeyFingerprint: fingerprint, signingKeyIdentity: identity, publicKeyFile } = deployConfig;
  // Un filtre qui ne garde aucune identité exporterait quand même la clé, nue : on regarde d'abord si elle a la bonne.
  const listing = capture("gpg", ["--list-keys", "--with-colons", fingerprint]);
  const hasIdentity = listing.stdout.split("\n").some((line) => {
    const fields = line.split(":");
    return fields[0] === "uid" && fields[1] !== "r" && fields[9] === identity;
  });
  if (!hasIdentity) {
    throw new Refusal(
      say(
        `la clé ${fingerprint} n'a pas encore l'identité « ${identity} », la seule qui sera publiée. Ajoutez-la (gpg demande la phrase de passe de la clé) :\n`,
        `key ${fingerprint} does not have the identity "${identity}" yet, the only one that will be published. Add it (gpg asks for the key's passphrase):\n`,
      ) +
        `  gpg --quick-add-uid ${fingerprint} "${identity}"`,
    );
  }
  const fromKeyring = spawnSync("gpg", exportArgs(false), { cwd: root });
  if (fromKeyring.error || fromKeyring.status !== 0) throw new Refusal(say(`gpg n'a pas pu exporter la clé ${fingerprint}`, `gpg could not export key ${fingerprint}`));
  const exportCommand = `gpg ${exportArgs(true)
    .map((arg) => (arg.includes(" ") ? `"${arg}"` : arg))
    .join(" ")} > ${publicKeyFile}`;
  const published = spawnSync("gpg", ["--dearmor"], { cwd: root, input: await readFile(join(root, publicKeyFile)).catch(() => Buffer.alloc(0)) });
  if (published.status !== 0 || !published.stdout.equals(fromKeyring.stdout)) {
    throw new Refusal(
      say(
        `${publicKeyFile} manque ou n'est plus à jour. Exportez la clé publique, puis commitez le fichier :\n  ${exportCommand}`,
        `${publicKeyFile} is missing or out of date. Export the public key, then commit the file:\n  ${exportCommand}`,
      ),
    );
  }
}

/** wrangler envoie les fichiers tels qu'ils sont sur le disque : ils doivent être ceux du commit. */
function checkClean() {
  if (run("git", ["status", "--porcelain"]) !== "") throw new Refusal(say("des changements ne sont pas commités", "some changes are not committed"));
}

function checkGit() {
  checkClean();
  const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch !== "main") throw new Refusal(say(`on ne déploie que main (branche actuelle : ${branch})`, `only main is deployed (current branch: ${branch})`));
  run("git", ["fetch", "--quiet", "--tags", "origin", "main"]);
  const head = run("git", ["rev-parse", "HEAD"]);
  if (head !== run("git", ["rev-parse", "origin/main"])) {
    throw new Refusal(say("main et origin/main diffèrent : poussez ou récupérez d'abord", "main and origin/main differ: push or pull first"));
  }
  return head;
}

/** La CI de ce commit doit être verte, et avoir construit exactement les mêmes fichiers. */
async function checkCi(head) {
  const runs = JSON.parse(
    run("gh", ["run", "list", "--repo", deployConfig.githubRepo, "--workflow", "ci.yml", "--commit", head, "--event", "push", "--json", "databaseId,status,conclusion", "--limit", "1"]),
  );
  const ci = runs[0];
  if (ci === undefined) throw new Refusal(say("la CI n'a pas tourné sur ce commit", "the CI has not run on this commit"));
  if (ci.status !== "completed" || ci.conclusion !== "success") {
    const state = ci.conclusion ? `${ci.status}, ${ci.conclusion}` : ci.status;
    throw new Refusal(say(`la CI de ce commit n'est pas verte (${state})`, `this commit's CI is not green (${state})`));
  }
  run(process.execPath, ["scripts/build.mjs"]);
  const directory = await mkdtemp(join(tmpdir(), "secret-share-ci-"));
  try {
    run("gh", ["run", "download", String(ci.databaseId), "--repo", deployConfig.githubRepo, "--name", "manifest", "--dir", directory]);
    const fromCi = await readFile(join(directory, "manifest.json"), "utf8");
    const local = await readFile(join(root, "dist", "manifest.json"), "utf8");
    if (fromCi !== local) throw new Refusal(say("les fichiers construits ici diffèrent de ceux de la CI", "the files built here differ from the CI's"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function describeChanges() {
  const last = capture("git", ["describe", "--tags", "--match", "deploy-*", "--abbrev=0", "HEAD"]);
  if (last.status !== 0) {
    console.log(say("  Premier déploiement : relisez tout le dépôt avant de signer.", "  First deployment: review the whole repository before signing."));
    return;
  }
  const tag = last.stdout;
  // Qui tient le compte GitHub peut pousser une étiquette. Posée sur un commit piégé, une fausse
  // le ferait disparaître de la liste ci-dessous.
  if (!isSigned(tag)) {
    const key = deployConfig.signingKeyFingerprint;
    throw new Refusal(
      say(
        `l'étiquette ${tag} n'est pas signée par la clé ${key}. Quelqu'un d'autre l'a posée : cherchez qui avant de déployer quoi que ce soit`,
        `tag ${tag} is not signed with key ${key}. Someone else created it: find out who before deploying anything`,
      ),
    );
  }
  const range = `${tag}..HEAD`;
  const commits = run("git", ["log", "--oneline", "--no-decorate", range]);
  if (commits === "") throw new Refusal(say(`rien de nouveau depuis ${tag}`, `nothing new since ${tag}`));
  const since = say(`Depuis ${tag} :`, `Since ${tag}:`);
  console.log(`  ${since}\n${printable(commits).replace(/^/gm, "    ")}\n`);
  console.log(printable(run("git", ["diff", "--stat", range])).replace(/^/gm, "    "));
  console.log(`\n  ${say("Le détail :", "In detail:")} git diff ${range}`);
}

/** Vrai si la réponse est « oui » (« yes » en anglais). */
async function ask(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(question);
  prompt.close();
  return answer.trim().toLowerCase() === say("oui", "yes");
}

async function confirm() {
  const accepted = await ask(
    dryRun
      ? say(`\nTapez « oui » si vous avez relu ces changements : leurs tests vont tourner ici. `, `\nType "yes" if you have reviewed these changes: their tests are about to run here. `)
      : say(`\nTapez « oui » si vous avez relu ces changements, pour les tester, les signer et les déployer : `, `\nType "yes" if you have reviewed these changes, to test, sign and deploy them: `),
  );
  if (!accepted) throw new Refusal(say("non confirmé", "not confirmed"));
}

/** Étiquette signée par la clé épinglée : la trace de qui a approuvé quel commit. */
function signTag(head) {
  const stamp = new Date().toISOString().slice(0, 16).replaceAll("-", "").replace(":", "").replace("T", "-");
  const tag = `deploy-${stamp}`;
  const signed = spawnSync("git", ["tag", "--sign", "--local-user", deployConfig.signingKeyFingerprint, "--message", say(`Déploiement de ${head}`, `Deployment of ${head}`), tag], {
    cwd: root,
    stdio: "inherit",
  });
  if (signed.status !== 0) throw new Refusal(say("l'étiquette n'a pas été signée", "the tag was not signed"));
  if (!isSigned(tag)) {
    capture("git", ["tag", "--delete", tag]);
    throw new Refusal(say("la signature de l'étiquette est invalide ou faite avec une autre clé", "the tag's signature is invalid or made with another key"));
  }
  return tag;
}

/** Le jeton ne quitte le trousseau que pour l'environnement de wrangler ; il n'est jamais affiché. */
function readToken() {
  // Par son chemin complet : un faux « security » placé plus tôt dans le PATH recevrait le jeton.
  // macOS le livre là, dans un dossier que seul le système peut modifier.
  const token = capture("/usr/bin/security", ["find-generic-password", "-s", deployConfig.keychainService, "-w"]);
  if (token.status !== 0 || token.stdout === "") {
    throw new Refusal(
      say(
        `jeton Cloudflare absent du trousseau (service « ${deployConfig.keychainService} »)`,
        `no Cloudflare token in the keychain (service "${deployConfig.keychainService}")`,
      ),
    );
  }
  return token.stdout;
}

/** Le tableau de bord, une fois le site en ligne et contrôlé : un échec ici ne le touche pas. */
function deployDashboard(env) {
  step(say("8. Tableau de bord", "8. Dashboard"));
  const args = ["deploy", "--config", DASHBOARD_FILE];
  if (!wranglerSucceeds(args, env)) {
    const again = `CLOUDFLARE_API_TOKEN="$(security find-generic-password -s ${deployConfig.keychainService} -w)" pnpm exec wrangler ${args.join(" ")}`;
    throw new Incident(
      say(
        `Le site est en ligne et vérifié, mais pas le tableau de bord. À relancer :\n  ${again}`,
        `The site is live and checked, but not the dashboard. Run again:\n  ${again}`,
      ),
    );
  }
  const url = `https://${dashboardConfig.domain}/`;
  console.log(say(`\nTableau de bord : ${url} (Cloudflare Access doit vous y demander de vous connecter).`, `\nDashboard: ${url} (Cloudflare Access must ask you to sign in there).`));
}

async function main() {
  step("1. Configuration");
  const wrangler = await checkConfiguration();
  const withDashboard = await includesDashboard();
  await checkPublishedKey();
  step(say("2. Dépôt", "2. Repository"));
  const head = checkGit();
  console.log(`  main = origin/main = ${head}`);
  step(say("3. Ce qui change", "3. What changes"));
  describeChanges();
  await confirm();
  step(say("4. Tests, CI et construction", "4. Tests, CI and build"));
  if (spawnSync("pnpm", ["check"], { cwd: root, stdio: "inherit" }).status !== 0) throw new Refusal(say("pnpm check a échoué", "pnpm check failed"));
  await checkCi(head);
  // Rien n'a bougé pendant les tests : ce qui part est ce qui est signé.
  checkClean();
  console.log(say("  CI verte, fichiers identiques à ceux de la CI.", "  CI green, files identical to the CI's."));
  if (dryRun) {
    console.log(say("\nSimulation terminée : tout est prêt, rien n'a été signé ni déployé.", "\nDry run done: everything is ready, nothing was signed or deployed."));
    return;
  }

  step("5. Signature");
  // Le jeton d'abord : s'il manque, rien n'est encore signé.
  const env = { ...process.env, CLOUDFLARE_API_TOKEN: readToken(), CLOUDFLARE_ACCOUNT_ID: wrangler.account_id, WRANGLER_SEND_METRICS: "false" };
  const tag = signTag(head);
  console.log(say(`  ${tag} signée par la clé ${deployConfig.signingKeyFingerprint}.`, `  ${tag} signed with key ${deployConfig.signingKeyFingerprint}.`));
  step(say("6. Déploiement", "6. Deployment"));
  const wranglerDoes = (args) => {
    if (wranglerSucceeds(args, env)) return;
    capture("git", ["tag", "--delete", tag]);
    const command = `wrangler ${args.slice(0, 4).join(" ")}`;
    throw new Refusal(say(`${command} a échoué ; l'étiquette locale est retirée`, `${command} failed; the local tag was removed`));
  };
  // Le dernier filet d'abord : R2 efface de lui-même ce que le service aurait oublié.
  const [bucket] = wrangler.r2_buckets;
  wranglerDoes(["r2", "bucket", "lifecycle", "set", bucket.bucket_name, "--file", "r2-lifecycle.json", "--jurisdiction", bucket.jurisdiction, "--force"]);
  wranglerDoes(["deploy"]);

  step(say("7. Vérification en ligne", "7. Live check"));
  let problems = [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    problems = await checkLiveSite();
    if (problems.length === 0) break;
    await sleep(10_000);
  }
  if (problems.length > 0) {
    console.error(say(`  Déployé, mais le site ne passe pas le contrôle :\n    ${problems.join("\n    ")}`, `  Deployed, but the site fails the check:\n    ${problems.join("\n    ")}`));
    const back =
      (await ask(say(`\nTapez « oui » pour revenir tout de suite à la version précédente : `, `\nType "yes" to go back to the previous version right away: `))) &&
      wranglerSucceeds(["rollback", "--message", say(`Contrôle en ligne échoué après ${tag}`, `Live check failed after ${tag}`), "--yes"], env);
    throw new Incident(
      [
        back
          ? say("La version précédente est de nouveau en ligne.", "The previous version is live again.")
          : say(
              "Pour revenir plus tard à la version précédente : tableau de bord Cloudflare, Workers, ce Worker, onglet Deployments.",
              "To go back to the previous version later: Cloudflare dashboard, Workers, this Worker, Deployments tab.",
            ),
        say(
          `L'étiquette ${tag} reste locale. Cherchez ce qui modifie les réponses (options de la zone Cloudflare, en particulier) ou fait échouer le parcours (juridiction des Durable Objects, R2).`,
          `Tag ${tag} stays local. Look for what changes the responses (the Cloudflare zone's settings, in particular) or breaks the run (Durable Objects jurisdiction, R2).`,
        ),
      ].join("\n"),
    );
  }
  console.log(say("  Chaque fichier servi a l'empreinte de la construction, et un secret s'ouvre une fois.", "  Every file served carries the build's fingerprint, and a secret opens once."));
  if (spawnSync("git", ["push", "origin", tag], { cwd: root, stdio: "inherit" }).status !== 0) {
    throw new Incident(
      say(
        `Déployé et vérifié, mais l'étiquette n'est pas partie sur GitHub : le contrôle quotidien échouera sans elle. À relancer :\n  git push origin ${tag}`,
        `Deployed and checked, but the tag did not reach GitHub: the daily check will fail without it. Run again:\n  git push origin ${tag}`,
      ),
    );
  }
  console.log(say(`\nEn ligne : https://${projectConfig.domain}/ (${tag}).`, `\nLive: https://${projectConfig.domain}/ (${tag}).`));
  if (withDashboard) deployDashboard(env);
}

try {
  await main();
} catch (error) {
  if (error instanceof Refusal) console.error(say(`\nDéploiement refusé : ${error.message}`, `\nDeployment refused: ${error.message}`));
  else if (error instanceof Incident) console.error(`\n${error.message}`);
  else throw error;
  process.exit(1);
}
