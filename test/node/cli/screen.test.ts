/** Ce qui arrive à l'écran de la personne : à lire, jamais à exécuter. Le terminal est joué par le test. */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { NodeFiles } from "../../../src/cli/adapters/node-files";
import { NodeTerminal } from "../../../src/cli/adapters/node-terminal";

vi.mock("node:tty", async (original) => ({ ...(await original<typeof import("node:tty")>()), isatty: () => true }));
/** Un système peut ne pas savoir dire ce qu'est une sortie : cela n'empêche pas d'y écrire. */
const unknown = () => {
  throw Object.assign(new Error("sortie inconnue"), { code: "EISDIR" });
};
vi.mock("node:fs", async (original) => ({ ...(await original<typeof import("node:fs")>()), fstatSync: () => unknown() }));
afterEach(() => void vi.restoreAllMocks());

/** Efface l'écran, puis renverse le sens de lecture. */
const ACTING = "a\u001b[2J\u202eb";
const READABLE = "a\\x1b[2J\\u202eb";

it("un nom venu du disque ou de la ligne de commande s'y lit, sans agir dessus", async () => {
  const screen: string[] = [];
  const write = (text: string | Uint8Array, done?: unknown) => {
    screen.push(String(text));
    if (typeof done === "function") done();
    return true;
  };
  vi.spyOn(process.stdout, "write").mockImplementation(write);
  vi.spyOn(process.stderr, "write").mockImplementation(write);
  const terminal = new NodeTerminal({ signal: new AbortController().signal, interrupt: () => {} });
  terminal.say(ACTING);
  await terminal.result(`${ACTING}\n`);
  expect(screen).toEqual([`${READABLE}\n`, `${READABLE}\n`]);
});

it("un texte reçu aussi, même quand on donne le terminal comme fichier : « -o /dev/stdout »", async () => {
  const folder = mkdtempSync(join(tmpdir(), "outil-"));
  const path = join(folder, "terminal");
  await new NodeFiles().save(path, new Blob([ACTING]), true);
  const shown = readFileSync(path, "utf8");
  rmSync(folder, { recursive: true });
  expect(shown).toBe(READABLE);
});
