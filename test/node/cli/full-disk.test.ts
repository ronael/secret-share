/** Un disque plein à ras bord, joué par le test : il n'accepte même plus un fichier vide. */
import { tmpdir } from "node:os";
import { expect, it, vi } from "vitest";
import { NodeFiles } from "../../../src/cli/adapters/node-files";

vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  writeFile: () => Promise.reject(Object.assign(new Error("plus de place"), { code: "ENOSPC" })),
}));

it("se dit plein, et non interdit", async () => {
  expect(await new NodeFiles().noRoom(tmpdir(), 1)).toBe("full");
});
