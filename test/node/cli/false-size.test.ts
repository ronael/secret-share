/** Un fichier qui ment sur sa taille, comme ceux de /proc et de /sys sous Linux. Ailleurs, le test joue le mensonge. */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { texts, typeOn } from "../support/command-line";
import { MemoryRequestServer } from "../support/memory-requests";
import { MemorySecretServer } from "../support/memory-server";

const announced = vi.hoisted(() => ({ size: 0 }));
vi.mock("node:fs/promises", async (original) => {
  const disk = await original<typeof import("node:fs/promises")>();
  return {
    ...disk,
    async open(...args: Parameters<typeof disk.open>) {
      const file = await disk.open(...args);
      const found = await file.stat();
      file.stat = () => Promise.resolve(Object.assign(found, announced)) as never;
      return file;
    },
  };
});

/** Envoie un fichier qui contient ceci, et annonce tant d'octets. */
function send(content: string, size: number) {
  announced.size = size;
  const folder = mkdtempSync(join(tmpdir(), "outil-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const path = join(folder, "etat");
  writeFileSync(path, content);
  return sendPath(path);
}
async function sendPath(path: string) {
  const secrets = new MemorySecretServer();
  const { exit, said } = await typeOn({ secrets, requests: new MemoryRequestServer(secrets) }, ["send", path]);
  return { exit, refused: said === texts.send.notRegular(path) };
}

it("se refuse, et dit comment envoyer son contenu, au lieu de partir vide ou coupé", async () => {
  expect(await send("processor : 0", 0)).toEqual({ exit: 2, refused: true });
  expect(await send("performance", 4096)).toEqual({ exit: 2, refused: true });
  // Coupé d'un seul octet.
  expect(await send("contrat", 8)).toEqual({ exit: 2, refused: true });
  if (!existsSync("/proc/version")) return;
  announced.size = 0;
  expect(await sendPath("/proc/version")).toEqual({ exit: 2, refused: true });
});

it("ne fait pas refuser celui qui dit vrai, même vide", async () => {
  expect(await send("", 0)).toEqual({ exit: 0, refused: false });
  expect(await send("contrat", 7)).toEqual({ exit: 0, refused: false });
});
