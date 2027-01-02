// Relit des commits avant qu'ils ne partent, comme le ferait une première relecture.
//
// Trois hooks git l'appellent (`pnpm hooks` les installe), et la CI le relance sur chaque pull
// request avec la version de la base : « --no-verify » n'y échappe pas, et une branche ne peut pas
// changer une règle et l'enfreindre du même geste. Il refuse :
//   - un message qui ne dit pas ce que fait le commit, ni pourquoi, ou qui porte une autre signature ;
//   - un secret, un fichier de secrets, un rapport d'audit, ou un mot de la liste privée de ce poste ;
//   - un commit qui retire des tests ou ajoute une dépendance sans le dire, ou un paquet du verrou
//     qui change d'empreinte sans changer de version ;
//   - un exemple publié du format (docs/format/) changé ou retiré ;
//   - ce que seul le propriétaire décide : pousser sur main, effacer une branche sur GitHub ;
//   - une étiquette deploy-… : GitHub les pose, après une mise en ligne approuvée.
// Ce qu'il accepte parce que c'est expliqué, il le liste : « À relire avant la fusion ». Cette liste
// est pour une personne : aucun contrôle ne remplace ses yeux sur ces fichiers-là. Rien de ce qu'il
// affiche ne vient tel quel d'un commit, qui pourrait sinon effacer des lignes à l'écran.
//
// Il n'emprunte que language.mjs, copié avec lui : rien de l'arbre en cours ne tourne à sa place.
//
// Usage : node scripts/review-commits.mjs [origin/main..HEAD]   des commits (pnpm review)
//         node scripts/review-commits.mjs --message <fichier>   un message (hook commit-msg)
//         node scripts/review-commits.mjs --staged              l'index (hook pre-commit)
//         node scripts/review-commits.mjs --push                ce qui part (hook pre-push, sur l'entrée standard)
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { printable, say } from "./language.mjs";

const SELF = "scripts/review-commits.mjs";
const PROTECTED = "refs/heads/main";
/** En entier : une étiquette nommée « origin/main » passerait sinon devant la branche. */
const MAIN = "refs/remotes/origin/main";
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
  /^[\w.]+\.config\.ts$/,
  /(?:^|\/)tsconfig[\w.]*\.json$/,
  /^(?:pnpm-workspace\.yaml|\.(?:npmrc|nvmrc|gitignore|gitattributes))$/,
  /^scripts\/(?:e2e[\w-]*|hooks|language|review-commits|sabotage|sonarjs-for-oxlint|traces)\.mjs$/,
  /^test\/(?:sabotages\/|node\/(?:architecture|config|deploy-run|format|guards|image|image-run|review-commits|threat-model|workflows)\.test\.ts$)/,
];
/**
 * Le cœur : ce qui chiffre, garde, efface, protège, construit et met en ligne. Des dossiers entiers, et non
 * des noms : tout ce que lance scripts/ peut tourner à côté du jeton Cloudflare, un fichier neuf compris.
 */
const CORE = [
  /^src\/(?:cli|crypto|dashboard|project|server|shared|worker)\//,
  /^(?:docs\/format|public|scripts)\//,
  /^(?:wrangler[\w.]*\.jsonc|r2-lifecycle\.json|Dockerfile|\.dockerignore|compose\.yaml)$/,
];
/** La page du visiteur, qui voit chaque secret en clair. */
const PAGE = /^src\/client\//;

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
  /\.(?:pem|key|p12|pfx|p8|jks|keystore|har|sarif)$/i,
  /(?:^|\/)(?:final|report|findings|baseline)[\w-]*\.(?:md|json)$/i,
];
const isSecretFile = (path) => matches(SECRET_FILES, path) && !path.endsWith(".example");

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies", "resolutions", "overrides"];
const LOCK = "pnpm-lock.yaml";
const TESTS = /^test\/.*\.test\.ts$/;
/** Le titre d'un test : après `it(`, `it.each(…)(`, ou `])(` quand la liste des cas tient sur plusieurs lignes. */
const TEST_TITLE = /^ *(?:(?:it|test)\b.*?|\]\))\((["'`])(.+?)\1/gm;
/** Un commentaire en bloc, qui commence sa ligne : les tests qu'il contient ne tournent pas. */
const BLOCK_COMMENT = /^ *\/\*[\s\S]*?\*\//gm;
/** Un commentaire qui fait taire un contrôle. */
const SILENCED = /(?:\/\/|\/\*)\s*(?:(?:oxlint|eslint)-disable|@ts-(?:ignore|expect-error|nocheck)|NOSONAR)/;
const TITLE_MAX = 100;

/** Lance git et rend sa sortie ; `null` s'il refuse, ce qui est la réponse attendue pour un fichier absent. */
function git(...args) {
  const { status, stdout } = spawnSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return status === 0 ? stdout : null;
}

const lines = (text) => (text ?? "").split("\n").filter(Boolean);
/** Une liste rendue avec -z : sans elle, git met entre guillemets un nom qui porte un accent. */
const entries = (text) => (text ?? "").split("\0").filter(Boolean);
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
  const problems = [];
  if (matches(SIGNATURES, text)) problems.push(say("un commit est signé par son auteur seul : ni co-auteur, ni mention d'un outil", "a commit is signed by its author alone: no co-author, no mention of a tool"));
  // Git écrit lui-même le titre d'une fusion ou d'un retour en arrière, et ce titre dit assez pourquoi.
  if (/^(?:Merge|Revert) /.test(title)) return [...problems, ...hidden(text, words)];
  if (title.split(/\s+/).length < 3 || /^(?:wip|tmp|fixup!|squash!)/i.test(title)) {
    problems.push(say(`le titre dit en une phrase ce que fait le commit (« Refuse un lien abîmé ») ; reçu : « ${title} »`, `the title says in one sentence what the commit does ("Refuse a damaged link"); got "${title}"`));
  }
  if (title.length > TITLE_MAX) problems.push(say(`titre trop long : ${title.length} caractères, ${TITLE_MAX} au plus`, `title too long: ${title.length} characters, ${TITLE_MAX} at most`));
  if (body === "") problems.push(say("le corps du message dit pourquoi, en une phrase au moins", "the message body says why, in at least one sentence"));
  return [...problems, ...hidden(text, words)];
}

const secretFiles = (paths) => paths.filter(isSecretFile).map((path) => say(`${path} : fichier de secrets ou rapport d'audit`, `${path}: secrets file or audit report`));

/** Ce qu'un texte contient et qui n'a rien à faire dans un dépôt public ; jamais la valeur. */
const leakedIn = (text, words) => [...(matches(SECRETS, text) ? [say("jeton ou clé", "token or key")] : []), ...hidden(text, words)];

/**
 * Ce qu'un diff ajoute de tel : « fichier:ligne : genre ». Chaque bloc annonce son nombre de lignes : une ligne
 * ajoutée qui commence par « ++ » ne passe donc pas pour l'en-tête du fichier suivant.
 */
export function leaks(diff, words = []) {
  const found = [];
  let file = "";
  let line = 0;
  let left = 0;
  for (const text of diff.split("\n")) {
    if (left > 0) {
      if (text.startsWith("+")) {
        found.push(...leakedIn(text, words).map((kind) => `${file}:${line} : ${kind}`));
        line += 1;
      }
      if (/^[+-]/.test(text)) left -= 1;
      continue;
    }
    const block = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text);
    if (block) {
      left = Number(block[1] ?? 1) + Number(block[3] ?? 1);
      line = Number(block[2]);
    } else if (text.startsWith("+++ ")) {
      file = text.slice(4).replace(/^b\//, "").trimEnd();
    }
  }
  return found;
}

/** Le contenu entier de ce qui change, fichiers binaires compris, sans rien lancer que la copie aurait réglé. */
const DIFF = ["-c", "core.quotePath=false", "diff", "-U0", "--text", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/"];
const diffOf = (from, to) => git(...DIFF, from, to) ?? "";

/** Les noms des fichiers qui changent ; `present` : seulement ceux qui existent encore après. */
function changedPaths(args, { present = false } = {}) {
  return entries(git("diff", "--name-only", "--no-renames", "-z", ...(present ? ["--diff-filter=d"] : []), ...args));
}

const scriptsOf = (text) => new Map(Object.entries(parsed(text).scripts ?? {}));

/** Parmi ces fichiers, ceux qui demandent les yeux d'une personne, par genre. */
export function sensitive(paths) {
  const guards = paths.filter((path) => matches(GUARDS, path));
  const kinds = [
    [say("garde-fous", "safeguards"), guards],
    [say("cœur sensible", "sensitive core"), paths.filter((path) => matches(CORE, path) && !guards.includes(path))],
    [say("page, qui voit les secrets", "page, which sees the secrets"), paths.filter((path) => PAGE.test(path))],
  ];
  return kinds.filter(([, files]) => files.length > 0);
}

/** Garde-fous, cœur et page touchés, contrôles qu'on fait taire : permis si le message l'explique, ce que `messageProblems` exige déjà de tous. */
function sensitiveRule({ sha, base, paths, notices }) {
  notices.push(...sensitive(paths).map(([kind, files]) => `${kind} : ${files.join(", ")}`));
  if (paths.includes("package.json")) {
    const [before, after] = [base, sha].map((revision) => scriptsOf(show(revision, "package.json")));
    const changed = [...new Set([...before.keys(), ...after.keys()])].filter((name) => before.get(name) !== after.get(name));
    if (changed.length > 0) notices.push(say(`commandes de package.json : ${changed.join(", ")}`, `package.json commands: ${changed.join(", ")}`));
  }
  const exceptions = lines(diffOf(base, sha)).filter((line) => line.startsWith("+") && SILENCED.test(line));
  notices.push(...exceptions.map((line) => say(`contrôle éteint : ${line.slice(1).trim()}`, `check silenced: ${line.slice(1).trim()}`)));
  // Ce que personne ne lit dans un diff : un contenu binaire, un lien vers ailleurs, un autre dépôt.
  const binary = entries(git("diff", "--numstat", "--no-renames", "-z", "--diff-filter=d", base, sha)).flatMap((entry) => (entry.startsWith("-\t-\t") ? [entry.slice(4)] : []));
  if (binary.length > 0) notices.push(say(`contenu binaire, à ouvrir pour le relire : ${binary.join(", ")}`, `binary content, open it to review it: ${binary.join(", ")}`));
  return lines((git("diff", "--raw", "--no-renames", "--diff-filter=d", base, sha) ?? "").replaceAll("\t", " "))
    .filter((entry) => /^:\d+ 1[26]0000 /.test(entry))
    .map((entry) => say(`lien symbolique ou sous-module : ${entry.split(" ").slice(5).join(" ")}`, `symbolic link or submodule: ${entry.split(" ").slice(5).join(" ")}`));
}

const titlesOf = (text) => [...(text ?? "").replace(BLOCK_COMMENT, "").matchAll(TEST_TITLE)].map(([, , title]) => title);
const countChecks = (text) => (text ?? "").match(/\bexpect(?:\.\w+)?\(/g)?.length ?? 0;

/** Un test disparu, même remplacé par un autre : le message doit parler de tests, et la relecture le voir. */
function testsRule({ sha, base, message, paths, notices }) {
  const files = paths.filter((path) => TESTS.test(path)).map((path) => ({ path, before: show(base, path), after: show(sha, path) }));
  const kept = new Set(files.flatMap(({ after }) => titlesOf(after)));
  const lost = [...new Set(files.flatMap(({ before }) => titlesOf(before)))].filter((title) => !kept.has(title));
  // Une vérification retirée d'un test gardé ne change aucun titre. Un fichier déplacé, lui, n'en perd aucune.
  const checks = files.map(({ path, before, after }) => ({ path, count: countChecks(before) - countChecks(after) }));
  if (checks.reduce((sum, { count }) => sum + count, 0) > 0) {
    const where = checks.filter(({ count }) => count > 0).map(({ path, count }) => `${path} (−${count})`).join(", ");
    notices.push(say(`vérifications en moins : ${where}`, `fewer checks: ${where}`));
  }
  if (lost.length === 0) return [];
  const which = lost.map((title) => `« ${title} »`).join(", ");
  const gone = say(`test(s) disparu(s) : ${which}`, `test(s) gone: ${which}`);
  if (!/\btests?\b/i.test(message)) return [say(`${gone}. Dites-le dans le message, et pourquoi`, `${gone}. Say so in the message, and why`)];
  notices.push(gone);
  return [];
}

/** Un package.json ; vide s'il manque, ou s'il porte les marques d'un conflit qu'une fusion a réglé. */
function parsed(text) {
  try {
    return JSON.parse(text ?? "{}");
  } catch {
    return {};
  }
}

/** Les dépendances d'un package.json, tous champs confondus : ce que dit pnpm des versions à forcer en est un. */
function dependencies(text) {
  const { pnpm = {}, ...manifest } = parsed(text);
  const fields = [...DEPENDENCY_FIELDS.map((field) => [field, manifest[field]]), ["pnpm.overrides", pnpm.overrides]];
  return new Map(fields.flatMap(([field, list]) => Object.entries(list ?? {}).map(([name, version]) => [name, { version, field }])));
}

const isLoose = (version) => !/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version);

/** Une version est exacte, sauf celle qui ne l'a jamais été (les types de Node) ; une dépendance de plus se nomme. */
function dependencyRule({ sha, parents, message, paths, notices }) {
  if (!paths.includes("package.json")) return [];
  // Après une fusion, une dépendance venue de l'un ou l'autre côté a déjà été relue avec son commit.
  const known = parents.map((parent) => dependencies(show(parent, "package.json")));
  const problems = [];
  for (const [name, { version, field }] of dependencies(show(sha, "package.json"))) {
    const before = known.flatMap((list) => (list.has(name) ? [list.get(name).version] : []));
    if (before.includes(version)) continue;
    if (isLoose(version) && !before.some(isLoose)) problems.push(say(`${name}@${version} s'installe en version exacte`, `${name}@${version} must be an exact version`));
    if (before.length === 0 && !names(message, name)) problems.push(say(`nouvelle dépendance ${name} : nommez-la dans le message, et dites pourquoi`, `new dependency ${name}: name it in the message, and say why`));
    const was = before[0] ?? say("nouvelle", "new");
    notices.push(say(`dépendance ${name} : ${was} → ${version} (${field})`, `dependency ${name}: ${was} → ${version} (${field})`));
  }
  return problems;
}

/** Les paquets du verrou : « nom@version », et l'empreinte que pnpm vérifiera. */
function lockedPackages(text) {
  const [, section = ""] = (text ?? "").split(/^packages:$/m);
  const [packages = ""] = section.split(/^\S/m);
  return new Map([...packages.matchAll(/^ {2}'?([^\s'][^']*?)'?:\n {4}resolution: (.+)$/gm)].map(([, name, source]) => [name, source]));
}

/** Chaque paquet que le verrou ajoute ou retire se voit, quoi que change d'autre le commit : c'est lui que la CI installe. */
function lockRule({ sha, parents, paths, notices }) {
  if (!paths.includes(LOCK)) return [];
  const known = parents.map((parent) => lockedPackages(show(parent, LOCK)));
  const after = lockedPackages(show(sha, LOCK));
  const added = [...after.keys()].filter((name) => !known.some((list) => list.has(name)));
  const removed = known.length === 0 ? [] : [...known[0].keys()].filter((name) => !after.has(name) && known.every((list) => list.has(name)));
  const moves = [...added.map((name) => `+ ${name}`), ...removed.map((name) => `− ${name}`)];
  if (moves.length > 0) notices.push(`${LOCK} : ${moves.join(", ")}`);
  // Une version publiée ne change jamais : une autre empreinte sous le même numéro est un autre paquet.
  const swapped = [...after].filter(([name, source]) => known.some((list) => list.has(name)) && !known.some((list) => list.get(name) === source));
  return swapped.map(([name]) => say(`${LOCK}, ${name} : même version, autre empreinte`, `${LOCK}, ${name}: same version, another fingerprint`));
}

const EXAMPLES = "docs/format/vectors.json";

/** Chaque exemple d'un fichier d'exemples, à plat : « texts : {…} ». */
function examples(text) {
  return text === null ? [] : Object.entries(JSON.parse(text)).flatMap(([kind, list]) => (Array.isArray(list) ? list : [list]).map((example) => `${kind} : ${JSON.stringify(example)}`));
}

/** Un lien déjà envoyé ressemble à ces exemples : on en ajoute, on n'en change aucun, sinon il ne s'ouvrirait plus. */
function examplesRule({ sha, parents, paths }) {
  const kept = new Set(examples(show(sha, EXAMPLES)));
  const lost = paths.includes(EXAMPLES) ? parents.flatMap((parent) => examples(show(parent, EXAMPLES))).filter((example) => !kept.has(example)) : [];
  const files = paths.filter((path) => /^docs\/format\/.+\.bin$/.test(path) && parents.some((parent) => show(parent, path) !== null));
  if (lost.length + files.length === 0) return [];
  const what = [...lost.map((example) => `${example.slice(0, 60)}…`), ...files].join(", ");
  return [say(`exemples publiés changés ou retirés : ${what}. Un format qui change devient v2, à côté de v1`, `published examples changed or removed: ${what}. A format that changes becomes v2, next to v1`)];
}

/**
 * À quoi un commit se compare : à son parent ; s'il n'en a pas, à un dossier vide ; et une fusion, à ce que git
 * aurait écrit seul, pour ne relire que ce qu'une personne y a mis. Ses commits, eux, le sont un par un.
 */
function comparedTo(parents) {
  if (parents.length === 0) return (git("hash-object", "-t", "tree", "/dev/null") ?? "").trim();
  if (parents.length === 1) return parents[0];
  // git rend l'arbre même quand il reste des conflits, qu'il laisse marqués ; son code de sortie le dit seulement.
  const { stdout } = spawnSync("git", ["merge-tree", "--write-tree", "--allow-unrelated-histories", ...parents], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return /^[0-9a-f]{40,64}$/m.exec(stdout ?? "")?.[0] ?? null;
}

/** Ce qui ne va pas dans un commit, et ce qu'il faut y relire. */
function reviewCommit(sha, words) {
  const parents = (git("rev-list", "--parents", "-n", "1", sha) ?? "").trim().split(" ").slice(1);
  const message = git("log", "-1", "--format=%B", sha) ?? "";
  const identity = git("log", "-1", "--format=%an <%ae> %cn <%ce>", sha) ?? "";
  const notices = [];
  const problems = [...messageProblems(message, words), ...leakedIn(message, []), ...hidden(identity, words)];
  const base = comparedTo(parents);
  if (base === null) return { problems: [...problems, say("fusion que git ne sait pas refaire : elle réunit deux branches, pas plus", "a merge that git cannot redo: it joins two branches, no more")], notices };
  const paths = changedPaths([base, sha]);
  if (parents.length > 1 && paths.length > 0) notices.push(say("fusion retouchée à la main : git show --remerge-diff", "merge edited by hand: git show --remerge-diff"));
  problems.push(...secretFiles(changedPaths([base, sha], { present: true })), ...leaks(diffOf(base, sha), words));
  for (const rule of [sensitiveRule, testsRule, dependencyRule, lockRule, examplesRule]) problems.push(...rule({ sha, base, parents, message, notices, paths }));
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

const NOBODY = /^0+$/;

/** Ce que seul le propriétaire décide, pour une référence qui part. */
function ownerProblem({ localSha, remoteRef }) {
  if (remoteRef.startsWith("refs/tags/deploy-") && !NOBODY.test(localSha)) {
    return say(`${remoteRef} : GitHub la pose lui-même, après une mise en ligne approuvée (pnpm deploy:prod)`, `${remoteRef}: GitHub creates it by itself, after an approved deployment (pnpm deploy:prod)`);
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
  const pushed = (git("rev-parse", `${localSha}^{commit}`) ?? "").trim();
  const same = (git("rev-parse", "HEAD") ?? "").trim() === pushed && (git("status", "--porcelain") ?? "").trim() === "";
  return same
    ? null
    : say("ce qui part n'est pas ce qui sera contrôlé : poussez depuis le dossier qui a ce commit, sans rien d'autre dedans (git status)", "what is pushed is not what will be checked: push from the folder that has this commit, with nothing else in it (git status)");
}

/** Le message d'une étiquette part avec elle, sans passer par un commit. */
function tagProblems(localSha, remoteRef, words) {
  const text = (git("cat-file", "-t", localSha) ?? "").trim() === "tag" ? (git("cat-file", "tag", localSha) ?? "") : "";
  return leakedIn(text, words).map((kind) => `${remoteRef} : ${kind}`);
}

/** Les commits que cette référence publierait, branche ou étiquette. */
function publishedBy(localSha, remoteSha) {
  const known = !NOBODY.test(remoteSha) && git("cat-file", "-e", remoteSha) !== null;
  return known ? [`${remoteSha}..${localSha}`] : [localSha, "--not", "--remotes"];
}

/** Ce qui ferait sortir de main des commits déjà publiés, même avec l'accord du propriétaire ; null si rien. */
function backwards(localSha, remoteSha) {
  if (NOBODY.test(remoteSha)) return null;
  if (git("cat-file", "-e", remoteSha) === null) {
    return say(
      "main a sur GitHub un commit que ce poste n'a pas : récupérez-le d'abord (git fetch), et relisez-le avant de pousser",
      "main has a commit on GitHub that this computer does not have: fetch it first (git fetch), and review it before pushing",
    );
  }
  if (git("merge-base", "--is-ancestor", remoteSha, localSha) !== null) return null;
  return say(
    "main reculerait : des commits déjà publiés en sortiraient, et une vieille version repasserait pour la dernière. Défaites plutôt un commit avec « git revert »",
    "main would go backwards: commits already published would leave it, and an old version would pass for the latest. Undo a commit with `git revert` instead",
  );
}

/** Relit ce qui part. `commits` : il y en a de nouveaux, à contrôler, et pas seulement un nom ou un effacement. */
function reviewPush(input) {
  const result = { problems: [], notices: [], read: 0, commits: false };
  for (const line of lines(input)) {
    const [, localSha = "", remoteRef = "", remoteSha = ""] = line.split(" ");
    const refused = ownerProblem({ localSha, remoteRef });
    if (refused !== null) result.problems.push(refused);
    if (NOBODY.test(localSha)) continue;
    const lost = remoteRef === PROTECTED ? backwards(localSha, remoteSha) : null;
    if (lost !== null) result.problems.push(lost);
    result.problems.push(...tagProblems(localSha, remoteRef, privateWords()));
    const range = publishedBy(localSha, remoteSha);
    if (lines(git("rev-list", "--max-count=1", ...range)).length === 0) continue;
    result.commits = true;
    const elsewhere = treeProblem(localSha);
    if (elsewhere !== null) result.problems.push(elsewhere);
    const found = reviewRange(range, MAIN);
    result.problems.push(...found.problems);
    result.notices.push(...found.notices);
    result.read += found.read;
  }
  return result;
}

function reviewStaged() {
  const problems = [...secretFiles(changedPaths(["--cached"], { present: true })), ...leaks(git(...DIFF, "--cached") ?? "", privateWords())];
  if ((git("symbolic-ref", "--quiet", "HEAD") ?? "").trim() === PROTECTED && approval === "") {
    problems.push(say("on ne commite pas sur main : travaillez sur une branche", "do not commit on main: work on a branch"));
  }
  return { problems, notices: [], read: 0 };
}

/** Une ligne pour chacun, sans caractère qui en efface une autre. */
const onOneLine = (item) => printable(item).replaceAll("\n", " ");

/** En CI, le verdict et la liste à relire vont aussi dans le résumé du job. */
function writeJobSummary({ problems, notices }) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  // Quatre espaces devant : du texte brut, où un titre de commit ne peut ni fermer un bloc, ni en cacher un autre.
  const section = (title, items) => (items.length === 0 ? [] : [`#### ${title}`, "", ...items.map((item) => `    ${onOneLine(item)}`), ""]);
  const found = [...section(say("À reprendre", "To fix"), problems), ...section(say("À relire avant la fusion", "To review before merging"), notices)];
  const text = found.length === 0 ? [say("Rien à signaler.", "Nothing to report."), ""] : found;
  appendFileSync(file, [`### ${say("Relecture des commits", "Commit review")}`, "", ...text, ""].join("\n"));
}

function run([mode, value, ...others]) {
  if (mode === "--message") return { problems: messageProblems(readFileSync(value, "utf8"), privateWords()), notices: [], read: 0 };
  if (mode === "--staged") return reviewStaged();
  if (mode === "--push") return reviewPush(readFileSync(0, "utf8"));
  const range = mode ?? `${MAIN}..HEAD`;
  return reviewRange([range, ...(value === undefined ? [] : [value, ...others])], range.includes("..") ? (range.split("..")[0] ?? "") : MAIN);
}

const listed = (title, items) => [`${title} :`, ...items.map(onOneLine)].join("\n  - ");

if (import.meta.main) {
  const result = run(process.argv.slice(2));
  writeJobSummary(result);
  if (result.notices.length > 0) console.log(listed(say("À relire avant la fusion", "To review before merging"), result.notices));
  if (result.problems.length > 0) {
    console.error(listed(say("Refusé (AGENTS.md dit pourquoi)", "Refused (AGENTS.md says why)"), result.problems));
    process.exit(1);
  }
  if (result.read > 0) console.log(say(`${result.read} commit(s) relu(s), rien à reprendre.`, `${result.read} commit(s) reviewed, nothing to fix.`));
  // Le hook de push lance ensuite `pnpm check`, sauf si aucun commit nouveau ne part.
  if (result.commits === false) process.exit(3);
}
