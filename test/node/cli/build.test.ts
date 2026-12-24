/** Le paquet prêt pour npm, tel que la dernière construction l'a laissé (scripts/build-cli.mjs). */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { type AddressInfo, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import project from "../../../package.json" with { type: "json" };
import { commitOf } from "../../../scripts/commit.mjs";
import { EXIT } from "../../../src/cli/exit";
import { buildLink, newMasterSecret } from "../../../src/crypto";
import { cliConfig, projectConfig } from "../../../src/project/config";
import { newSecretId } from "../../../src/shared/protocol";
import { built, builtFiles } from "../support/built";

const FILE = `${cliConfig.command}.mjs`;
const text = (path: string) => built(path).toString("utf8");
const json = (path: string) => JSON.parse(text(path)) as Record<string, unknown>;
const root = fileURLToPath(new URL("../../..", import.meta.url));
const tool = join(root, "dist/cli", FILE);

describe("paquet de l'outil", () => {
  it("tient en un fichier, qui ne dépend que de Node, avec sa licence et son mode d'emploi", () => {
    expect(builtFiles("cli")).toEqual(["LICENSE", "README.fr.md", "README.md", "package.json", FILE].toSorted());
    const code = text(`cli/${FILE}`);
    const wanted = [...code.matchAll(/^import\b[^;]*?"([^"]+)";$/gm)].map(([, name = ""]) => name);
    expect(wanted.length).toBeGreaterThan(5);
    expect(wanted.filter((name) => !name.startsWith("node:"))).toEqual([]);
    expect(code).not.toMatch(/\b(?:import|require)\(/);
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

  it.skipIf(process.platform === "win32")("ne laisse pas le lien dans la liste des programmes de l'ordinateur, que tous peuvent lire", async () => {
    // Un serveur qui se tait : la commande reste ouverte, comme pendant une longue attente.
    const silent = createServer().listen(0, "127.0.0.1");
    await once(silent, "listening");
    const link = buildLink(`http://127.0.0.1:${(silent.address() as AddressInfo).port}`, { id: newSecretId(), master: newMasterSecret(), hasPassphrase: false });
    const running = spawn(process.execPath, [tool, "open", link], { stdio: "ignore" });
    const [socket] = (await once(silent, "connection")) as [Socket];
    const listed = execFileSync("/bin/ps", ["-ww", "-o", "args=", "-p", String(running.pid)], { encoding: "utf8" });
    running.kill();
    socket.destroy();
    silent.close();
    expect(listed.trim()).toBe(cliConfig.command);
  });

  it.skipIf(process.platform === "win32")("se lance par son nom, comme npm l'installe", () => {
    expect(text(`cli/${FILE}`)).toMatch(/^#!\/usr\/bin\/env node\n/);
    expect(statSync(tool).mode & 0o777).toBe(0o755);
  });
});
