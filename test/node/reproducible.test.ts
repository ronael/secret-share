/**
 * Le même commit rend partout les mêmes octets. La mise en ligne en dépend, qui compare ses fichiers à ceux
 * de la CI, et chacun peut ainsi vérifier le site (docs/security.fr.md). Une date, un chemin ou une langue
 * entrés dans la construction ne se verraient sinon qu'au moment de mettre en ligne.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";
import { commitOf } from "../../scripts/commit.mjs";
import { built } from "./support/built";
import { trackedFiles } from "./support/tracked";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), "ailleurs-"));
/** À une autre profondeur que ce dossier, et que la copie où s'essaient les fautes : un chemin relatif change aussi. */
const elsewhere = join(temporary, "plus", "loin");

afterAll(() => rmSync(temporary, { recursive: true, force: true }));

describe("construction", () => {
  it("rend les mêmes fichiers dans un autre dossier, un autre fuseau horaire et une autre langue", () => {
    for (const file of trackedFiles("src", "public", "scripts", "package.json", "r2-lifecycle.json", "tsconfig*.json", "LICENSE", "README*")) cpSync(join(root, file), join(elsewhere, file));
    symlinkSync(join(root, "node_modules"), join(elsewhere, "node_modules"), "dir");
    const { status, stderr } = spawnSync(process.execPath, ["scripts/build.mjs"], {
      cwd: elsewhere,
      encoding: "utf8",
      // Le même commit, sans le dossier où il est extrait.
      env: { PATH: process.env.PATH, HOME: elsewhere, TZ: "Pacific/Kiritimati", LC_ALL: "fr_FR.UTF-8", GIT_DIR: capture("git", ["rev-parse", "--absolute-git-dir"]).stdout },
    });
    expect(status, stderr).toBe(0);
    expect(commitOf(root)).not.toBeNull();
    for (const list of ["deployment.json", "cli-manifest.json"]) expect(readFileSync(join(elsewhere, "dist", list), "utf8"), list).toBe(built(list).toString("utf8"));
  }, 120_000);
});
