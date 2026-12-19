// Mise en production, depuis le Mac qui tient la clé GPG et le jeton Cloudflare.
//
// Aucun déploiement ne part de GitHub : un accès volé au dépôt ne suffit pas à
// changer le code servi. Le script refuse tant que la configuration contient des
// valeurs à renseigner, que la clé publique publiée n'est pas celle qui signe,
// que l'arbre n'est pas propre sur main à jour avec
// origin/main, que la CI de ce commit n'est pas verte, ou que la construction
// locale diffère de celle de la CI. Il montre ensuite ce qui change depuis le
// dernier déploiement et demande « oui » ; il signe alors une étiquette deploy-…
// avec la clé épinglée, déploie avec le jeton du trousseau macOS, vérifie le
// site en ligne et pousse l'étiquette.
//
// Usage : pnpm deploy:dry-run   toutes les vérifications, rien n'est signé ni déployé
//         pnpm deploy:prod      la mise en ligne (pnpm check passe avant, via package.json)
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { deployConfig, projectConfig } from "../src/project/config/index.ts";
import { checkLiveSite } from "./live-check.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dryRun = process.argv.includes("--dry-run");

class Refusal extends Error {}

/** Lance une commande et rend sa sortie ; échoue avec son message d'erreur. */
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (result.error) throw new Refusal(`${command} introuvable (${result.error.message})`);
  if (result.status !== 0) throw new Refusal(`${command} ${args[0]} a échoué :\n${result.stderr.trim()}`);
  return result.stdout.trim();
}

/** Lance une commande et rend son code et ses deux sorties, sans échouer. */
function capture(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  return { status: result.error ? -1 : result.status, stdout: (result.stdout ?? "").trim(), stderr: (result.stderr ?? "").trim() };
}

function step(message) {
  console.log(`\n${message}`);
}

/** wrangler.jsonc sans ses commentaires de ligne (aucune de ses chaînes ne contient « // »). */
async function readWranglerConfig() {
  const source = await readFile(join(root, "wrangler.jsonc"), "utf8");
  const json = source
    .split("\n")
    .map((line) => (line.trimStart().startsWith("//") ? "" : line))
    .join("\n");
  return JSON.parse(json);
}

async function checkConfiguration() {
  const wrangler = await readWranglerConfig();
  const vars = wrangler.vars ?? {};
  const missing = [];
  if (!/^[0-9a-f]{32}$/.test(wrangler.account_id ?? "")) {
    missing.push("account_id dans wrangler.jsonc : l'identifiant du compte Cloudflare dédié");
  }
  if (projectConfig.domain.endsWith(".invalid")) {
    missing.push("domain dans src/project/config/index.ts et routes dans wrangler.jsonc : le domaine dédié");
  }
  // Création réservée : le Worker vérifie lui-même le jeton d'Access, il lui faut l'équipe et l'audience.
  if (projectConfig.creation === "private") {
    if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(vars.ACCESS_TEAM_DOMAIN ?? "") || vars.ACCESS_TEAM_DOMAIN.startsWith("a-renseigner")) {
      missing.push("ACCESS_TEAM_DOMAIN dans wrangler.jsonc : le domaine de l'équipe Zero Trust");
    }
    if (!/^[0-9a-f]{32,}$/.test(vars.ACCESS_AUD ?? "")) {
      missing.push("ACCESS_AUD dans wrangler.jsonc : l'« Application Audience (AUD) Tag » de l'application Access");
    }
  }
  // Création ouverte : personne ne peut lire ce qui est déposé, seul un signalement permet d'agir.
  if (projectConfig.creation === "public" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(projectConfig.contact.abuse ?? "")) {
    missing.push("contact.abuse dans src/project/config/index.ts : l'adresse où signaler un lien abusif, obligatoire quand la création est ouverte à tous");
  }
  if (deployConfig.githubRepo === null) {
    missing.push("githubRepo dans src/project/config/index.ts : le dépôt GitHub « propriétaire/nom »");
  }
  if (missing.length > 0) throw new Refusal(`valeurs à renseigner :\n  ${missing.join("\n  ")}`);
  if (!["eu", "none"].includes(vars.DO_JURISDICTION)) throw new Refusal("DO_JURISDICTION doit valoir « eu » (ou « none »)");
  if (vars.DO_JURISDICTION === "none") {
    console.log("  Attention : DO_JURISDICTION vaut « none », les Durable Objects ne sont pas gardés dans l'UE.");
  }
  return wrangler;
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
      `la clé ${fingerprint} n'a pas encore l'identité « ${identity} », la seule qui sera publiée. Ajoutez-la (gpg demande la phrase de passe de la clé) :\n` +
        `  gpg --quick-add-uid ${fingerprint} "${identity}"`,
    );
  }
  const fromKeyring = spawnSync("gpg", exportArgs(false), { cwd: root });
  if (fromKeyring.error || fromKeyring.status !== 0) throw new Refusal(`gpg n'a pas pu exporter la clé ${fingerprint}`);
  const exportCommand = `gpg ${exportArgs(true)
    .map((arg) => (arg.includes(" ") ? `"${arg}"` : arg))
    .join(" ")} > ${publicKeyFile}`;
  const published = spawnSync("gpg", ["--dearmor"], { cwd: root, input: await readFile(join(root, publicKeyFile)).catch(() => Buffer.alloc(0)) });
  if (published.status !== 0 || !published.stdout.equals(fromKeyring.stdout)) {
    throw new Refusal(`${publicKeyFile} manque ou n'est plus à jour. Exportez la clé publique, puis commitez le fichier :\n  ${exportCommand}`);
  }
}

function checkGit() {
  if (run("git", ["status", "--porcelain"]) !== "") throw new Refusal("des changements ne sont pas commités");
  const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch !== "main") throw new Refusal(`on ne déploie que main (branche actuelle : ${branch})`);
  run("git", ["fetch", "--quiet", "--tags", "origin", "main"]);
  const head = run("git", ["rev-parse", "HEAD"]);
  if (head !== run("git", ["rev-parse", "origin/main"])) {
    throw new Refusal("main et origin/main diffèrent : poussez ou récupérez d'abord");
  }
  return head;
}

/** La CI de ce commit doit être verte, et avoir construit exactement les mêmes fichiers. */
async function checkCi(head) {
  const runs = JSON.parse(
    run("gh", ["run", "list", "--repo", deployConfig.githubRepo, "--workflow", "ci.yml", "--commit", head, "--event", "push", "--json", "databaseId,status,conclusion", "--limit", "1"]),
  );
  const ci = runs[0];
  if (ci === undefined) throw new Refusal("la CI n'a pas tourné sur ce commit");
  if (ci.status !== "completed" || ci.conclusion !== "success") {
    throw new Refusal(`la CI de ce commit n'est pas verte (${ci.status}${ci.conclusion ? `, ${ci.conclusion}` : ""})`);
  }
  run(process.execPath, ["scripts/build.mjs"]);
  const directory = await mkdtemp(join(tmpdir(), "secret-share-ci-"));
  try {
    run("gh", ["run", "download", String(ci.databaseId), "--repo", deployConfig.githubRepo, "--name", "manifest", "--dir", directory]);
    const fromCi = await readFile(join(directory, "manifest.json"), "utf8");
    const local = await readFile(join(root, "dist", "manifest.json"), "utf8");
    if (fromCi !== local) throw new Refusal("les fichiers construits ici diffèrent de ceux de la CI");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function describeChanges() {
  const last = capture("git", ["describe", "--tags", "--match", "deploy-*", "--abbrev=0", "HEAD"]);
  if (last.status !== 0) {
    console.log("  Premier déploiement : relisez tout le dépôt avant de signer.");
    return;
  }
  const range = `${last.stdout}..HEAD`;
  const commits = run("git", ["log", "--oneline", "--no-decorate", range]);
  if (commits === "") throw new Refusal(`rien de nouveau depuis ${last.stdout}`);
  console.log(`  Depuis ${last.stdout} :\n${commits.replace(/^/gm, "    ")}\n`);
  console.log(run("git", ["diff", "--stat", range]).replace(/^/gm, "    "));
}

async function confirm() {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question("\nTapez « oui » pour signer et déployer cette version : ");
  prompt.close();
  if (answer.trim().toLowerCase() !== "oui") throw new Refusal("non confirmé");
}

/** Étiquette signée par la clé épinglée : la trace de qui a approuvé quel commit. */
function signTag(head) {
  const stamp = new Date().toISOString().slice(0, 16).replaceAll("-", "").replace(":", "").replace("T", "-");
  const tag = `deploy-${stamp}`;
  execFileSync("git", ["tag", "--sign", "--local-user", deployConfig.signingKeyFingerprint, "--message", `Déploiement de ${head}`, tag], {
    cwd: root,
    stdio: "inherit",
  });
  const verified = capture("git", ["verify-tag", "--raw", tag]);
  const validSig = verified.stderr.split("\n").find((line) => line.startsWith("[GNUPG:] VALIDSIG "));
  const primaryKey = validSig?.trim().split(" ").at(-1);
  if (verified.status !== 0 || primaryKey !== deployConfig.signingKeyFingerprint) {
    capture("git", ["tag", "--delete", tag]);
    throw new Refusal("la signature de l'étiquette est invalide ou faite avec une autre clé");
  }
  return tag;
}

/** Le jeton ne quitte le trousseau que pour l'environnement de wrangler ; il n'est jamais affiché. */
function readToken() {
  const token = capture("security", ["find-generic-password", "-s", deployConfig.keychainService, "-w"]);
  if (token.status !== 0 || token.stdout === "") {
    throw new Refusal(`jeton Cloudflare absent du trousseau (service « ${deployConfig.keychainService} »)`);
  }
  return token.stdout;
}

async function main() {
  step("1. Configuration");
  const wrangler = await checkConfiguration();
  await checkPublishedKey();
  step("2. Dépôt");
  const head = checkGit();
  console.log(`  main = origin/main = ${head}`);
  step("3. CI et construction");
  await checkCi(head);
  console.log("  CI verte, fichiers identiques à ceux de la CI.");
  step("4. Ce qui change");
  describeChanges();
  if (dryRun) {
    console.log("\nSimulation terminée : tout est prêt, rien n'a été signé ni déployé.");
    return;
  }
  await confirm();

  step("5. Signature");
  const tag = signTag(head);
  console.log(`  ${tag} signée par la clé ${deployConfig.signingKeyFingerprint}.`);
  step("6. Déploiement");
  const token = readToken();
  const deployed = spawnSync(join(root, "node_modules", ".bin", "wrangler"), ["deploy"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: wrangler.account_id, WRANGLER_SEND_METRICS: "false" },
  });
  if (deployed.status !== 0) {
    capture("git", ["tag", "--delete", tag]);
    throw new Refusal("wrangler deploy a échoué ; l'étiquette locale est retirée");
  }

  step("7. Vérification en ligne");
  let problems = [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    problems = await checkLiveSite();
    if (problems.length === 0) break;
    await sleep(10_000);
  }
  if (problems.length > 0) {
    throw new Refusal(
      `déployé, mais le site ne sert pas la construction attendue :\n  ${problems.join("\n  ")}\n` +
        `L'étiquette ${tag} reste locale. Cherchez ce qui modifie les réponses (options de la zone Cloudflare, en particulier).`,
    );
  }
  console.log("  Chaque fichier servi a l'empreinte de la construction.");
  execFileSync("git", ["push", "origin", tag], { cwd: root, stdio: "inherit" });
  console.log(`\nEn ligne : https://${projectConfig.domain}/ (${tag}).`);
}

try {
  await main();
} catch (error) {
  if (!(error instanceof Refusal)) throw error;
  console.error(`\nDéploiement refusé : ${error.message}`);
  process.exit(1);
}
