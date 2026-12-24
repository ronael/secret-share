/**
 * Les cas de base64url, joués sous Node (sans les fonctions natives) et dans le runtime de
 * Cloudflare (avec) : les deux chemins doivent accepter et refuser exactement les mêmes écritures.
 */
import { describe, expect, it } from "vitest";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";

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
  });
}
