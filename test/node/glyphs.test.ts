/**
 * Les tirages du décor. Ils ne chiffrent rien, mais ils viennent de WebCrypto : un modulo
 * nu y ferait sortir certains indices plus souvent que d'autres, ce que CodeQL signale.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { randomIndexes } from "../../src/client/design-system/glyphs";

describe("randomIndexes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejette le tirage qui avantagerait les petits indices", () => {
    // 2^32 laisse 1 en trop quand on divise par 3 : le dernier tirage possible doit repartir.
    const draws = [[0xffff_ffff, 5], [7]];
    vi.spyOn(crypto, "getRandomValues").mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      (array as unknown as Uint32Array).set(draws.shift() ?? []);
      return array;
    });
    expect([...randomIndexes(2, 3)]).toEqual([2, 1]);
  });

  it("reste entre 0 et max, max exclu", () => {
    for (const max of [1, 3, 10, 1000, 0xc000_0000]) {
      expect(randomIndexes(400, max).every((value) => value < max)).toBe(true);
    }
  });
});
