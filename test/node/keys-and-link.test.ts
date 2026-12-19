import { describe, expect, it } from "vitest";
import { buildLink, deriveSecretKeys, LINK_FORMAT, linkFormatOf, newMasterSecret, parseLinkFragment } from "../../src/crypto";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { isSecretId, isToken } from "../../src/shared/protocol";

const MASTER = new Uint8Array(32).map((_, index) => index);

describe("dérivation des clés", () => {
  it("donne toujours les mêmes valeurs pour un même secret maître (vecteur figé)", async () => {
    const keys = await deriveSecretKeys(MASTER);
    // Valeurs figées : si elles changent, les liens déjà envoyés ne s'ouvrent plus.
    expect(keys.id).toMatchInlineSnapshot(`"4DMitiiOCu-ef8XwyqDKQw"`);
    expect(keys.token).toMatchInlineSnapshot(`"ss5XQV5_uAncErrpTEHQY-AweEqH0k8FRn4fra20CqY"`);
    expect(keys.tokenHash).toMatchInlineSnapshot(`"G2-6cYrEdwxx0QzzXa8mxZenLom5T9_oK_ESdJoBIKM"`);
    expect(isSecretId(keys.id)).toBe(true);
    expect(isToken(keys.token)).toBe(true);
    expect(isToken(keys.tokenHash)).toBe(true);
  });

  it("garde le même identifiant avec une phrase de passe, mais change le jeton", async () => {
    const plain = await deriveSecretKeys(MASTER);
    const protectedKeys = await deriveSecretKeys(MASTER, "cheval correct agrafe batterie");
    expect(protectedKeys.id).toBe(plain.id);
    expect(protectedKeys.token).not.toBe(plain.token);
    expect(protectedKeys.tokenHash).not.toBe(plain.tokenHash);
  });

  it("traite une phrase de passe en Unicode composé ou décomposé de la même façon", async () => {
    const composed = await deriveSecretKeys(MASTER, "été");
    const decomposed = await deriveSecretKeys(MASTER, "été");
    expect(decomposed.token).toBe(composed.token);
  });

  it("refuse une phrase de passe vide et un secret maître de mauvaise taille", async () => {
    await expect(deriveSecretKeys(MASTER, "")).rejects.toThrow(RangeError);
    await expect(deriveSecretKeys(new Uint8Array(31))).rejects.toThrow(RangeError);
  });

  it("produit des secrets maîtres différents à chaque appel", () => {
    expect(toBase64Url(newMasterSecret())).not.toBe(toBase64Url(newMasterSecret()));
  });

  it("ne rend pas les clés AES exportables", async () => {
    const keys = await deriveSecretKeys(MASTER);
    expect(keys.textKey.extractable).toBe(false);
    expect(keys.fileKey.extractable).toBe(false);
  });
});

describe("lien", () => {
  it("met le secret maître dans le fragment, avec ou sans phrase de passe", () => {
    const link = buildLink("https://exemple.test", MASTER, false);
    expect(link).toBe(`https://exemple.test/#v1.${toBase64Url(MASTER)}`);
    const parsed = parseLinkFragment(new URL(link).hash);
    expect(parsed?.hasPassphrase).toBe(false);
    expect(parsed && toBase64Url(parsed.master)).toBe(toBase64Url(MASTER));

    const withPassphrase = parseLinkFragment(new URL(buildLink("https://exemple.test", MASTER, true)).hash);
    expect(withPassphrase?.hasPassphrase).toBe(true);
  });

  it.each([
    "",
    "#",
    "#v2.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8",
    "#v1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh",
    "#v1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8.x",
    "#v1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
    "#v1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh9", // bits de fin non nuls : écriture non canonique
  ])("refuse le fragment %j", (fragment) => {
    expect(parseLinkFragment(fragment)).toBeNull();
  });

  it("lit le format annoncé, même dans un lien illisible", () => {
    expect(linkFormatOf(new URL(buildLink("https://exemple.test", MASTER, false)).hash)).toBe(LINK_FORMAT);
    expect(linkFormatOf("#v2.quelque-chose")).toBe(2);
    expect(linkFormatOf("v12.x")).toBe(12);
    expect(linkFormatOf("#AAECAwQ")).toBeNull();
    expect(linkFormatOf("#v.x")).toBeNull();
  });
});

describe("base64url", () => {
  it("fait l'aller-retour sur toutes les longueurs", () => {
    for (let length = 0; length < 70; length++) {
      const bytes = new Uint8Array(length).map((_, index) => (index * 37 + length) & 0xff);
      expect(Array.from(fromBase64Url(toBase64Url(bytes)))).toEqual(Array.from(bytes));
    }
  });

  it.each(["a", "ab=c", "a+b/", "abc$"])("refuse %j", (text) => {
    expect(() => fromBase64Url(text)).toThrow(TypeError);
  });
});
