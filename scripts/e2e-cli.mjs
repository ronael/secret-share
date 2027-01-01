// L'outil en ligne de commande et le site se comprennent, dans les deux sens : ce que l'un envoie,
// l'autre l'ouvre, texte ou fichier, avec ou sans phrase de passe. L'outil est celui que npm
// recevrait (dist/cli), le site tourne dans Chrome, le Worker sur ce poste. Entre l'outil et lui,
// un relais coupe la connexion quand on le lui demande. Lancé par `pnpm e2e`, après e2e.mjs ; avec
// self-hosted.mjs, sur un site installé chez quelqu'un, sans Cloudflare (src/server).
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { cliConfig, projectConfig } from "../src/project/config/index.ts";
import { say } from "./language.mjs";
import { creationPage, sendSecret, stage, visitor } from "./live-check.mjs";
import { startService } from "./local-service.mjs";
import { registry } from "./local-worker.mjs";

const TOOL = fileURLToPath(new URL(`../dist/cli/${cliConfig.command}.mjs`, import.meta.url));

/** Ce que voit un visiteur anglophone. */
const SCREEN = {
  textLabel: "Secret to send",
  modes: "What you're sending",
  file: "File",
  fileLabel: "File to send",
  passphrase: "Passphrase",
  create: "Create the link",
  answer: "Send the secret",
  sent: /^Your answer was sent\./,
  noAnswer: /^No answer yet\./,
  answered: /^The answer is here\./,
  open: "Open the secret",
  save: "Save the file",
  opened: /^This link has been used/,
  withdrawn: /^This secret was erased\s+by the person who sent it\./,
  checkAgain: "Check again",
  wasOpened: /^Your secret was opened\./,
};

/** Ce que rend l'outil à un script (src/cli/exit.ts) : un code publié ne change plus. */
const EXIT = { done: 0, used: 3, erased: 5, damaged: 6, passphrase: 7, file: 10, unanswered: 11 };

/** Le plus gros fichier que prend le service, et le temps que le navigateur a pour l'envoyer ou le recevoir. */
const FILE_BYTES = projectConfig.limits.fileMaxBytes;
const FILE_MS = 240_000;
const PASSPHRASE = "cheval agrafe";

/** Où le relais coupe (src/shared/protocol.ts) : une adresse qui change se voit, la coupure n'a plus lieu. */
const PATHS = { thirdPart: "/api/new/file/parts/3", open: "/api/open", download: "/api/download" };

function check(right, problem) {
  if (!right) throw new Error(problem);
}

/** Lance l'outil comme le ferait un script anglophone. `written` : ce qu'il a écrit jusqu'ici ; `ended` : sa fin. */
function start(args, { input = "", env = {}, cwd } = {}) {
  const child = spawn(process.execPath, [TOOL, ...args], { cwd, env: { LANG: "en_US.UTF-8", ...env } });
  const written = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"]) child[name].setEncoding("utf8").on("data", (text) => (written[name] += text));
  const ended = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (exit, signal) => resolve({ exit, signal, ...written }));
  });
  child.stdin.on("error", () => {}).end(input);
  return { child, written, ended };
}

/** Attend la fin d'une commande, quand on sait par quel code elle doit finir. */
async function endsWith(exit, name, { ended }) {
  const end = await ended;
  check(end.exit === exit, `${name} : code ${end.exit ?? end.signal}, ${exit} attendu. ${end.stderr.trim()}`);
  return end;
}
const toolEnds = (exit, args, options) => endsWith(exit, args[0], start(args, options));

/** Le premier lien de cette sorte (la lettre qui suit son « # ») dans ce texte, une fois la ligne finie. */
const linkIn = (text, letter) => new RegExp(String.raw`https?://\S+/#${letter}\d+\.\S+(?=\s)`).exec(text)?.[0] ?? "";
const statusLink = (stderr) => linkIn(stderr, "s");

/** Le lien à envoyer d'une demande, que montre une commande qui attend encore la réponse. */
function requestLinkOf({ child, written, ended }) {
  return new Promise((resolve, reject) => {
    const look = () => {
      const link = linkIn(written.stderr, "d");
      if (link !== "") resolve(link);
    };
    child.stderr.on("data", look);
    look();
    ended.then(({ exit, stderr }) => reject(new Error(`request : code ${exit}, sans montrer de lien. ${stderr.trim()}`)), reject);
  });
}

async function stateOf(link) {
  return (await toolEnds(EXIT.done, ["status", link])).stdout.trim();
}

/**
 * Un relais devant le Worker. `cuts` : les coupures à venir, chacune pour la première demande faite
 * à cette adresse, après tant d'octets de la réponse. Le Worker a donc déjà fait ce qu'on lui demandait.
 */
async function startRelay(origin) {
  const { host, hostname, port } = new URL(origin);
  const cuts = [];
  const relay = createServer((request, response) => {
    const at = cuts.findIndex(({ path }) => path === request.url);
    const [cut] = at < 0 ? [] : cuts.splice(at, 1);
    const headers = { ...request.headers, host, ...(request.headers.origin === undefined ? {} : { origin }) };
    // L'hôte à part du chemin : quoi qu'on lui demande, ce relais ne parle qu'au Worker.
    const onward = httpRequest({ hostname, port, path: request.url, method: request.method, headers }, (answer) => {
      if (cut === undefined) {
        response.writeHead(answer.statusCode, answer.headers);
        answer.pipe(response);
        return;
      }
      let left = cut.after;
      if (left > 0) response.writeHead(answer.statusCode, answer.headers);
      answer.on("data", (chunk) => {
        if (left > 0) response.write(chunk.subarray(0, left));
        left -= chunk.length;
        if (left <= 0) request.socket.destroy();
      });
    });
    onward.on("error", () => request.socket.destroy());
    pipeline(request, onward).catch(() => {});
  });
  await new Promise((resolve) => relay.listen(0, "localhost", resolve));
  return {
    origin: `http://localhost:${relay.address().port}`,
    cuts,
    close() {
      relay.closeAllConnections();
      relay.close();
    },
  };
}

async function fingerprint(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/** Ouvre un lien dans le site, avec sa phrase de passe s'il en a une ; rend la page. */
async function openOnSite(browser, link, passphrase = null) {
  const page = await visitor(browser);
  await page.goto(link);
  if (passphrase !== null) await page.getByLabel(SCREEN.passphrase, { exact: true }).fill(passphrase);
  await page.getByRole("button", { name: SCREEN.open, exact: true }).click();
  return page;
}

/** Crée un fichier protégé dans le site ; rend son lien. */
async function sendFileFromSite(browser, origin, path) {
  const page = await visitor(browser);
  await page.goto(creationPage(origin));
  await page.getByRole("group", { name: SCREEN.modes }).getByText(SCREEN.file, { exact: true }).click();
  await page.getByLabel(SCREEN.fileLabel).setInputFiles(path);
  await page.getByRole("switch", { name: SCREEN.passphrase }).click();
  // L'interrupteur et le champ portent le même nom.
  await page.getByLabel(SCREEN.passphrase).and(page.locator("input")).fill(PASSPHRASE);
  await page.getByRole("button", { name: SCREEN.create, exact: true }).click();
  return ((await page.getByText(/#v\d+\./).textContent({ timeout: FILE_MS })) ?? "").trim();
}

/** Un texte part de l'outil et s'ouvre dans le site ; l'outil, arrivé après, le trouve ouvert. */
async function textToSite({ browser, origin }) {
  const text = `é "$HOME" ${randomUUID()}`;
  const { stdout, stderr } = await toolEnds(EXIT.done, ["send", "--site", origin], { input: `${text}\n` });
  const link = stdout.trim();
  const follow = statusLink(stderr);
  check((await stateOf(follow)) === "waiting", "status : « waiting » attendu");
  await (await openOnSite(browser, link)).getByText(text, { exact: true }).waitFor();
  const late = await toolEnds(EXIT.used, ["open", link]);
  check(late.stdout === "", "la seconde ouverture écrit sur la sortie standard");
  check((await stateOf(follow)) === "opened", "status : « opened » attendu");
}

/** Un texte part du site et s'ouvre dans l'outil, qui lit le lien dans un tube ; le site l'apprend. */
async function textFromSite({ browser, origin }) {
  const text = `ligne 1\n\tligne 2 ${randomUUID()}\n`;
  const { link, follow } = await sendSecret(await visitor(browser), origin, text);
  const damaged = await toolEnds(EXIT.damaged, ["open", link.slice(0, -1)]);
  check(damaged.stdout === "", "un lien abîmé écrit sur la sortie standard");
  const { stdout } = await toolEnds(EXIT.done, ["open"], { input: `${link}\n` });
  check(stdout === text, `reçu : ${JSON.stringify(stdout)}`);
  await follow.getByRole("button", { name: SCREEN.checkAgain, exact: true }).click();
  await follow.getByRole("heading", { name: SCREEN.wasOpened }).waitFor();
  const late = await visitor(browser);
  await late.goto(link);
  await late.getByRole("heading", { name: SCREEN.opened }).waitFor();
}

/** Un gros fichier part de l'outil, dont un morceau arrive sans que la réponse revienne ; il s'ouvre dans le site. */
async function fileToSite({ browser, origin, relay, folder, file, expected }) {
  relay.cuts.push({ path: PATHS.thirdPart, after: 0 });
  const { stdout } = await toolEnds(EXIT.done, ["send", file], { env: { [cliConfig.env.site]: relay.origin, [cliConfig.env.passphrase]: PASSPHRASE } });
  check(relay.cuts.length === 0, "l'envoi n'a pas été coupé");
  const page = await openOnSite(browser, stdout.trim().replace(relay.origin, origin), PASSPHRASE);
  const save = page.getByRole("button", { name: SCREEN.save });
  await save.waitFor({ timeout: FILE_MS });
  const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
  const saved = join(folder, "du-navigateur");
  await download.saveAs(saved);
  check((await fingerprint(saved)) === expected, "le fichier reçu n'est pas celui envoyé");
  await rm(saved);
}

/** Le même, dans l'autre sens : l'outil ne remplace rien sans accord, puis reçoit le fichier malgré les coupures. */
async function fileFromSite({ browser, origin, relay, folder, file, expected }) {
  const link = (await sendFileFromSite(browser, origin, file)).replace(origin, relay.origin);
  const here = join(folder, "reçus");
  await mkdir(here);
  const taken = join(here, "gros fichier.bin");
  await writeFile(taken, "avant");
  await toolEnds(EXIT.file, ["open", link, "-o", taken]);
  const env = { [cliConfig.env.site]: relay.origin, [cliConfig.env.passphrase]: PASSPHRASE };
  // La réponse à une phrase fausse se perd, et l'outil redemande : une seule faute de frappe ne coûte qu'un essai.
  relay.cuts.push({ path: PATHS.open, after: 0 });
  const refused = await toolEnds(EXIT.passphrase, ["open", link], { cwd: here, env: { ...env, [cliConfig.env.passphrase]: "raté" } });
  check(relay.cuts.length === 0, "l'essai raté n'a pas été coupé");
  check(/ 4\s+attempts left /.test(refused.stderr), `4 essais attendus : ${refused.stderr.trim()}`);
  check((await stateOf(link)) === "waiting", "status : « waiting » attendu");

  relay.cuts.push({ path: PATHS.open, after: 0 }, { path: PATHS.download, after: FILE_BYTES / 3 }, { path: PATHS.download, after: FILE_BYTES / 2 });
  const { stdout } = await toolEnds(EXIT.done, ["open", link], { cwd: here, env });
  check(relay.cuts.length === 0, "le téléchargement n'a pas été coupé");
  check(stdout === "gros fichier (1).bin\n", `chemin rendu : ${stdout}`);
  check((await fingerprint(join(here, "gros fichier (1).bin"))) === expected, "le fichier reçu n'est pas celui envoyé");
  check((await readFile(taken, "utf8")) === "avant", "le fichier qui était là a changé");
  check((await readdir(here)).length === 2, "il reste un fichier de trop");
  await toolEnds(EXIT.used, ["open", link]);
}

/** Un secret effacé depuis l'outil ne s'ouvre plus, ni dans le site ni dans l'outil. */
async function erased({ browser, origin }) {
  const { stdout, stderr } = await toolEnds(EXIT.done, ["send", "--site", origin, "-e", "1h"], { input: randomUUID() });
  await toolEnds(EXIT.done, ["erase", statusLink(stderr)]);
  await toolEnds(EXIT.erased, ["open", stdout.trim()]);
  const late = await visitor(browser);
  await late.goto(stdout.trim());
  await late.getByRole("heading", { name: SCREEN.withdrawn }).waitFor();
}

/** Un script demande une clé et l'attend ; quelqu'un répond dans le site : elle arrive dans le fichier, et ne s'affiche nulle part. */
async function requested({ browser, origin, folder }) {
  const key = `sk_test_${randomUUID()}`;
  const path = join(folder, "clé.txt");
  const asking = start(["request", "--wait", "-o", path, "--site", origin]);
  const link = await requestLinkOf(asking);
  check((await stateOf(link)) === "waiting", "status : « waiting » attendu");
  const page = await visitor(browser);
  await page.goto(link);
  await page.getByLabel(SCREEN.textLabel, { exact: true }).fill(key);
  await page.getByRole("button", { name: SCREEN.answer, exact: true }).click();
  // L'outil ouvre la réponse dès qu'il la voit, parfois avant que la page demande où elle en est : elle dit alors « ouvert » d'emblée.
  const [sent, opened] = [SCREEN.sent, SCREEN.wasOpened].map((name) => page.getByRole("heading", { name }));
  await sent.or(opened).first().waitFor();
  const { stdout, stderr } = await endsWith(EXIT.done, "request", asking);
  check(stdout === `${path}\n`, `chemin rendu : ${stdout}`);
  check(!stderr.includes(key), "la clé s'affiche sur la sortie d'erreur");
  check((await readFile(path, "utf8")) === key, "la clé reçue n'est pas celle envoyée");
  await toolEnds(EXIT.used, ["answer", link], { input: "trop tard" });
  check((await stateOf(link)) === "answered", "status : « answered » attendu");
}

/** L'attente s'arrête avant la réponse : le lien privé que donne alors l'outil la reprend dans le site, où s'ouvre ce que l'outil répond. */
async function resumed({ browser, origin }) {
  const text = randomUUID();
  const asking = start(["request", "--wait", "--site", origin]);
  const link = await requestLinkOf(asking);
  asking.child.kill("SIGTERM");
  const privateLink = linkIn((await asking.ended).stderr, "r");
  await toolEnds(EXIT.unanswered, ["open", privateLink]);
  const page = await visitor(browser);
  await page.goto(privateLink);
  await page.getByRole("heading", { name: SCREEN.noAnswer }).waitFor();
  await toolEnds(EXIT.done, ["answer", link], { input: text });
  await page.getByRole("heading", { name: SCREEN.answered }).waitFor();
  await page.getByRole("button", { name: SCREEN.open, exact: true }).click();
  await page.getByText(text, { exact: true }).waitFor();
  await toolEnds(EXIT.used, ["open", privateLink]);
}

const service = await startService();
const folder = await mkdtemp(join(tmpdir(), "outil-"));
const { origin } = await service.url;
const relay = await startRelay(origin);
const browser = await chromium.launch({ channel: "chrome" });
let problems;
try {
  const file = join(folder, "gros fichier.bin");
  const bytes = randomBytes(FILE_BYTES);
  await writeFile(file, bytes);
  const around = { browser, origin, relay, folder, file, expected: createHash("sha256").update(bytes).digest("hex") };
  problems = [
    await stage(say("texte, de l'outil au site", "text, from the tool to the site"), () => textToSite(around)),
    await stage(say("texte, du site à l'outil", "text, from the site to the tool"), () => textFromSite(around)),
    await stage(say("fichier, de l'outil au site", "file, from the tool to the site"), () => fileToSite(around)),
    await stage(say("fichier, du site à l'outil", "file, from the site to the tool"), () => fileFromSite(around)),
    await stage(say("secret effacé par l'outil", "secret erased by the tool"), () => erased(around)),
    await stage(say("secret demandé par l'outil, donné dans le site", "secret requested by the tool, given on the site"), () => requested(around)),
    await stage(say("attente reprise dans le site, réponse de l'outil", "wait resumed on the site, answer from the tool"), () => resumed(around)),
  ].filter((problem) => problem !== null);
} finally {
  await browser.close();
  relay.close();
  await service.dispose();
  await rm(registry, { recursive: true, force: true });
  await rm(folder, { recursive: true, force: true });
}
if (problems.length > 0) {
  console.error(`${say("Outil en ligne de commande en échec :", "Command line tool failed:")}\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  say(
    "Outil en ligne de commande : textes, fichiers et demandes passent entre lui et le site, dans les deux sens, même quand la connexion lâche.",
    "Command line tool: texts, files and requests go between it and the site, both ways, even when the connection drops.",
  ),
);
