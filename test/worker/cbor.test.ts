/** La lecture du CBOR, face aux exemples de sa norme (RFC 8949, annexe A). */
import { describe, expect, it } from "vitest";
import { bytesAt, type CborValue, readCbor } from "../../src/dashboard/worker/cbor";

const fromHex = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((byte) => Number.parseInt(byte, 16)));

const READ: Readonly<Record<string, CborValue>> = {
  "00": 0,
  "17": 23,
  "1818": 24,
  "1864": 100,
  "1903e8": 1000,
  "1a000f4240": 1_000_000,
  "20": -1,
  "3863": -100,
  "3903e7": -1000,
  "40": new Uint8Array(),
  "4401020304": new Uint8Array([1, 2, 3, 4]),
  "60": "",
  "6449455446": "IETF",
  "63e6b0b4": "\u6c34",
  "80": [],
  "8301820203820405": [1, [2, 3], [4, 5]],
  "a0": new Map(),
  "a201020304": new Map([[1, 2], [3, 4]]),
  "a26161016162820203": new Map<CborValue, CborValue>([["a", 1], ["b", [2, 3]]]),
};

describe("lecture du CBOR", () => {
  it.each(Object.entries(READ))("lit %s", (hex, value) => {
    expect(readCbor(fromHex(hex))).toEqual(value);
  });

  it("laisse de côté ce qui suit la première valeur", () => {
    expect(readCbor(fromHex("0102"))).toBe(1);
  });

  it.each([
    ["rien", ""],
    ["un nombre coupé", "19 03"],
    ["des octets coupés", "44 010203"],
    ["une liste coupée", "82 01"],
    ["une table sans sa dernière valeur", "a2 0102 03"],
    ["un nombre sur huit octets", "1b 000000e8d4a51000"],
    ["une longueur ouverte", "5f 42 0102 43 030405 ff"],
    ["une étiquette", "c1 1a 514b67b0"],
    ["un nombre à virgule", "f9 3c00"],
    ["vrai", "f5"],
  ])("refuse %s", (_, hex) => {
    expect(() => readCbor(fromHex(hex.replaceAll(" ", "")))).toThrow(TypeError);
  });

  it("ne rend que des octets quand on lui en demande", () => {
    const table = readCbor(fromHex("a3 01 42 0102 61 61 41 03 02 61 62".replaceAll(" ", "")));
    expect(bytesAt(table, 1)).toEqual(new Uint8Array([1, 2]));
    expect(bytesAt(table, "a")).toEqual(new Uint8Array([3]));
    for (const [from, name] of [[table, 2], [table, 3], [[], 0], ["a", "a"]] as const) expect(() => bytesAt(from, name)).toThrow(TypeError);
  });
});
