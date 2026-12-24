/** La sortie standard envoyée dans un fichier, « > contrat.pdf ». Le disque est joué par le test. */
import { expect, it, vi } from "vitest";
import { NodeTerminal } from "../../../src/cli/adapters/node-terminal";

/** Ce qu'on demande au disque, dans l'ordre. */
const disk = vi.hoisted((): string[] => []);
vi.mock("node:fs", async (original) => ({
  ...(await original<typeof import("node:fs")>()),
  fstatSync: () => ({ isFile: () => true }),
  writeFileSync: (_output: number, content: Uint8Array) => disk.push(`écrire ${Buffer.from(content).toString()}`),
  fsyncSync: (output: number) => disk.push(`finir d'écrire la sortie ${output}`),
}));

it("un fichier reçu n'est rendu qu'une fois sur le disque : le serveur efface ensuite sa copie", async () => {
  const terminal = new NodeTerminal({ signal: new AbortController().signal, interrupt: () => {} });
  await terminal.result(new Blob(["reçu"]));
  expect(disk).toEqual(["écrire reçu", "finir d'écrire la sortie 1"]);
});
