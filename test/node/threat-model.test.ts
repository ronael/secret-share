/**
 * THREAT-MODEL.md, la liste des promesses du service, reste vraie : chacune nomme un code qui existe, et au
 * moins une faute de test/sabotages/ la casse. `pnpm sabotage` vérifie ensuite que cette faute est refusée.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Sabotage } from "../sabotages/sabotage";
import { trackedFiles } from "./support/tracked";

const root = fileURLToPath(new URL("../..", import.meta.url));
const model = readFileSync(join(root, "THREAT-MODEL.md"), "utf8");
const tracked = trackedFiles();

/** Une promesse : son numéro, sa phrase, et le code qui la tient. Retirée, elle garde son numéro. */
const promises = [...model.matchAll(/^\s*- ([IG]\d+) (.+)$/gm)].map(([, id = "", text = ""]) => ({ id, text, retired: text.startsWith("(retirée)") }));
const kept = promises.filter(({ retired }) => !retired);

const lists = readdirSync(join(root, "test/sabotages")).filter((file) => file !== "sabotage.ts");
const sabotages = (await Promise.all(lists.map(async (list) => ((await import(`../sabotages/${list}`)) as { default: Sabotage[] }).default.map((each) => ({ list, ...each }))))).flat();

/** Ce motif couvre-t-il ce fichier ? `**` traverse les dossiers, `*` non. */
function covers(glob: string, path: string): boolean {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, String.raw`\$&`);
  const pattern = escaped.split("**").map((part) => part.replaceAll("*", "[^/]*")).join(".*");
  return new RegExp(`^${pattern}$`).test(path);
}

describe("modèle de menace", () => {
  it("numérote chaque promesse une fois, sans trou ni reprise", () => {
    for (const letter of ["I", "G"]) {
      const numbers = promises.filter(({ id }) => id.startsWith(letter)).map(({ id }) => Number(id.slice(1)));
      expect(numbers, letter).toEqual(Array.from({ length: numbers.length }, (_, index) => index + 1));
    }
    // Un auditeur automatique lit tout le fichier à chaque relecture : au-delà, il le lit mal.
    expect(model.split("\n").length).toBeLessThanOrEqual(250);
  });

  it.each(kept)("dit où le code tient $id", ({ text }) => {
    const [, file = "", symbol = ""] = /Enforced: `([^`]+)` `([^`]+)`\.$/.exec(text) ?? [];
    expect(existsSync(join(root, file)), `${file} n'existe pas`).toBe(true);
    expect(readFileSync(join(root, file), "utf8"), file).toContain(symbol);
  });

  it("nomme des dossiers qui existent", () => {
    // La relecture automatique range par là chaque fichier changé.
    const globs = [...model.matchAll(/^- paths: (.+)$/gm)].flatMap(([, line = ""]) => [...line.matchAll(/`([^`]+)`/g)].map(([, glob = ""]) => glob));
    expect(globs.length).toBeGreaterThan(20);
    for (const glob of globs) expect(tracked.some((path) => covers(glob, path)), glob).toBe(true);
  });

  it.each(kept)("a une faute qui casse $id", ({ id }) => {
    expect(sabotages.filter(({ breaks }) => breaks === id).map(({ title }) => title)).not.toEqual([]);
  });

  it("ne garde que des fautes qui s'appliquent encore, chacune sur une vraie promesse", () => {
    const ids = new Set(kept.map(({ id }) => id));
    for (const { list, title, breaks, file, before, after, caughtBy } of sabotages) {
      const label = `${list} : ${title}`;
      expect(ids.has(breaks), `${label} casse ${breaks}, qui n'existe pas`).toBe(true);
      expect(readFileSync(join(root, file), "utf8").split(before).length - 1, `${label} : l'extrait doit être une seule fois dans ${file}`).toBe(1);
      expect(after, label).not.toBe(before);
      expect(before, `${label} : une version citée ferait échouer ce test à chaque mise à jour que propose Dependabot`).not.toMatch(/\d+\.\d+\.\d+|[0-9a-f]{40}/);
      expect(["lint", "types", "e2e"].includes(caughtBy) || existsSync(join(root, caughtBy)), `${label} : ${caughtBy} n'existe pas`).toBe(true);
    }
    expect(new Set(sabotages.map(({ title }) => title)).size).toBe(sabotages.length);
  });
});
