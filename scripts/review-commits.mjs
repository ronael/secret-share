// Relit des commits avant qu'ils ne partent, comme le ferait une première relecture.
//
// Trois hooks git l'appellent (`pnpm hooks` les installe), et la CI le relance sur chaque pull
// request avec la version de la base : « --no-verify » n'y échappe pas, et une branche ne peut pas
// changer une règle et l'enfreindre du même geste. Il refuse :
//   - un message qui ne dit pas ce que fait le commit, ni pourquoi, ou qui porte une autre signature ;
//   - un secret, un fichier de secrets, un rapport d'audit, ou un mot de la liste privée de ce poste ;
//   - un commit qui retire des tests ou ajoute une dépendance sans le dire ;
//   - un exemple publié du format (docs/format/) changé ou retiré ;
//   - ce que seul le propriétaire décide : pousser sur main, effacer une branche sur GitHub, poser
//     une étiquette deploy-….
// Ce qu'il accepte parce que c'est expliqué, il le liste : « À relire avant la fusion ». Cette liste
// est pour une personne : aucun contrôle ne remplace ses yeux sur ces fichiers-là.
//
// Il n'emprunte que language.mjs, copié avec lui : rien de l'arbre en cours ne tourne à sa place.
//
// Usage : node scripts/review-commits.mjs [origin/main..HEAD]   des commits (pnpm review)
//         node scripts/review-commits.mjs --message <fichier>   un message (hook commit-msg)
//         node scripts/review-commits.mjs --staged              l'index (hook pre-commit)
//         node scripts/review-commits.mjs --push                ce qui part (hook pre-push, sur l'entrée standard)
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { say } from "./language.mjs";

const SELF = "scripts/review-commits.mjs";
const PROTECTED = "refs/heads/main";
/**
 * Les mots du propriétaire, recopiés par qui pousse à sa demande : `OWNER_APPROVED="oui, pousse" git push …`.
 * Un rappel, pas un verrou : rien n'empêche de les inventer. Le verrou est sur GitHub, qui n'avance main que
 * si la CI est verte, et ne met en ligne qu'après une approbation donnée hors de ce poste.
 */
const approval = (process.env.OWNER_APPROVED ?? "").trim();

/** Ce qui tient les règles. Y toucher s'explique, et se relit avant la fusion. */
const GUARDS = [
  /^(?:AGENTS|CLAUDE|THREAT-MODEL)\.md$/,
  /^\.(?:claude|codex|githooks|github)\//,
  /^(?:oxlint|vitest\.\w+)\.config\.ts$/,
  /(?:^|\/)tsconfig[\w.]*\.json$/,
  /^(?:pnpm-workspace\.yaml|\.npmrc|\.nvmrc|\.gitignore)$/,
  /^scripts\/(?:review-commits|hooks|sabotage|sonarjs-for-oxlint)\.mjs$/,
  /^test\/(?:sabotages\/|node\/(?:architecture|config|format|guards|threat-model|review-commits)\.test\.ts$)/,
];
/** Le cœur : ce qui chiffre, garde, efface, protège, construit et met en ligne. */
const CORE = [
  /^src\/(?:crypto|shared|worker|dashboard\/worker|cli)\//,
  /^src\/project\/config\//,
  /^(?:wrangler(?:\.dashboard)?\.jsonc|r2-lifecycle\.json)$/,
  /^docs\/format\//,
  /^scripts\/(?:build|build-cli|cloudflare|commit|deploy|live-check|neutralize|original|pages|passkey)\.mjs$/,
];

/** Une signature de trop, ou la réclame d'un outil : un commit est signé par son auteur seul. */
const SIGNATURES = [/^[\w-]*(?:co-authored|assisted|generated)-(?:by|with)\s*:/im, /\b(?:generated|written|created) (?:with|by|using) \[/i, /\u{1F916}/u];
/** Les jetons et clés reconnaissables. On ne les affiche jamais : seulement le fichier et la ligne. */
const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{60,})\b/,
  /\bnpm_[A-Za-z0-9]{36}\b/,
  /\bsq[pau]_[a-f0-9]{40}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bCLOUDFLARE_API_(?:TOKEN|KEY)\W{1,5}[A-Za-z0-9_-]{30,}/,
  /\bcf(?:k|ut|at|oat)_[A-Za-z0-9_-]{30,}/,
];
/**
 * Un export HAR en est un aussi : il contient les liens de la visite, clés comprises. Et un rapport
 * d'audit : il décrit des failles pas encore corrigées, et ce dépôt est public.
 */
const SECRET_FILES = [
  /(?:^|\/)\.(?:env|dev\.vars)(?:$|\.)/,
  /(?:^|\/)id_(?:rsa|ed25519|ecdsa)$/,
  /\.(?:pem|key|p12|har|sarif)$/,
  /(?:^|\/)(?:final|report|findings|baseline)[\w-]*\.(?:md|json)$/i,
];
const isSecretFile = (path) => matches(SECRET_FILES, path) && !path.endsWith(".example");

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
const TESTS = /^test\/.*\.test\.ts$/;
const TEST_CASE = /^ *(?:it|test)\b[^(\n]*\(/gm;
const TITLE_MAX = 100;

/** Lance git et rend sa sortie ; `null` s'il refuse, ce qui est la réponse attendue pour un fichier absent. */
function git(...args) {
  const { status, stdout } = spawnSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return status === 0 ? stdout : null;
}

const lines = (text) => (text ?? "").split("\n").filter(Boolean);
const show = (revision, path) => git("show", `${revision}:${path}`);
const matches = (patterns, text) => patterns.some((pattern) => pattern.test(text));

/** Le message nomme-t-il ce mot, entier ? */
function names(message, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`);
  return new RegExp(`(?:^|[^\\w@/-])${escaped}(?:$|[^\\w/-])`, "m").test(message);
}

/**
 * Les mots que ce poste ne veut jamais publier (un nom, une adresse, une clé), un motif par ligne.
 * La liste vit hors du dépôt, qui est public : `git config hooks.privateWords <fichier>`. On ne les
 * affiche jamais, seulement leur numéro de ligne.
 */
function privateWords() {
  const file = git("config", "--type=path", "--get", "hooks.privateWords")?.trim();
  if (!file) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((line, index) => (line.trim() === "" || line.startsWith("#") ? [] : [{ pattern: new RegExp(line.trim(), "iu"), number: index + 1 }]));
}

const hidden = (text, words) => words.filter(({ pattern }) => pattern.test(text)).map(({ number }) => say(`mot privé (ligne ${number} de votre liste)`, `private word (line ${number} of your list)`));

/** Le titre et le corps d'un message, sans ce que git y ajoute pour l'éditeur. */
function parseMessage(text) {
  const [kept = ""] = text.split(/^# -+ >8 -+$/m);
  const [title = "", ...body] = kept.split("\n").filter((line) => !line.startsWith("#"));
  return { title: title.trim(), body: body.join("\n").trim() };
}

/** Ce qui ne va pas dans un message de commit. */
export function messageProblems(text, words = []) {
  const { title, body } = parseMessage(text);
  if (/^(?:Merge|Revert) /.test(title)) return hidden(text, words);
  const problems = [];
  if (title.split(/\s+/).length < 3 || /^(?:wip|tmp|fixup!|squash!)/i.test(title)) {
    problems.push(say(`le titre dit en une phrase ce que fait le commit (« Refuse un lien abîmé ») ; reçu : « ${title} »`, `the title says in one sentence what the commit does ("Refuse a damaged link"); got "${title}"`));
  }
  if (title.length > TITLE_MAX) problems.push(say(`titre trop long : ${title.length} caractères, ${TITLE_MAX} au plus`, `title too long: ${title.length} characters, ${TITLE_MAX} at most`));
  if (body === "") problems.push(say("le corps du message dit pourquoi, en une phrase au moins", "the message body says why, in at least one sentence"));
  if (matches(SIGNATURES, text)) problems.push(say("un commit est signé par son auteur seul : ni co-auteur, ni mention d'un outil", "a commit is signed by its author alone: no co-author, no mention of a tool"));
  return [...problems, ...hidden(text, words)];
}

/** Ce qu'un diff ajoute et qui n'a rien à faire dans un dépôt public : « fichier:ligne : genre », jamais la valeur. */
export function leaks(diff, words = []) {
  const found = [];
  let file = "";
  let line = 0;
  for (const text of diff.split("\n")) {
    const hunk = /^@@ -\S+ \+(\d+)/.exec(text);
    if (text.startsWith("+++ ")) {
      file = text.slice(4).replace(/^b\//, "");
      if (isSecretFile(file)) found.push(say(`${file} : fichier de secrets ou rapport d'audit`, `${file}: secrets file or audit report`));
    } else if (hunk) {
      line = Number(hunk[1]);
    } else if (text.startsWith("+")) {
      const kinds = [...(matches(SECRETS, text) ? [say("jeton ou clé", "token or key")] : []), ...hidden(text, words)];
      found.push(...kinds.map((kind) => `${file}:${line} : ${kind}`));
      line += 1;
    }
  }
  return found;
}

const diffOf = (from, to) => git("diff", "-U0", "--no-color", "--no-ext-diff", from, to) ?? "";

/** Garde-fous et cœur touchés, exceptions au linter : permis si le message l'explique, ce que `messageProblems` exige déjà de tous. */
function sensitiveRule({ sha, parent, paths, notices }) {
  const guards = paths.filter((path) => matches(GUARDS, path));
  const core = paths.filter((path) => matches(CORE, path));
  if (guards.length > 0) notices.push(say(`garde-fous : ${guards.join(", ")}`, `safeguards: ${guards.join(", ")}`));
  if (core.length > 0) notices.push(say(`cœur sensible : ${core.join(", ")}`, `sensitive core: ${core.join(", ")}`));
  const exceptions = lines(diffOf(parent, sha)).filter((line) => line.startsWith("+") && line.includes("lint-disable"));
  notices.push(...exceptions.map((line) => say(`exception au linter : ${line.slice(1).trim()}`, `linter exception: ${line.slice(1).trim()}`)));
  return [];
}

const countTests = (text) => (text ?? "").match(TEST_CASE)?.length ?? 0;

/** Des tests en moins : le message doit parler de tests, et la relecture les voir. */
function testsRule({ sha, parent, message, paths, notices }) {
  const lost = paths.filter((path) => TESTS.test(path)).map((path) => ({ path, count: countTests(show(parent, path)) - countTests(show(sha, path)) }));
  const total = lost.reduce((sum, { count }) => sum + count, 0);
  if (total <= 0) return [];
  const where = lost.filter(({ count }) => count > 0).map(({ path, count }) => `${path} (−${count})`).join(", ");
  if (!/\btests?\b/i.test(message)) return [say(`${total} test(s) de moins, dans ${where} : dites-le dans le message, et pourquoi`, `${total} fewer test(s), in ${where}: say so in the message, and why`)];
  notices.push(say(`tests retirés : ${where}`, `tests removed: ${where}`));
  return [];
}

/** Les dépendances d'un package.json, tous champs confondus. */
function dependencies(text) {
  const manifest = text === null ? {} : JSON.parse(text);
  return new Map(DEPENDENCY_FIELDS.flatMap((field) => Object.entries(manifest[field] ?? {}).map(([name, version]) => [name, { version, field }])));
}

const isLoose = (version) => !/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version);

/** Une version est exacte, sauf celle qui ne l'a jamais été (les types de Node) ; une dépendance de plus se nomme. */
function dependencyRule({ sha, parent, message, paths, notices }) {
  const changed = paths.includes("package.json");
  if (!changed && paths.includes("pnpm-lock.yaml")) notices.push(say("pnpm-lock.yaml change sans package.json : regardez quelles versions bougent", "pnpm-lock.yaml changes without package.json: look at which versions move"));
  if (!changed) return [];
  const before = dependencies(show(parent, "package.json"));
  const problems = [];
  for (const [name, { version, field }] of dependencies(show(sha, "package.json"))) {
    if (before.get(name)?.version === version) continue;
    if (isLoose(version) && !(before.has(name) && isLoose(before.get(name).version))) problems.push(say(`${name}@${version} s'installe en version exacte`, `${name}@${version} must be an exact version`));
    if (!before.has(name) && !names(message, name)) problems.push(say(`nouvelle dépendance ${name} : nommez-la dans le message, et dites pourquoi`, `new dependency ${name}: name it in the message, and say why`));
    const was = before.get(name)?.version ?? say("nouvelle", "new");
    notices.push(say(`dépendance ${name} : ${was} → ${version} (${field})`, `dependency ${name}: ${was} → ${version} (${field})`));
  }
  return problems;
}

const EXAMPLES = "docs/format/vectors.json";

/** Chaque exemple d'un fichier d'exemples, à plat : « texts : {…} ». */
function examples(text) {
  return text === null ? [] : Object.entries(JSON.parse(text)).flatMap(([kind, list]) => (Array.isArray(list) ? list : [list]).map((example) => `${kind} : ${JSON.stringify(example)}`));
}

/** Un lien déjà envoyé ressemble à ces exemples : on en ajoute, on n'en change aucun, sinon il ne s'ouvrirait plus. */
function examplesRule({ sha, parent, paths }) {
  const kept = new Set(paths.includes(EXAMPLES) ? examples(show(sha, EXAMPLES)) : examples(show(parent, EXAMPLES)));
  const lost = examples(show(parent, EXAMPLES)).filter((example) => !kept.has(example));
  const files = paths.filter((path) => /^docs\/format\/.+\.bin$/.test(path) && show(parent, path) !== null);
  if (lost.length + files.length === 0) return [];
  const what = [...lost.map((example) => `${example.slice(0, 60)}…`), ...files].join(", ");
  return [say(`exemples publiés changés ou retirés : ${what}. Un format qui change devient v2, à côté de v1`, `published examples changed or removed: ${what}. A format that changes becomes v2, next to v1`)];
}

/** Une fusion n'est relue que pour ce que quelqu'un y a écrit à la main : ses commits le sont un par un. */
function reviewMerge(sha, notices, words) {
  const byHand = git("show", "--remerge-diff", "--format=", "-U0", "--no-color", sha) ?? "";
  if (byHand.trim() === "") return [];
  notices.push(say("fusion retouchée à la main : git show --remerge-diff", "merge edited by hand: git show --remerge-diff"));
  return leaks(byHand, words);
}

/** Ce qui ne va pas dans un commit, et ce qu'il faut y relire. */
function reviewCommit(sha, words) {
  const [parent, ...others] = lines(git("rev-list", "--parents", "-n", "1", sha)).join("").split(" ").slice(1);
  const message = git("log", "-1", "--format=%B", sha) ?? "";
  const identity = git("log", "-1", "--format=%an <%ae> %cn <%ce>", sha) ?? "";
  const notices = [];
  const problems = [...messageProblems(message, words), ...hidden(identity, words)];
  if (others.length > 0) return { problems: [...problems, ...reviewMerge(sha, notices, words)], notices };
  const from = parent ?? (git("hash-object", "-t", "tree", "/dev/null") ?? "").trim();
  problems.push(...leaks(diffOf(from, sha), words));
  if (parent !== undefined) {
    const commit = { sha, parent, message, notices, paths: lines(git("diff", "--name-only", "--no-renames", parent, sha)) };
    for (const rule of [sensitiveRule, testsRule, dependencyRule, examplesRule]) problems.push(...rule(commit));
  }
  return { problems, notices };
}

/**
 * Relit des commits (arguments de `git rev-list`). `base` : d'où part ce travail. Tant qu'elle n'a pas
 * encore ces règles, un commit fait avant elles n'est pas relu ; ensuite, ils le sont tous, même partis
 * d'un vieux commit.
 */
function reviewRange(args, base) {
  const shas = git("rev-list", "--reverse", ...args);
  if (shas === null) return { problems: [say(`git ne connaît pas ces commits : ${args.join(" ")}`, `git does not know these commits: ${args.join(" ")}`)], notices: [], read: 0 };
  const strict = show(base, SELF) !== null;
  const words = privateWords();
  const reviewed = lines(shas)
    .filter((sha) => strict || show(`${sha}^`, SELF) !== null)
    .map((sha) => {
      const label = `${sha.slice(0, 7)} « ${(git("log", "-1", "--format=%s", sha) ?? "").trim()} »`;
      const { problems, notices } = reviewCommit(sha, words);
      const named = (texts) => texts.map((text) => `${label} : ${text}`);
      return { problems: named(problems), notices: named(notices) };
    });
  return { problems: reviewed.flatMap(({ problems }) => problems), notices: reviewed.flatMap(({ notices }) => notices), read: reviewed.length };
}

/** L'étiquette est-elle signée par la clé de déploiement que main épingle ? */
function isSigned(sha) {
  const pinned = /signingKeyFingerprint:\s*"([0-9A-F]{40})"/.exec(show("origin/main", "src/project/config/index.ts") ?? "")?.[1];
  const { status, stderr } = spawnSync("git", ["verify-tag", "--raw", sha], { encoding: "utf8" });
  const signature = stderr.split("\n").find((line) => line.startsWith("[GNUPG:] VALIDSIG "));
  return status === 0 && pinned !== undefined && signature?.trim().split(" ").at(-1) === pinned;
}

const NOBODY = /^0+$/;

/** Ce que seul le propriétaire décide, pour une référence qui part. */
function ownerProblem({ localSha, remoteRef }) {
  if (remoteRef.startsWith("refs/tags/deploy-")) {
    return NOBODY.test(localSha) || !isSigned(localSha) ? say(`${remoteRef} : une étiquette deploy-… se pose avec pnpm deploy:prod, par le propriétaire`, `${remoteRef}: a deploy-… tag is created by pnpm deploy:prod, by the owner`) : null;
  }
  if (approval !== "" || (remoteRef !== PROTECTED && !NOBODY.test(localSha))) return null;
  // Le message ne donne pas la façon de passer outre : elle est dans AGENTS.md, après ce qu'elle engage.
  const doing = NOBODY.test(localSha) ? say("effacer", "deleting") : say("avancer", "moving");
  return say(
    `${doing} ${remoteRef} sur GitHub attend le « oui » du propriétaire, pour ce changement-ci : demandez-le (AGENTS.md)`,
    `${doing} ${remoteRef} on GitHub waits for the owner's "yes", for this very change: ask for it (AGENTS.md)`,
  );
}

/** `pnpm check` lit l'arbre du dossier : il ne dit rien d'un autre commit, ni d'un changement oublié. */
function treeProblem(localSha) {
  const same = (git("rev-parse", "HEAD") ?? "").trim() === localSha && (git("status", "--porcelain") ?? "").trim() === "";
  return same
    ? null
    : say("ce qui part n'est pas ce qui sera contrôlé : poussez depuis le dossier qui a ce commit, sans rien d'autre dedans (git status)", "what is pushed is not what will be checked: push from the folder that has this commit, with nothing else in it (git status)");
}

/** Relit ce qui part. `branches` : il y a des commits à contrôler, et pas seulement une étiquette ou un effacement. */
function reviewPush(input) {
  const result = { problems: [], notices: [], read: 0, branches: false };
  for (const line of lines(input)) {
    const [, localSha = "", remoteRef = "", remoteSha = ""] = line.split(" ");
    const branch = !NOBODY.test(localSha) && remoteRef.startsWith("refs/heads/");
    const refused = [ownerProblem({ localSha, remoteRef }), branch ? treeProblem(localSha) : null];
    result.problems.push(...refused.filter((problem) => problem !== null));
    if (!branch) continue;
    result.branches = true;
    const known = !NOBODY.test(remoteSha) && git("cat-file", "-e", remoteSha) !== null;
    const found = reviewRange(known ? [`${remoteSha}..${localSha}`] : [localSha, "--not", "--remotes"], "origin/main");
    result.problems.push(...found.problems);
    result.notices.push(...found.notices);
    result.read += found.read;
  }
  return result;
}

function reviewStaged() {
  const problems = leaks(git("diff", "--cached", "-U0", "--no-color", "--no-ext-diff") ?? "", privateWords());
  if ((git("symbolic-ref", "--quiet", "HEAD") ?? "").trim() === PROTECTED && approval === "") {
    problems.push(say("on ne commite pas sur main : travaillez sur une branche", "do not commit on main: work on a branch"));
  }
  return { problems, notices: [], read: 0 };
}

/** En CI, le verdict et la liste à relire vont aussi dans le résumé du job. */
function writeJobSummary({ problems, notices }) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const section = (title, items) => (items.length === 0 ? [] : [`#### ${title}`, "", ...items.map((item) => `- ${item}`), ""]);
  const found = [...section(say("À reprendre", "To fix"), problems), ...section(say("À relire avant la fusion", "To review before merging"), notices)];
  const text = found.length === 0 ? [say("Rien à signaler.", "Nothing to report."), ""] : found;
  appendFileSync(file, [`### ${say("Relecture des commits", "Commit review")}`, "", ...text, ""].join("\n"));
}

function run([mode, value, ...others]) {
  if (mode === "--message") return { problems: messageProblems(readFileSync(value, "utf8"), privateWords()), notices: [], read: 0 };
  if (mode === "--staged") return reviewStaged();
  if (mode === "--push") return reviewPush(readFileSync(0, "utf8"));
  const range = mode ?? "origin/main..HEAD";
  return reviewRange([range, ...(value === undefined ? [] : [value, ...others])], range.includes("..") ? (range.split("..")[0] ?? "") : "origin/main");
}

const listed = (title, items) => [`${title} :`, ...items].join("\n  - ");

if (import.meta.main) {
  const result = run(process.argv.slice(2));
  writeJobSummary(result);
  if (result.notices.length > 0) console.log(listed(say("À relire avant la fusion", "To review before merging"), result.notices));
  if (result.problems.length > 0) {
    console.error(listed(say("Refusé (AGENTS.md dit pourquoi)", "Refused (AGENTS.md says why)"), result.problems));
    process.exit(1);
  }
  if (result.read > 0) console.log(say(`${result.read} commit(s) relu(s), rien à reprendre.`, `${result.read} commit(s) reviewed, nothing to fix.`));
  // Le hook de push lance ensuite `pnpm check`, sauf s'il ne part qu'une étiquette ou un effacement.
  if (result.branches === false) process.exit(3);
}
