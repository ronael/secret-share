/** La place que le navigateur donne aux Blobs : ce qu'on y range se relit, ou n'est pas dit gardé. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasRoomFor, keepInBlob, NoRoomError } from "../../src/shared/blob-room";
import { smallBlobRoom } from "./support/small-blob-room";

const MIO = 1024 * 1024;
afterEach(() => void vi.unstubAllGlobals());

describe("la place des Blobs", () => {
  it("garde les octets tels quels quand elle suffit", async () => {
    smallBlobRoom(10);
    const kept = await keepInBlob([new Uint8Array([1, 2, 3]), new Uint8Array([4])]);
    expect([...new Uint8Array(await kept.arrayBuffer())]).toEqual([1, 2, 3, 4]);
    // Un fichier vide tient toujours.
    expect((await keepInBlob([])).size).toBe(0);
  });

  it("refuse ce qui ne se relirait pas, même si le navigateur n'a rien signalé", async () => {
    smallBlobRoom(3);
    await expect(keepInBlob([new Uint8Array(4)])).rejects.toBeInstanceOf(NoRoomError);
  });

  it("reprend celle d'un fichier dont plus rien ne se sert", async () => {
    smallBlobRoom(10);
    const before = await keepInBlob([new Uint8Array(8)]).then(({ size }) => size);
    expect(before).toBe(8);
    expect((await keepInBlob([new Uint8Array(8)])).size).toBe(8);
  });

  it.each([
    [0, true],
    [1, true],
    [8 * MIO, true],
    [20 * MIO, true],
    [20 * MIO + 1, false],
    [100 * MIO, false],
  ])("dit si un fichier de %i octets tiendrait dans 20 Mio, autant de fois qu'on le demande", async (bytes, enough) => {
    smallBlobRoom(20 * MIO);
    for (let time = 0; time < 3; time++) expect(await hasRoomFor(bytes)).toBe(enough);
  });
});
