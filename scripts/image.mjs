// L'image Docker du service sans Cloudflare : la construit pour les deux sortes de processeurs, compare chacun de
// ses fichiers à ceux qu'elle doit contenir, puis démarre celle de cette machine, comme le fait compose.yaml.
//
// Avec --publish, dans .github/workflows/image.yml, que lance la mise en ligne, elle part ensuite chez GitHub, d'où
// chacun peut l'installer sans rien construire. Elle ne contient alors que les fichiers de la CI, et seulement ceux
// de la version en ligne : elle a son étiquette deploy-…, quelqu'un l'a approuvée, et aucune autre ne l'a suivie.
// Rejoué plus tard, un vieux lancement remettrait sinon une ancienne version, et ses défauts, sous le nom « latest ».
// Un autre job la signe.
//
// Usage : pnpm image   construit le service, puis l'image, et l'essaie ; rien ne part
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { deployConfig, projectConfig } from "../src/project/config/index.ts";
import { capture, Refusal, root, run, takeSecret } from "./cloudflare.mjs";
import { commitOf } from "./commit.mjs";
import { ciLists, greenCi, isApproved, publishedTags } from "./evidence.mjs";
import { differences, fingerprints, sha256 } from "./fingerprints.mjs";
import { printable, say } from "./language.mjs";

const publish = process.argv.includes("--publish");
const onGithub = process.env.GITHUB_ACTIONS === "true";
// Pris avant toute autre chose : seuls le reçoivent gh, et « docker login » par son entrée.
const token = takeSecret("GH_TOKEN");
const gh = (args) => run("gh", args, { ...process.env, GH_TOKEN: token });
const address = deployConfig.image;

const ARCHITECTURES = ["amd64", "arm64"];
/** Le processeur de cette machine, comme Docker le nomme : seule l'image faite pour lui peut y démarrer. */
const OWN = process.arch === "x64" ? "amd64" : process.arch;
/** Le nom d'une image le temps de l'essayer. */
const trial = (architecture) => `${projectConfig.id}-trial:${architecture}`;
/** Des réglages d'exemple : sans eux, le service refuse de démarrer. */
const SETTINGS = ["SITE_NAME=Essai", "SITE_DOMAIN=localhost", "SITE_OPERATOR=Essai", "SITE_CONTACT=essai@coffre.example"];

/** Lance docker et rend sa réponse, telle quelle ; `shown` : elle s'affiche à mesure, à la place. Un échec arrête tout. */
function docker(args, { env, input, shown = false } = {}) {
  const { error, status, stdout, stderr } = spawnSync("docker", args, { cwd: root, encoding: "utf8", env, input, stdio: ["pipe", shown ? "inherit" : "pipe", shown ? "inherit" : "pipe"] });
  if (error) throw new Refusal(say(`docker ne se lance pas (${error.message})`, `docker does not start (${error.message})`));
  if (status !== 0) throw new Refusal(say(`docker ${args[0]} a échoué\n${stderr ?? ""}`, `docker ${args[0]} failed\n${stderr ?? ""}`));
  return stdout ?? "";
}

/** L'histoire de `later` contient-elle `commit` ? Un commit que cette machine n'a pas arrête tout. */
function follows(later, commit) {
  const { status, stderr } = capture("git", ["merge-base", "--is-ancestor", commit, later]);
  if (status === 0 || status === 1) return status === 0;
  throw new Refusal(
    say(
      `il manque à cette machine l'histoire d'une mise en ligne, qui a peut-être suivi cette version\n${stderr}`,
      `this machine lacks the history of a deployment, which may have come after this version\n${stderr}`,
    ),
  );
}

/**
 * L'étiquette de cette version, si c'est bien celle qui est en ligne : quelqu'un l'a approuvée, et aucune autre mise en
 * ligne ne vient après elle dans l'histoire. Les dates ne suffisent pas : qui peut écrire dans le dépôt peut reposer une
 * étiquette sur une ancienne version, approuvée en son temps, puis rejouer le lancement de son image.
 */
function deployedTag(commit) {
  const published = publishedTags(run("git", ["ls-remote", "--tags", "--refs", "origin"]));
  const own = published.findLast((one) => one.commit === commit);
  if (own === undefined) throw new Refusal(say("cette version n'est pas en ligne : son image suivra sa mise en ligne", "this version is not live: its image will follow its deployment"));
  const later = published.findLast((one) => one.commit !== commit && follows(one.commit, commit));
  if (later !== undefined) {
    throw new Refusal(
      say(
        `la mise en ligne ${later.tag} a suivi cette version. Publiée maintenant, elle ramènerait « latest » en arrière`,
        `deployment ${later.tag} came after this version. Published now, it would move "latest" backwards`,
      ),
    );
  }
  if (!isApproved(gh, commit)) throw new Refusal(say(`personne n'a approuvé ${own.tag} sur GitHub. Cherchez qui a posé cette étiquette`, `nobody approved ${own.tag} on GitHub. Find out who created that tag`));
  return own.tag;
}

function build(architecture, commit) {
  const labels = Object.entries({ source: projectConfig.sourceUrl, revision: commit }).flatMap(([key, value]) => (value === null ? [] : ["--label", `org.opencontainers.image.${key}=${value}`]));
  docker(["build", "--load", "--platform", `linux/${architecture}`, "--provenance=false", "--build-arg", `SOURCE_COMMIT=${commit}`, ...labels, "--tag", trial(architecture), "."], { shown: true });
  const built = docker(["image", "inspect", "--format", "{{.Architecture}}", trial(architecture)]).trim();
  if (built !== architecture) throw new Refusal(say(`docker a construit l'image pour ${built}, au lieu de ${architecture}`, `docker built the image for ${built}, instead of ${architecture}`));
}

/** Tout ce que l'image ajoute à celle dont elle part, qu'on lit sans la démarrer : elle peut être faite pour un autre processeur. */
async function contentOf(architecture) {
  const directory = await mkdtemp(join(tmpdir(), "secret-share-image-"));
  try {
    const container = docker(["create", "--platform", `linux/${architecture}`, trial(architecture)]).trim();
    try {
      for (const folder of ["app", "data"]) docker(["cp", `${container}:/${folder}`, directory]);
    } finally {
      docker(["rm", container]);
    }
    return await fingerprints(directory, ["app", "data"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Ce qu'elle doit ajouter : le service, dont `built` donne les empreintes, les licences, et un dossier de données vide. */
async function expectedContent(built) {
  const service = Object.entries(built).flatMap(([path, hash]) => (path.startsWith("server/") ? [[path.replace("server/", "app/"), hash]] : []));
  const licences = await Promise.all(["LICENSE", "THIRD_PARTY_NOTICES.md"].map(async (file) => [`app/${file}`, await sha256(join(root, file))]));
  return Object.fromEntries([...service, ...licences]);
}

/** Démarre l'image, sans droit, sans réseau et sans rien pouvoir changer d'elle-même, et attend qu'elle se dise prête. */
async function checkStart() {
  const settings = SETTINGS.flatMap((setting) => ["--env", setting]);
  const container = docker(["run", "--detach", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true", "--network", "none", "--volume", "/data", ...settings, trial(OWN)]).trim();
  try {
    for (let tried = 0; tried < 120; tried++) {
      const state = docker(["inspect", "--format", "{{.State.Status}} {{.State.Health.Status}}", container]).trim();
      if (state === "running healthy") return;
      if (!state.startsWith("running ")) break;
      await sleep(500);
    }
    const { stdout, stderr } = capture("docker", ["logs", container]);
    throw new Refusal(say(`l'image ne démarre pas\n${stdout}\n${stderr}`, `the image does not start\n${stdout}\n${stderr}`));
  } finally {
    docker(["rm", "--force", "--volumes", container]);
  }
}

/** GitHub met parfois quelques secondes à connaître ce qu'il vient de recevoir : lui redemande, pendant une minute au plus. */
async function patiently(ask) {
  for (let pause = 1000; ; pause *= 2) {
    try {
      return ask();
    } catch (error) {
      if (pause > 32_000) throw error;
      await sleep(pause);
    }
  }
}

/** Envoie les deux images essayées, puis leur liste sous le nom de la mise en ligne et sous « latest » ; rend son empreinte. */
async function send(tag) {
  // Des réglages à part : docker y écrit le jeton, qui disparaît avec eux.
  const settings = await mkdtemp(join(tmpdir(), "secret-share-registry-"));
  const env = { ...process.env, DOCKER_CONFIG: settings };
  try {
    docker(["login", address.split("/")[0], "--username", process.env.GITHUB_ACTOR, "--password-stdin"], { env, input: token });
    const sent = ARCHITECTURES.map((architecture) => {
      const name = `${address}:latest-${architecture}`;
      docker(["tag", trial(architecture), name]);
      docker(["push", name], { env, shown: true });
      return JSON.parse(docker(["image", "inspect", "--format", "{{json .RepoDigests}}", name])).find((digest) => digest.startsWith(`${address}@`));
    });
    await patiently(() => docker(["buildx", "imagetools", "create", "--tag", `${address}:${tag}`, "--tag", `${address}:latest`, ...sent], { env, shown: true }));
    // Ce que GitHub donne, et non ce qu'on croit lui avoir donné : c'est cela que le job suivant signe.
    const list = await patiently(() => {
      const raw = docker(["buildx", "imagetools", "inspect", "--raw", `${address}:latest`], { env });
      const given = (JSON.parse(raw).manifests ?? []).map(({ digest }) => `${address}@${digest}`);
      if (given.toSorted().join() !== sent.toSorted().join()) throw new Refusal(say(`${address}:latest n'est pas l'image qui vient de partir`, `${address}:latest is not the image that was just sent`));
      return raw;
    });
    return `sha256:${createHash("sha256").update(list).digest("hex")}`;
  } finally {
    await rm(settings, { recursive: true, force: true });
  }
}

/** Construit les deux images, et s'arrête si l'une contient autre chose que `built`, ou si celle de cette machine ne démarre pas. */
async function check(commit, built) {
  const expected = await expectedContent(built);
  for (const architecture of ARCHITECTURES) {
    build(architecture, commit);
    const different = differences(expected, await contentOf(architecture));
    if (different.length > 0) {
      const files = printable(different.join(", "));
      throw new Refusal(say(`l'image pour ${architecture} ne contient pas ce qu'elle doit : ${files}`, `the image for ${architecture} does not contain what it should: ${files}`));
    }
  }
  await checkStart();
  console.log(say(`\nPour ${ARCHITECTURES.join(" et ")}, l'image contient le service et les licences, rien d'autre. Elle démarre (${OWN}).`, `\nFor ${ARCHITECTURES.join(" and ")}, the image contains the service and the licenses, nothing else. It starts (${OWN}).`));
}

async function main() {
  if (publish && !onGithub) throw new Refusal(say(`--publish ne sert que dans le workflow ${deployConfig.imageWorkflow}, sur GitHub`, `--publish only runs in the ${deployConfig.imageWorkflow} workflow, on GitHub`));
  if (publish && address === null) {
    console.log(say("Aucune image à publier : deployConfig.image vaut null.", "No image to publish: deployConfig.image is null."));
    return;
  }
  const commit = commitOf(root);
  const tag = publish ? deployedTag(commit) : null;
  const built = publish ? (await ciLists(gh, greenCi(gh, commit))).sent : await fingerprints(join(root, "dist"), ["server"]);
  try {
    await check(commit, built);
    if (tag === null) return;
    const digest = await send(tag);
    appendFileSync(process.env.GITHUB_OUTPUT, `name=${address}\ndigest=${digest}\n`);
    console.log(say(`\nPubliée : ${address}:${tag}, et « latest » (${digest}).`, `\nPublished: ${address}:${tag}, and "latest" (${digest}).`));
  } finally {
    // Le nom d'essai seulement : ce que la personne a construit elle-même garde le sien.
    capture("docker", ["image", "rm", ...ARCHITECTURES.map(trial)]);
  }
}

try {
  await main();
} catch (error) {
  const reason = error instanceof Refusal ? error.message : error.stack;
  console.error(say(`\nImage refusée : ${reason}`, `\nImage refused: ${reason}`));
  if (publish && onGithub) {
    console.error(
      say(
        "\nLe site n'est pas touché. Si la panne est passagère, « Re-run failed jobs », sur cette page, refait l'image.",
        '\nThe site is not affected. If the failure is temporary, "Re-run failed jobs", on this page, makes the image again.',
      ),
    );
  }
  process.exitCode = 1;
}
