import { describe, expect, it } from "vitest";
import { buildLink, deriveSecretKeys, LINK_FORMAT, linkFormatOf, newMasterSecret, parseLinkFragment } from "../../src/crypto";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { isSecretId, isToken, newSecretId } from "../../src/shared/protocol";

const MASTER = new Uint8Array(32).map((_, index) => index);
const ID = "4DMitiiOCu-ef8XwyqDKQw";
const KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

describe("dérivation des clés", () => {
  it("donne toujours les mêmes valeurs pour un même secret maître (vecteur figé)", async () => {
    const keys = await deriveSecretKeys(MASTER);
    // Valeurs figées : si elles changent, les liens déjà envoyés ne s'ouvrent plus.
    expect(keys.token).toMatchInlineSnapshot(`"ss5XQV5_uAncErrpTEHQY-AweEqH0k8FRn4fra20CqY"`);
    expect(keys.tokenHash).toMatchInlineSnapshot(`"G2-6cYrEdwxx0QzzXa8mxZenLom5T9_oK_ESdJoBIKM"`);
    expect(isToken(keys.token)).toBe(true);
    expect(isToken(keys.tokenHash)).toBe(true);
  });

  it("change le jeton avec une phrase de passe", async () => {
    const plain = await deriveSecretKeys(MASTER);
    const protectedKeys = await deriveSecretKeys(MASTER, "cheval correct agrafe batterie");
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

describe("identifiant", () => {
  it("est tiré au hasard, jamais deux fois le même", () => {
    const drawn = Array.from({ length: 1000 }, newSecretId);
    expect(drawn.every(isSecretId)).toBe(true);
    expect(new Set(drawn).size).toBe(1000);
  });
});

describe("lien", () => {
  it("met l'identifiant et le secret maître dans le fragment, avec ou sans phrase de passe", () => {
    const link = buildLink("https://exemple.test", { id: ID, master: MASTER, hasPassphrase: false });
    expect(link).toBe(`https://exemple.test/#v1.${ID}.${KEY}`);
    expect(parseLinkFragment(new URL(link).hash)).toEqual({ id: ID, master: MASTER, hasPassphrase: false });

    const withPassphrase = buildLink("https://exemple.test", { id: ID, master: MASTER, hasPassphrase: true });
    expect(withPassphrase).toBe(`${link}.p`);
    expect(parseLinkFragment(new URL(withPassphrase).hash)).toEqual({ id: ID, master: MASTER, hasPassphrase: true });
  });

  it.each(["", "court", `${ID}A`, "../../../api/new/text", undefined])("ne se construit pas avec l'identifiant %j", (id) => {
    expect(() => buildLink("https://exemple.test", { id: id as string, master: MASTER, hasPassphrase: false })).toThrow(RangeError);
  });

  it.each([
    "",
    "#",
    `#v2.${ID}.${KEY}`,
    `#v1.${KEY}`,
    `#v1.${KEY}.${ID}`,
    `#v1.${ID.slice(1)}.${KEY}`,
    `#v1.${ID}.${KEY.slice(1)}`,
    `#v1.${ID}.${KEY}.x`,
    `#v1.${ID}.${KEY}=`,
    `#v1.${ID}.${KEY.slice(0, -1)}9`, // bits de fin non nuls : écriture non canonique
  ])("refuse le fragment %j", (fragment) => {
    expect(parseLinkFragment(fragment)).toBeNull();
  });

  it("lit le format annoncé, même dans un lien illisible", () => {
    expect(linkFormatOf(`#v1.${ID}.${KEY}`)).toBe(LINK_FORMAT);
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
