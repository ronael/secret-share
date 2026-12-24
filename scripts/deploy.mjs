// Mise en production, depuis le Mac qui tient la clé GPG et le jeton Cloudflare.
//
// Aucun déploiement ne part de GitHub : un accès volé au dépôt ne suffit pas à
// changer le code servi. Le script refuse tant que la configuration contient des
// valeurs à renseigner (dans une copie, celles de l'instance d'origine aussi), qu'il
// manque un outil, que la clé publique publiée n'est pas celle qui signe, ou que
// l'arbre n'est pas propre sur main à jour avec origin/main. Il montre
// ensuite ce qui change depuis le dernier déploiement signé et demande « oui »
// (« yes » si le système est en anglais : le script parle la langue du système) :
// rien de ce qui a été récupéré ne tourne sur ce Mac avant cette relecture, à part
// ce script lui-même. Il lance alors pnpm check, exige que la CI de ce commit soit
// verte et ait construit les mêmes fichiers, signe une étiquette deploy-… avec la
// clé épinglée, déploie avec le jeton du trousseau macOS, contrôle le site en ligne
// dans Chrome (scripts/live-check.mjs) et pousse l'étiquette. Si le contrôle échoue,
// il propose de revenir à la version précédente. Le tableau de bord privé part en dernier ;
// la première fois, le script donne le lien qui crée sa passkey (scripts/passkey.mjs).
//
// Une étiquette n'arrive donc sur GitHub qu'avec un site en ligne et contrôlé. Signée ici et
// absente de GitHub, elle est celle d'une mise en ligne arrêtée en route : relancé, le script la
// reprend sans rien redemander, puisque ce commit est déjà relu et signé.
//
// Usage : pnpm deploy:dry-run   toutes les vérifications faites avant de signer ; ni signature, ni jeton Cloudflare
//         pnpm deploy:prod      la mise en ligne
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { dashboardConfig, deployConfig, projectConfig } from "../src/project/config/index.ts";
import { capture, cloudflareEnv, DASHBOARD_FILE, readWranglerConfig, Refusal, root, SITE_FILE, wranglerSucceeds } from "./cloudflare.mjs";
import { say } from "./language.mjs";
import { checkLiveSite, openChrome } from "./live-check.mjs";
import { publishedAddress } from "./new-address.mjs";
import { originalValues } from "./original.mjs";
import { givePasskeyLink, hadPasskeyLink } from "./passkey.mjs";
import { ensureAccountName } from "./workers-dev.mjs";

const dryRun = process.argv.includes("--dry-run");

/** Le site est en ligne, mais quelque chose reste à régler. Avant cela, un `Refusal` : rien n'est parti. */
class Incident extends Error {}

/** Lance une commande et rend sa sortie ; échoue avec son message d'erreur. */
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (result.error) throw new Refusal(say(`${command} introuvable (${result.error.message})`, `${command} not found (${result.error.message})`));
  if (result.status !== 0) throw new Refusal(say(`${command} ${args[0]} a échoué :\n${result.stderr.trim()}`, `${command} ${args[0]} failed:\n${result.stderr.trim()}`));
  return result.stdout.trim();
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
  if (deployConfig.githubRepo === null) {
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

/**
 * Deux outils ne servent que plus loin, gh après tous les tests et Chrome une fois le site en ligne :
 * mieux vaut apprendre tout de suite qu'il en manque un. gpg, lui, sert juste après.
 */
async function checkTools() {
  // La même demande qu'à l'étape 4 : gh doit être connectée, à un compte qui voit ce dépôt.
  run("gh", ["run", "list", "--repo", deployConfig.githubRepo, "--limit", "1", "--json", "databaseId"]);
  try {
    await (await openChrome([])).close();
  } catch (error) {
    throw new Refusal(error.message);
  }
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
  if (listing.status !== 0) {
    throw new Refusal(
      listing.status === -1
        ? say("gpg introuvable : installez GnuPG", "gpg not found: install GnuPG")
        : say(`la clé ${fingerprint} n'est pas dans le trousseau GPG de ce poste`, `key ${fingerprint} is not in this computer's GPG keyring`),
    );
  }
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

/**
 * La dernière mise en ligne allée au bout, et celle de ce commit qui s'est arrêtée en route ; null
 * s'il n'y en a pas. Une étiquette signée ici mais absente de GitHub est celle d'un arrêt.
 */
function pastDeployments(head) {
  const published = new Set(run("git", ["ls-remote", "--tags", "--refs", "origin", "deploy-*"]).split("\n").map((line) => line.split("refs/tags/")[1]));
  const kept = run("git", ["tag", "--list", "deploy-*"]).split("\n").filter((tag) => tag !== "" && !published.has(tag));
  const last = capture("git", ["describe", "--tags", "--match", "deploy-*", ...kept.flatMap((tag) => ["--exclude", tag]), "--abbrev=0", head]);
  const interrupted = kept.filter((tag) => run("git", ["rev-parse", `${tag}^{commit}`]) === head && isSigned(tag));
  return { last: last.status === 0 ? last.stdout : null, interrupted: interrupted.at(-1) ?? null };
}

function describeChanges(tag) {
  if (tag === null) {
    console.log(say("  Premier déploiement : relisez tout le dépôt avant de signer.", "  First deployment: review the whole repository before signing."));
    return;
  }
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

/** Pose une question et rend ce qui a été tapé. */
async function ask(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(question);
  prompt.close();
  return answer.trim();
}

/** Vrai si la réponse est « oui » (« yes » en anglais). */
async function agrees(question) {
  return (await ask(question)).toLowerCase() === say("oui", "yes");
}

async function confirm() {
  const accepted = await agrees(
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
  // git garde pour lui l'entrée de gpg, qui ne sait alors plus dans quel terminal demander la phrase de passe.
  const terminal = spawnSync("tty", { encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  const signed = spawnSync("git", ["tag", "--sign", "--local-user", deployConfig.signingKeyFingerprint, "--message", say(`Déploiement de ${head}`, `Deployment of ${head}`), tag], {
    cwd: root,
    stdio: "inherit",
    env: terminal.status === 0 ? { GPG_TTY: terminal.stdout.trim(), ...process.env } : process.env,
  });
  if (signed.status !== 0) throw new Refusal(say("l'étiquette n'a pas été signée", "the tag was not signed"));
  if (!isSigned(tag)) {
    capture("git", ["tag", "--delete", tag]);
    throw new Refusal(say("la signature de l'étiquette est invalide ou faite avec une autre clé", "the tag's signature is invalid or made with another key"));
  }
  return tag;
}

/** Le site est en ligne mais ne passe pas le contrôle : propose la version d'avant, `last`, s'il y en a une, et dit comment reprendre. */
async function stopAfterFailedCheck(problems, tag, last, env) {
  console.error(say(`  Déployé, mais le site ne passe pas le contrôle :\n    ${problems.join("\n    ")}`, `  Deployed, but the site fails the check:\n    ${problems.join("\n    ")}`));
  // La première fois, il n'y a pas de version précédente.
  const back =
    last !== null &&
    (await agrees(say(`\nTapez « oui » pour revenir tout de suite à la version précédente : `, `\nType "yes" to go back to the previous version right away: `))) &&
    wranglerSucceeds(["rollback", "--message", say(`Contrôle en ligne échoué après ${tag}`, `Live check failed after ${tag}`), "--yes"], env);
  // Retirée du site, cette version ne doit pas repartir sans être relue et signée de nouveau.
  if (back) capture("git", ["tag", "--delete", tag]);
  throw new Incident(
    [
      say(
        "Cherchez ce qui modifie les réponses (options de la zone Cloudflare, en particulier) ou fait échouer le parcours (juridiction des Durable Objects, R2).",
        "Look for what changes the responses (the Cloudflare zone's settings, in particular) or breaks the run (Durable Objects jurisdiction, R2).",
      ),
      back
        ? say("La version précédente est de nouveau en ligne.", "The previous version is live again.")
        : say(
            `Le site reste en ligne tel quel. Une fois la cause réglée, relancez : ${tag} reprendra, sans nouvelle signature.`,
            `The site stays live as it is. Once the cause is fixed, run this again: ${tag} will resume, with no new signature.`,
          ),
      ...(back || last === null
        ? []
        : [
            say(
              "Pour revenir plus tard à la version précédente : tableau de bord Cloudflare, Workers, ce Worker, onglet Deployments.",
              "To go back to the previous version later: Cloudflare dashboard, Workers, this Worker, Deployments tab.",
            ),
          ]),
    ].join("\n"),
  );
}

/** Le tableau de bord, une fois le site en ligne et contrôlé : un échec ici ne le touche pas. */
async function deployDashboard(env) {
  step(say("8. Tableau de bord", "8. Dashboard"));
  const args = ["deploy", "--config", DASHBOARD_FILE];
  if (!wranglerSucceeds(args, env)) {
    const again = `CLOUDFLARE_API_TOKEN="$(security find-generic-password -s ${deployConfig.keychainService} -w)" pnpm exec wrangler ${args.join(" ")}`;
    throw new Incident(
      say(
        `Le site est en ligne et vérifié, mais pas le tableau de bord. À relancer :\n  ${again}\nPuis, si sa passkey n'existe pas encore :\n  pnpm passkey`,
        `The site is live and checked, but not the dashboard. Run again:\n  ${again}\nThen, if its passkey does not exist yet:\n  pnpm passkey`,
      ),
    );
  }
  console.log(say(`\nTableau de bord : https://${dashboardConfig.domain}/`, `\nDashboard: https://${dashboardConfig.domain}/`));
  // Un tableau tout neuf attend la passkey qui l'ouvrira. Si Cloudflare n'en dit rien, on ne sait pas s'il en a une.
  const hadLink = hadPasskeyLink(env);
  if (hadLink || (hadLink === false && (await givePasskeyLink(env)))) return;
  throw new Incident(
    say(
      "Le site et le tableau de bord sont en ligne, mais le lien qui crée la passkey du tableau n'a pas pu être préparé. Si elle n'existe pas encore :\n  pnpm passkey",
      "The site and the dashboard are live, but the link that creates the dashboard's passkey could not be prepared. If it does not exist yet:\n  pnpm passkey",
    ),
  );
}

async function main() {
  step("1. Configuration");
  const wrangler = await checkConfiguration();
  await checkTools();
  await checkPublishedKey();
  step(say("2. Dépôt", "2. Repository"));
  const head = checkGit();
  console.log(`  main = origin/main = ${head}`);
  step(say("3. Ce qui change", "3. What changes"));
  const { last, interrupted } = pastDeployments(head);
  if (interrupted === null) {
    describeChanges(last);
    await confirm();
  } else {
    console.log(say(`  Rien depuis ${interrupted}, que vous avez relue et signée, mais qui s'est arrêtée en route : elle reprend.`, `  Nothing since ${interrupted}, which you reviewed and signed but which stopped along the way: it resumes.`));
  }
  step(say("4. Tests, CI et construction", "4. Tests, CI and build"));
  if (spawnSync("pnpm", ["check"], { cwd: root, stdio: "inherit" }).status !== 0) throw new Refusal(say("pnpm check a échoué", "pnpm check failed"));
  await checkCi(head);
  // Rien n'a bougé pendant les tests : ce qui part est ce qui est signé.
  checkClean();
  console.log(say("  CI verte, fichiers identiques à ceux de la CI.", "  CI green, files identical to the CI's."));
  if (dryRun) {
    console.log(
      say(
        "\nSimulation terminée : le dépôt, les tests et la CI sont bons, rien n'a été signé ni déployé. La signature et ce qui est chez Cloudflare (jeton, compte, domaine, stockage) n'ont pas été essayés.",
        "\nDry run done: the repository, the tests and the CI are fine, nothing was signed or deployed. The signature and what lives at Cloudflare (token, account, domain, storage) were not tried.",
      ),
    );
    return;
  }

  step("5. Signature");
  // Le jeton et le nom du compte d'abord : s'il en manque un, rien n'est encore signé.
  const env = cloudflareEnv(wrangler.account_id);
  await ensureAccountName(env, ask);
  const tag = interrupted ?? signTag(head);
  console.log(say(`  ${tag} signée par la clé ${deployConfig.signingKeyFingerprint}.`, `  ${tag} signed with key ${deployConfig.signingKeyFingerprint}.`));
  step(say("6. Déploiement", "6. Deployment"));
  const wranglerDoes = (args) => {
    if (wranglerSucceeds(args, env)) return;
    const command = `wrangler ${args.slice(0, 4).join(" ")}`;
    throw new Refusal(say(`${command} a échoué. Une fois la cause réglée, relancez : ${tag} reprendra, sans nouvelle signature`, `${command} failed. Once the cause is fixed, run this again: ${tag} will resume, with no new signature`));
  };
  // Le dernier filet d'abord : R2 efface de lui-même ce que le service aurait oublié.
  const [bucket] = wrangler.r2_buckets;
  wranglerDoes(["r2", "bucket", "lifecycle", "set", bucket.bucket_name, "--file", "r2-lifecycle.json", "--jurisdiction", bucket.jurisdiction, "--force"]);
  wranglerDoes(["deploy"]);

  step(say("7. Vérification en ligne", "7. Live check"));
  const ip = await publishedAddress(projectConfig.domain);
  let problems = [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    problems = await checkLiveSite(undefined, ip);
    if (problems.length === 0) break;
    // Un essai crée jusqu'à deux secrets : cette pause les garde sous la limite par adresse (`limits.creationsPerMinute`).
    await sleep(10_000);
  }
  if (problems.length > 0) await stopAfterFailedCheck(problems, tag, last, env);
  const tried =
    projectConfig.creation === "private"
      ? say("la page où l'on crée est fermée à qui n'est pas admis", "the page for creating secrets is closed to anyone not admitted")
      : say("deux secrets de test, un texte et un fichier, s'ouvrent une fois", "two test secrets, a text and a file, open once");
  console.log(say(`  Chaque fichier servi a l'empreinte de la construction, et ${tried}.`, `  Every file served carries the build's fingerprint, and ${tried}.`));
  if (spawnSync("git", ["push", "origin", tag], { cwd: root, stdio: "inherit" }).status !== 0) {
    throw new Incident(
      say(
        `Déployé et vérifié, mais l'étiquette n'est pas partie sur GitHub : le contrôle quotidien échouera sans elle. À relancer :\n  git push origin ${tag}`,
        `Deployed and checked, but the tag did not reach GitHub: the daily check will fail without it. Run again:\n  git push origin ${tag}`,
      ),
    );
  }
  console.log(say(`\nEn ligne : https://${projectConfig.domain}/ (${tag}).`, `\nLive: https://${projectConfig.domain}/ (${tag}).`));
  await deployDashboard(env);
}

try {
  await main();
} catch (error) {
  if (error instanceof Refusal) console.error(say(`\nDéploiement refusé : ${error.message}`, `\nDeployment refused: ${error.message}`));
  else if (error instanceof Incident) console.error(`\n${error.message}`);
  else throw error;
  process.exit(1);
}
