import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildFollowLink,
  buildLink,
  deriveSecretKeys,
  encryptText,
  isFollowFragment,
  LINK_FORMAT,
  linkFormatOf,
  newFollowToken,
  newMasterSecret,
  newRequest,
  parseFollowFragment,
  parseLinkFragment,
} from "../../src/crypto";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { base64UrlCases } from "../shared/base64url-cases";
import { isSecretId, isToken, newReaderToken, newSecretId } from "../../src/shared/protocol";

const MASTER = new Uint8Array(32).map((_, index) => index);
const ID = "4DMitiiOCu-ef8XwyqDKQw";
const KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

describe("dérivation des clés", () => {
  it("donne toujours les mêmes valeurs pour un même secret maître (vecteur figé)", async () => {
    const keys = await deriveSecretKeys(MASTER);
    // Valeurs figées : si elles changent, les liens déjà envoyés ne s'ouvrent plus.
    expect(keys.token).toBe("ss5XQV5_uAncErrpTEHQY-AweEqH0k8FRn4fra20CqY");
    expect(keys.tokenHash).toBe("G2-6cYrEdwxx0QzzXa8mxZenLom5T9_oK_ESdJoBIKM");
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

  it("ne compte pas les espaces des deux bouts, invisibles dans un champ masqué", async () => {
    const typed = await deriveSecretKeys(MASTER, "cheval agrafe");
    for (const pasted of [" cheval agrafe", "cheval agrafe ", "\tcheval agrafe\n", "cheval agrafe\u00a0"]) {
      expect((await deriveSecretKeys(MASTER, pasted)).token, JSON.stringify(pasted)).toBe(typed.token);
    }
    // Les espaces du milieu, eux, font partie de la phrase.
    expect((await deriveSecretKeys(MASTER, "chevalagrafe")).token).not.toBe(typed.token);
  });

  it("refuse une phrase de passe vide et un secret maître de mauvaise taille", async () => {
    await expect(deriveSecretKeys(MASTER, "")).rejects.toThrow(RangeError);
    await expect(deriveSecretKeys(MASTER, "  \u00a0 ")).rejects.toThrow(RangeError);
    await expect(deriveSecretKeys(new Uint8Array(31))).rejects.toThrow(RangeError);
  });

  it("ne rend pas les clés AES exportables", async () => {
    const keys = await deriveSecretKeys(MASTER);
    expect(keys.textKey.extractable).toBe(false);
    expect(keys.fileKey.extractable).toBe(false);
  });
});

describe("hasard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Ce que rend `crypto.getRandomValues` à partir d'ici, recopié aussitôt : ce que le code en change ensuite se voit. */
  function draws(): string[] {
    const given: string[] = [];
    const draw = crypto.getRandomValues.bind(crypto);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      given.push(toBase64Url(draw(array) as Uint8Array));
      return array;
    });
    return given;
  }

  it.each<[string, number, () => string | Promise<string>]>([
    ["la clé d'un secret", 32, () => toBase64Url(newMasterSecret())],
    ["la clé d'un lien privé", 32, async () => toBase64Url((await newRequest()).ownerKey)],
    ["un jeton de suivi", 32, async () => (await newFollowToken()).token],
    ["un jeton de lecture", 32, newReaderToken],
    ["un identifiant", 16, newSecretId],
    ["l'IV d'un texte", 12, async () => toBase64Url((await encryptText(await deriveSecretKeys(MASTER), "4721")).slice(0, 12))],
  ])("tire %s de crypto.getRandomValues, de nouveau à chaque fois, sans rien y changer (%i octets)", async (_name, size, make) => {
    const given = draws();
    const made = [await make(), await make()];
    expect(made.map((each) => fromBase64Url(each).length)).toEqual([size, size]);
    expect(made[1]).not.toBe(made[0]);
    // Ni octet fixe, ni date, ni UUID, ni valeur calculée à partir d'une autre : ce qui n'est pas au hasard se devine.
    expect(given).toEqual(expect.arrayContaining(made));
  });
});

describe("identifiant", () => {
  it("est tiré au hasard, jamais deux fois le même", () => {
    const drawn = Array.from({ length: 1000 }, newSecretId);
    expect(drawn.every(isSecretId)).toBe(true);
    expect(new Set(drawn).size).toBe(1000);
  });
});

/** Les liens de référence : leur dernière partie est le CRC-24 d'OpenPGP de ce qui précède. */
const PLAIN = `v1.${ID}.${KEY}.VLp_`;
const WITH_PASSPHRASE = `v1.${ID}.${KEY}.p.WFWb`;
/** Le lien de suivi : même forme, un autre début, et un jeton à la place de la clé. */
const FOLLOW = `s1.${ID}.${KEY}.NvLk`;

describe("lien", () => {
  it("met l'identifiant, le secret maître et un contrôle dans le fragment, avec ou sans phrase de passe", () => {
    const link = buildLink("https://exemple.test", { id: ID, master: MASTER, hasPassphrase: false });
    expect(link).toBe(`https://exemple.test/#${PLAIN}`);
    expect(parseLinkFragment(new URL(link).hash)).toEqual({ id: ID, master: MASTER, hasPassphrase: false });

    const withPassphrase = buildLink("https://exemple.test", { id: ID, master: MASTER, hasPassphrase: true });
    expect(withPassphrase).toBe(`https://exemple.test/#${WITH_PASSPHRASE}`);
    expect(parseLinkFragment(new URL(withPassphrase).hash)).toEqual({ id: ID, master: MASTER, hasPassphrase: true });
  });

  it.each([
    [PLAIN, parseLinkFragment],
    [WITH_PASSPHRASE, parseLinkFragment],
    [FOLLOW, parseFollowFragment],
  ])("reconnaît %s abîmé de toutes les façons courantes", (fragment, parse) => {
    const damaged = new Set<string>();
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.";
    for (let index = 0; index < fragment.length; index++) {
      for (const other of alphabet) damaged.add(fragment.slice(0, index) + other + fragment.slice(index + 1)); // un caractère changé
      damaged.add(fragment.slice(0, index) + fragment.slice(index + 1)); // un caractère perdu
      damaged.add(fragment.slice(0, index + 1) + fragment.slice(index)); // un caractère doublé
      damaged.add(fragment.slice(0, index) + fragment.slice(index + 1, index + 2) + fragment.slice(index, index + 1) + fragment.slice(index + 2)); // deux voisins inversés
      damaged.add(fragment.slice(0, index)); // fin coupée
    }
    damaged.add(fragment.toLowerCase());
    damaged.add(fragment.toUpperCase());
    damaged.add(fragment.replace(".p.", ".")); // « .p » perdu, contrôle gardé
    damaged.delete(fragment);
    expect(damaged.size).toBeGreaterThan(4000);
    const accepted = [...damaged].filter((each) => parse(each) !== null);
    expect(accepted).toEqual([]);
  });

  it.each([
    // Dernier caractère hors de [AQgw] : 22 caractères qui ne tiennent pas dans les 16 octets d'un identifiant.
    `v1.${ID.slice(0, -1)}x.${KEY}.A_Lh`,
    // Bits de fin non nuls : une écriture non canonique de M.
    `v1.${ID}.${KEY.slice(0, -1)}9.0vaE`,
  ])("refuse %s malgré un contrôle juste", (fragment) => {
    expect(parseLinkFragment(fragment)).toBeNull();
  });

  it.each(["", "court", `${ID}A`, "../../../api/new/text", undefined])("ne se construit pas avec l'identifiant %j", (id) => {
    expect(() => buildLink("https://exemple.test", { id: id as string, master: MASTER, hasPassphrase: false })).toThrow(RangeError);
  });

  it.each([
    "",
    "#",
    `#v1.${ID}.${KEY}`, // sans contrôle : le format d'avant la première mise en ligne
    `#v1.${ID}.${KEY}.p`,
    `#v2.${ID}.${KEY}.VLp_`,
    `#v1.${KEY}.VLp_`,
    `#v1.${KEY}.${ID}.VLp_`,
    `#v1.${ID}.${KEY}.x.VLp_`,
    `#v1.${ID}.${KEY}=.VLp_`,
    `#v1.${ID}.${KEY}.VLp_=`,
    `#v1.${ID}.${KEY}.VLp`,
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

describe("lien de suivi", () => {
  it("porte l'identifiant et le jeton de suivi dans le fragment", () => {
    const link = buildFollowLink("https://exemple.test", { id: ID, token: KEY });
    expect(link).toBe(`https://exemple.test/#${FOLLOW}`);
    expect(parseFollowFragment(new URL(link).hash)).toEqual({ id: ID, token: KEY });
    for (const [id, token] of [["court", KEY], [ID, "court"], [ID, ""]] as const) {
      expect(() => buildFollowLink("https://exemple.test", { id, token })).toThrow(RangeError);
    }
  });

  it("ne se confond jamais avec le lien du secret, même abîmé", () => {
    for (const fragment of [`#${FOLLOW}`, FOLLOW, `#${FOLLOW.slice(0, 20)}`, "#S1.abc"]) {
      expect(isFollowFragment(fragment), fragment).toBe(true);
      expect(parseLinkFragment(fragment), fragment).toBeNull();
      expect(linkFormatOf(fragment), fragment).toBeNull();
    }
    for (const fragment of ["", "#", `#${PLAIN}`, `#${WITH_PASSPHRASE}`, "#sommaire"]) {
      expect(isFollowFragment(fragment), fragment).toBe(false);
      expect(parseFollowFragment(fragment), fragment).toBeNull();
    }
  });

  it("tire un jeton neuf à chaque secret, dont le serveur ne reçoit que l'empreinte", async () => {
    const [first, second] = [await newFollowToken(), await newFollowToken()];
    expect(isToken(first.token)).toBe(true);
    expect(first.token).not.toBe(second.token);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", fromBase64Url(first.token)));
    expect(first.tokenHash).toBe(toBase64Url(hash));
  });
});

base64UrlCases();
