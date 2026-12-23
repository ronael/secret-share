/** Le paquet prêt pour npm, tel que la dernière construction l'a laissé (scripts/build-cli.mjs). */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import project from "../../../package.json" with { type: "json" };
import { commitOf } from "../../../scripts/commit.mjs";
import { cliConfig, projectConfig } from "../../../src/project/config";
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
    expect(answer("--help", "fr_FR.UTF-8")).toContain(`${projectConfig.name.display} dans le terminal`);
    expect(answer("--help", "de_DE.UTF-8")).toContain(`${projectConfig.name.display} in the terminal`);
    const commit = commitOf(root);
    const from = commit === null ? "" : ` (${commit.slice(0, 7)})`;
    expect(answer("--version", "C")).toBe(`${cliConfig.command} ${cliConfig.version}${from}\n`);
  });

  it("n'écrit pas les caractères invisibles des textes du site", () => {
    const { stderr } = spawnSync(process.execPath, [tool, "answer", "https://pli.exemple/#d1.abc"], { encoding: "utf8", env: { LANG: "fr_FR.UTF-8" } });
    expect(stderr).toContain("puis ouvrez-le.");
  });

  it.skipIf(process.platform === "win32")("se lance par son nom, comme npm l'installe", () => {
    expect(text(`cli/${FILE}`)).toMatch(/^#!\/usr\/bin\/env node\n/);
    expect(statSync(tool).mode & 0o777).toBe(0o755);
  });
});
