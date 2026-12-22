/** Le commit que la page affiche : celui d'où part la construction, ou rien. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { commitOf } from "../../scripts/commit.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));

describe("commit en ligne", () => {
  it.skipIf(!existsSync(join(root, ".git")))("est écrit en entier dans le script construit", () => {
    const commit = commitOf(root) ?? "aucun";
    expect(commit).toMatch(/^[0-9a-f]{40}$/);
    const assets = join(root, "dist/client/assets");
    const script = readdirSync(assets).find((name) => /^app-.*\.js$/.test(name)) ?? "app.js";
    expect(readFileSync(join(assets, script), "utf8")).toContain(commit);
  });

  it("manque hors d'un dépôt, et dans le sous-dossier d'un autre", () => {
    expect(commitOf(tmpdir())).toBeNull();
    expect(commitOf(join(root, "src"))).toBeNull();
  });
});
