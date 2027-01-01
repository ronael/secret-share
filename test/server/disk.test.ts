/** Un disque presque plein : plus rien ne s'y dépose, et ce qui attend déjà s'ouvre encore. */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { expect, it, onTestFinished, vi } from "vitest";
import { projectConfig } from "../../src/project/config/index";
import { createFront } from "../../src/server/front";
import { openService } from "../../src/server/service";
import { apiPaths } from "../../src/shared/protocol";
import { createWorker } from "../../src/worker/index";
import { newData, newFile, newToken, visitorOf } from "./support/server";

const GB = 1_000_000_000;

/** Un visiteur du service, sur un disque où il reste ce que dit `disk`. Le service tourne ici même : on ne remplit pas un vrai disque. */
async function visitorWith(disk: { free: number }) {
  const noPages = { fetch: async () => new Response(null, { status: 404 }) };
  const { env, objects } = await openService(newData(), noPages, async () => disk.free);
  const worker = createWorker({ creation: "public", daily: projectConfig.limits.daily });
  const server = createFront((request) => worker.fetch(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext), null);
  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
    objects.close();
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  return visitorOf(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

it("refuse tout dépôt sous un gigaoctet libre, et laisse ouvrir et effacer ce qui attend", async () => {
  const printed = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const disk = { free: GB };
  const visitor = await visitorWith(disk);
  const [text, other, started, file] = [await visitor.createText(), await visitor.createText(), await visitor.startFile(newFile()), await visitor.createFile()];
  expect(printed).not.toHaveBeenCalled();

  disk.free = GB - 1;
  for (const refused of [() => visitor.createText(), () => visitor.startFile(newFile()), () => visitor.createRequest(), () => visitor.sendFile(started)]) {
    await expect(refused()).rejects.toThrow("503");
  }

  const reader = newToken();
  expect((await visitor.read(text, reader))?.equals(text.content)).toBe(true);
  expect((await visitor.confirm(text, reader)).json).toEqual({ erased: true });
  expect((await visitor.read(file, newToken()))?.equals(file.content)).toBe(true);
  expect((await visitor.ask("POST", apiPaths.withdraw, { id: other.id, json: { followToken: other.followToken } })).json).toEqual({ state: "gone", reason: "withdrawn" });
  // Une seule ligne dans les journaux, quel que soit le nombre de refus.
  expect(printed.mock.calls).toEqual([["Il reste moins de 1\u00a0Go sur le disque\u00a0: le service refuse les envois, et rend encore ce qu'il garde."]]);

  // De la place revient : l'envoi commencé reprend où il en était.
  disk.free = GB;
  await visitor.sendFile(started);
});

it("le dit comme un jour trop chargé : les pages savent déjà l'expliquer, et leur voyant s'éteint avant l'envoi", async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  expect((await (await visitorWith({ free: GB })).ask("GET", apiPaths.service)).json).toEqual({ state: "ready" });
  const visitor = await visitorWith({ free: GB - 1 });
  expect((await visitor.ask("GET", apiPaths.service)).json).toEqual({ state: "full" });
  await expect(visitor.createText()).rejects.toThrow('503 {"error":"daily-limit"}');
});
