/**
 * Les phrases de passe proposées : lisibles, sans caractère qui se confonde, et tirées sans
 * biais (le tirage lui-même est vérifié avec randomIndexes).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { SUGGESTION_ALPHABET, suggestPassphrase } from "../../src/client/features/create/passphrase";

describe("suggestPassphrase", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("donne trois groupes de quatre caractères, sans majuscule ni caractère ambigu", () => {
    expect(SUGGESTION_ALPHABET).toHaveLength(31);
    expect(SUGGESTION_ALPHABET).not.toMatch(/[01ilo]/);
    for (let round = 0; round < 200; round++) {
      const phrase = suggestPassphrase();
      expect(phrase).toMatch(/^[^-]{4}-[^-]{4}-[^-]{4}$/);
      for (const char of phrase.replaceAll("-", "")) expect(SUGGESTION_ALPHABET).toContain(char);
    }
  });

  it("pioche dans tout l'alphabet, dans l'ordre des tirages", () => {
    const draws = Array.from({ length: 12 }, (_, index) => index * 2);
    vi.spyOn(crypto, "getRandomValues").mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      (array as unknown as Uint32Array).set(draws);
      return array;
    });
    const letters = draws.map((index) => SUGGESTION_ALPHABET.charAt(index)).join("");
    expect(suggestPassphrase()).toBe(`${letters.slice(0, 4)}-${letters.slice(4, 8)}-${letters.slice(8)}`);
  });

  it("garde près de 60 bits", () => {
    expect(12 * Math.log2(SUGGESTION_ALPHABET.length)).toBeGreaterThan(59);
  });
});
