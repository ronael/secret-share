/**
 * Les cas de base64url, joués sous Node (sans les fonctions natives) et dans le runtime de
 * Cloudflare (avec) : les deux chemins doivent accepter et refuser exactement les mêmes écritures.
 */
import { describe, expect, inject, it } from "vitest";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { damagedText } from "./damage";
import { eachSeed, UNHURRIED } from "./dice";

export function base64UrlCases(): void {
  describe("base64url", () => {
    it("fait l'aller-retour sur toutes les longueurs", () => {
      for (let length = 0; length < 70; length++) {
        const bytes = new Uint8Array(length).map((_, index) => (index * 37 + length) & 0xff);
        const text = toBase64Url(bytes);
        expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
        expect(Array.from(fromBase64Url(text))).toEqual(Array.from(bytes));
      }
    });

    it("écrit les octets comme la RFC 4648, sans remplissage", () => {
      expect(toBase64Url(new Uint8Array([0xfb, 0xff, 0xbf]))).toBe("-_-_");
      expect(toBase64Url(new Uint8Array([0, 1]))).toBe("AAE");
    });

    // « AB » et « AAF » décodent, mais leurs bits de reste ne sont pas nuls : l'écriture
    // canonique de ces octets est « AA » et « AAE ».
    it.each(["a", "ab=c", "AA==", "a+b/", "abc$", " AAAA", "AA\nAA", "AB", "AAF"])("refuse %j", (text) => {
      expect(() => fromBase64Url(text)).toThrow(TypeError);
    });

    it("n'accepte un texte abîmé au hasard que s'il est l'écriture exacte d'autres octets", UNHURRIED, async () => {
      await eachSeed(inject("seed"), 10 * inject("draws"), (dice) => {
        const text = damagedText(dice, toBase64Url(dice.bytes(dice.below(80))));
        expect(rewritten(text), JSON.stringify(text.slice(0, 200))).toBe(isCanonical(text) ? text : null);
      });
    });
  });
}

/** Ce texte, décodé puis réécrit ; null s'il est refusé comme il faut. */
function rewritten(text: string): string | null {
  try {
    return toBase64Url(fromBase64Url(text));
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

/** La règle, sans passer par le code : l'alphabet, puis des bits de reste nuls, donc un dernier caractère parmi quelques-uns. */
export function isCanonical(text: string): boolean {
  if (!/^[\w-]*$/.test(text)) return false;
  return [true, false, /[AQgw]$/.test(text), /[AEIMQUYcgkosw048]$/.test(text)][text.length % 4] ?? false;
}
