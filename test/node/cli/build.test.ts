/** Le paquet prêt pour npm, tel que la dernière construction l'a laissé (scripts/build-cli.mjs). */
import { execFile, execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer as createWebServer, type ServerResponse } from "node:http";
import { type AddressInfo, createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import project from "../../../package.json" with { type: "json" };
import { buildCli } from "../../../scripts/build-cli.mjs";
import { commitOf } from "../../../scripts/commit.mjs";
import { EXIT } from "../../../src/cli/exit";
import { buildLink, buildOwnerLink, buildRequestLink, newMasterSecret, newRequest } from "../../../src/crypto";
import { cliConfig, projectConfig } from "../../../src/project/config";
import { apiPaths, newSecretId, SECRET_ID_HEADER } from "../../../src/shared/protocol";
import { built, builtFiles } from "../support/built";
import { MemorySecretServer } from "../support/memory-server";

const FILE = `${cliConfig.command}.mjs`;
const text = (path: string) => built(path).toString("utf8");
const json = (path: string) => JSON.parse(text(path)) as Record<string, unknown>;
const root = fileURLToPath(new URL("../../..", import.meta.url));
const tool = join(root, "dist/cli", FILE);

/** Un dossier vide, effacé à la fin du test. Son vrai chemin : celui que donne un Mac passe par un lien symbolique. */
function emptyFolder(): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "outil-")));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** Fait écouter ce serveur sur ce poste, le temps du test ; rend son adresse. */
async function listening(server: Server): Promise<string> {
  onTestFinished(() => void server.close());
  await once(server.listen(0, "127.0.0.1"), "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** Fait croire à l'outil qu'il tourne sous Windows. */
const AS_WINDOWS = ["--import", 'data:text/javascript,Object.defineProperty(process,"platform",{value:"win32"})'];

/** Lance ces commandes contre un serveur qui se tait : elles restent ouvertes, comme pendant une longue attente. */
async function waiting(commands: (origin: string) => string[][], node: readonly string[] = []) {
  const sockets: Socket[] = [];
  const origin = await listening(createServer((socket) => void sockets.push(socket)));
  const running = commands(origin).map((args) => spawn(process.execPath, [...node, tool, ...args], { stdio: "ignore" }));
  onTestFinished(() => {
    for (const child of running) child.kill("SIGKILL");
    for (const socket of sockets) socket.destroy();
  });
  await vi.waitFor(() => expect(sockets).toHaveLength(running.length), 20_000);
  return running;
}

/** Le service, sur ce poste : de quoi envoyer un texte et l'ouvrir. */
function service(): Server {
  const server = new MemorySecretServer();
  const answer = async (path: string, id: string, body: string): Promise<unknown> => {
    const { readerToken, token, ...created } = JSON.parse(body || "{}");
    switch (path) {
      case apiPaths.newText:
        return server.createText(created);
      case apiPaths.status:
        return server.status(id);
      case apiPaths.open:
        return server.open(id, token, readerToken);
      case apiPaths.received:
        return { erased: await server.received(id, readerToken) };
      default:
        throw new Error(`demande inattendue : ${path}`);
    }
  };
  return createWebServer(async (request, response) => {
    const id = String(request.headers[SECRET_ID_HEADER.toLowerCase()]);
    response.end(JSON.stringify(await answer(request.url ?? "", id, String(await buffer(request)))));
  });
}

describe("paquet de l'outil", () => {
  it("tient en un fichier, qui ne dépend que de Node, avec sa licence et son mode d'emploi", () => {
    expect(builtFiles("cli")).toEqual(["LICENSE", "README.fr.md", "README.md", "package.json", FILE].toSorted());
    const code = text(`cli/${FILE}`);
    const wanted = [...code.matchAll(/^import\b[^;]*?"([^"]+)";$/gm)].map(([, name = ""]) => name);
    expect(wanted.length).toBeGreaterThan(5);
    expect(wanted.filter((name) => !name.startsWith("node:"))).toEqual([]);
    expect(code).not.toMatch(/\b(?:import|require)\(/);
    // esbuild écrit au-dessus de chaque module d'où il vient : un paquet réuni au reste, lui, n'est plus importé.
    expect(code).toContain("\n// src/cli/main.ts\n");
    expect(code).not.toContain("node_modules/");
  });

  it("se charge même dans un Node trop ancien, pour pouvoir le dire", () => {
    // Une fonction importée par son nom, et que ce Node n'a pas, arrête tout avant la première ligne, sans explication.
    const imports = [...text(`cli/${FILE}`).matchAll(/^import [^;"]*\{([^}]*)\} from "node:([^"]+)";$/gm)];
    const names = imports.flatMap(([, list = "", module]) => list.split(",").map((name) => `${module} ${name.trim().replace(/ as .*/, "")}`));
    // Celles-ci existent toutes depuis Node 16. Une plus récente se prend dans son module : `util.parseArgs`.
    expect([...new Set(names)].toSorted()).toEqual([
      "crypto randomUUID",
      "fs closeSync",
      "fs constants",
      "fs fstatSync",
      "fs fsyncSync",
      "fs openSync",
      "fs writeFileSync",
      "fs writeSync",
      "fs/promises open",
      "fs/promises rm",
      "fs/promises stat",
      "fs/promises writeFile",
      "http request",
      "https request",
      "os homedir",
      "path basename",
      "path dirname",
      "path join",
      "stream addAbortSignal",
      "stream/consumers text",
      "string_decoder StringDecoder",
      "timers/promises setTimeout",
      "tty ReadStream",
      "tty isatty",
    ]);
  });

  it("ne se construit pas si un paquet y entre", async () => {
    const copy = emptyFolder();
    const files = {
      "package.json": JSON.stringify({ engines: project.engines }),
      "src/cli/main.ts": 'import "paquet";',
      "node_modules/paquet/index.js": "export {};",
    };
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(copy, path, ".."), { recursive: true });
      writeFileSync(join(copy, path), content);
    }
    await expect(buildCli(copy)).rejects.toThrow("node_modules/paquet/index.js");
  });

  it("dit à npm la commande qu'il installe et le Node qu'il lui faut, sans rien télécharger d'autre", () => {
    const described = json("cli/package.json");
    expect(described).toMatchObject({ name: cliConfig.command, version: cliConfig.version, license: "MIT", engines: project.engines });
    expect(described["bin"]).toEqual({ [cliConfig.command]: FILE });
    for (const absent of ["private", "scripts", "dependencies", "optionalDependencies", "peerDependencies"]) expect(described).not.toHaveProperty(absent);
  });

  it("donne l'empreinte de chacun de ses fichiers, à part de ceux du site", () => {
    const expected = builtFiles("cli").map((name) => [`/${name}`, createHash("sha256").update(built(`cli/${name}`)).digest("hex")]);
    expect(json("cli-manifest.json")).toEqual(Object.fromEntries(expected));
    expect(Object.keys(json("manifest.json")).filter((path) => path.includes(cliConfig.command))).toEqual([]);
  });

  it("marche, dans la langue du système, et dit de quel commit il vient", () => {
    const answer = (option: string, language: string) => execFileSync(process.execPath, [tool, option], { encoding: "utf8", env: { LANG: language } });
    expect(answer("--help", "fr_FR.UTF-8")).toContain(`${projectConfig.name.display} envoie ou demande un mot de passe`);
    expect(answer("--help", "de_DE.UTF-8")).toContain(`${projectConfig.name.display} sends or requests a password`);
    const commit = commitOf(root);
    const from = commit === null ? "" : ` (${commit.slice(0, 7)})`;
    expect(answer("--version", "C")).toBe(`${cliConfig.command} ${cliConfig.version}${from}\n`);
  });

  it("n'écrit pas les caractères invisibles des textes du site", () => {
    const { stderr } = spawnSync(process.execPath, [tool, "answer", "https://pli.exemple/#d1.abc"], { encoding: "utf8", env: { LANG: "fr_FR.UTF-8" } });
    expect(stderr).toContain("puis ouvrez-le.");
  });

  it.skipIf(process.platform === "win32")("ne dit pas que tout va bien quand la fin ne tient pas dans le fichier où l'on envoie sa sortie", () => {
    const folder = mkdtempSync(join(tmpdir(), "outil-"));
    // Comme un disque presque plein : le système écrit ce qui tient, un ou deux blocs, sans erreur.
    const command = `ulimit -f 2; "$NODE" "$TOOL" --help > "$OUTPUT"`;
    const output = join(folder, "aide.txt");
    const { status, stderr } = spawnSync("/bin/sh", ["-c", command], { encoding: "utf8", env: { LANG: "en", NODE: process.execPath, TOOL: tool, OUTPUT: output } });
    const written = statSync(output).size;
    rmSync(folder, { recursive: true });
    expect(written).toBeLessThan(Buffer.byteLength(execFileSync(process.execPath, [tool, "--help"], { env: { LANG: "en" } })));
    expect(stderr).toContain("EFBIG");
    expect(status).toBe(EXIT.file);
  });

  it("ne dit pas non plus que tout va bien quand le tube où va sa sortie s'est fermé", async () => {
    const running = spawn(process.execPath, [tool, "--help"], { env: { LANG: "en" }, stdio: ["ignore", "pipe", "pipe"] });
    running.stdout.destroy();
    const [stderr, [status]] = await Promise.all([buffer(running.stderr), once(running, "close")]);
    expect(String(stderr)).toContain("EPIPE");
    expect(status).toBe(EXIT.file);
  });

  it("interrompu, finit par le signal reçu, jamais par 0 : le script qui l'a lancé s'arrête là", async () => {
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
    const running = await waiting((origin) => signals.map(() => ["status", buildLink(origin, { id: newSecretId(), master: newMasterSecret(), hasPassphrase: false })]));
    const ends = running.map((child) => once(child, "exit"));
    for (const [index, signal] of signals.entries()) running[index]?.kill(signal);
    expect(await Promise.all(ends)).toEqual(signals.map((signal) => [null, signal]));
  });

  it("interrompu sous Windows, qui n'a pas de signaux, finit par 130, et non par le code d'une panne", async () => {
    const [running] = await waiting((origin) => [["status", buildLink(origin, { id: newSecretId(), master: newMasterSecret(), hasPassphrase: false })]], AS_WINDOWS);
    const end = running && once(running, "exit");
    running?.kill("SIGINT");
    expect(await end).toEqual([130, null]);
  });

  it.skipIf(process.platform === "win32")("ne laisse pas le lien dans la liste des programmes de l'ordinateur, que tous peuvent lire", async () => {
    const { requestKey, ownerKey } = await newRequest();
    const running = await waiting((origin) => {
      const id = newSecretId();
      const secret = buildLink(origin, { id, master: newMasterSecret(), hasPassphrase: false });
      const owner = buildOwnerLink(origin, { id, ownerKey });
      return [["open", secret], ["status", secret], ["erase", owner], ["answer", buildRequestLink(origin, { id, requestKey })], ["--wait", "open", owner]];
    });
    // Suspendues, elles n'abandonnent pas le serveur muet : sur un Mac très chargé, ps met parfois deux minutes à répondre.
    for (const child of running) child.kill("SIGSTOP");
    const listed = execFileSync("/bin/ps", ["-ww", "-o", "args=", "-p", running.map(({ pid }) => pid).join(",")], { encoding: "utf8" });
    expect(listed.trimEnd().split("\n").map((args) => args.trim())).toEqual(running.map(() => cliConfig.command));
  }, 300_000);

  it("dit, pendant qu'il attend, si le serveur se tait ou si autre chose répond à sa place", async () => {
    const secrets = service();
    const page = (response: ServerResponse) => void response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html>");
    const before = [(response: ServerResponse) => void response.destroy(), page];
    const web = createWebServer((request, response) => {
      if (request.method === "HEAD") return void response.end();
      const inTheWay = request.url === apiPaths.open ? before.shift() : undefined;
      if (inTheWay === undefined) secrets.emit("request", request, response);
      else inTheWay(response);
    });
    const env = { LANG: "en", [cliConfig.env.site]: await listening(web) };
    const sending = promisify(execFile)(process.execPath, [tool, "send"], { env });
    sending.child.stdin?.end("hunter2");
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [tool, "open", (await sending).stdout.trim()], { env });
    expect(stdout.trim()).toBe("hunter2");
    expect(stderr.split("\n").filter((line) => line.includes("Ctrl+C"))).toEqual([
      "The server stopped responding. This will resume if it is back within 15\u00a0minutes (Ctrl+C to give up).",
      "Something else is answering instead of the server, such as a Wi-Fi sign-in page or a filter. Sign in to that Wi-Fi in a browser, or switch networks. This will resume if the server answers within 15\u00a0minutes (Ctrl+C to give up).",
    ]);
  });

  it("n'écrit que le fichier demandé : rien dans le dossier de la personne, ni dans celui des fichiers temporaires", async () => {
    const folder = emptyFolder();
    const home = join(folder, "vide");
    mkdirSync(home);
    const env = { LANG: "en", HOME: home, TMPDIR: home, [cliConfig.env.site]: await listening(service()), [cliConfig.env.passphrase]: "cheval agrafe" };
    const play = async (args: string[], input = "") => {
      const running = promisify(execFile)(process.execPath, [tool, ...args], { cwd: home, env });
      running.child.stdin?.end(input);
      return (await running).stdout.trim();
    };
    const link = await play(["send"], "hunter2");
    // La phrase de passe que donne le script n'est pas ignorée en silence.
    expect(link).toContain(".p.");
    const path = join(folder, "cle.txt");
    expect(await play(["open", link, "-o", path])).toBe(path);
    expect(readFileSync(path, "utf8")).toBe("hunter2");
    expect(readdirSync(folder, { recursive: true }).toSorted()).toEqual(["cle.txt", "vide"]);
  });

  it.skipIf(process.platform === "win32")("se lance par son nom, comme npm l'installe", () => {
    expect(text(`cli/${FILE}`)).toMatch(/^#!\/usr\/bin\/env node\n/);
    expect(statSync(tool).mode & 0o777).toBe(0o755);
  });
});
