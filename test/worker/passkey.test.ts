/**
 * La vérification d'une passkey, écrite ici plutôt que prise à une bibliothèque : elle doit donc
 * rendre le même verdict que la norme sur ses exemples officiels, et refuser une à une les demandes
 * qui ne tiennent pas.
 */
import { describe, expect, it } from "vitest";
import { createdPasskey, isSignedBy, type Passkey, type Place, rawEcdsaSignature, signedChallenge } from "../../src/dashboard/worker/passkey";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { derSignature, type Lies, SoftPasskey } from "./soft-passkey";
import { CROSS_ORIGIN, LONG_ID, NOT_RECOGNIZED, type OfficialExample, RECOGNIZED, RSA, TOP_ORIGIN, TPM } from "./webauthn-examples";

const PLACE: Place = { rpId: "example.org", origin: "https://example.org" };
/** Faits sur la page elle-même, et dans le cadre d'un autre site. */
const ON_PAGE = [RECOGNIZED, TPM, LONG_ID, NOT_RECOGNIZED, RSA];
const IN_FRAME = [CROSS_ORIGIN, TOP_ORIGIN];
const CHALLENGE = toBase64Url(new Uint8Array(32).fill(7));

const signedOf = ({ passkey: { id }, signed }: OfficialExample) => decoded({ id, ...signed });
const createdOf = ({ created }: OfficialExample) => decoded(created);

/** Ces octets, avec un seul bit changé. */
function flipped(bytes: Uint8Array<ArrayBuffer>, at: number): Uint8Array<ArrayBuffer> {
  const changed = bytes.slice();
  changed[at] = (changed[at] ?? 0) ^ 1;
  return changed;
}

describe("exemples officiels de la norme WebAuthn", () => {
  it.each([...ON_PAGE, ...IN_FRAME])("reconnaît la signature, et aucune autre : $title", async (example) => {
    const [passkey, signed] = [example.passkey, signedOf(example)];
    expect(await isSignedBy(passkey, signed)).toBe(true);
    for (const part of ["authenticatorData", "clientData", "signature"] as const) {
      const changed = { ...signed, [part]: flipped(signed[part], signed[part].byteLength - 1) };
      expect(await isSignedBy(passkey, changed), part).toBe(false);
      expect(await signedChallenge(changed, passkey, PLACE), part).toBeNull();
    }
    const { passkey: other } = example === TPM ? RECOGNIZED : TPM;
    expect(await isSignedBy(other, signed)).toBe(false);
  });

  it.each(ON_PAGE)("lit la passkey créée, puis le défi qu'elle signe : $title", async (example) => {
    expect(await createdPasskey(createdOf(example), PLACE)).toEqual({ passkey: example.passkey, challenge: example.created.challenge });
    expect(await signedChallenge(signedOf(example), example.passkey, PLACE)).toBe(example.signed.challenge);
  });

  it.each(IN_FRAME)("refuse un échange juste, mais fait dans le cadre d'un autre site : $title", async (example) => {
    expect(await createdPasskey(createdOf(example), PLACE)).toBeNull();
    expect(await signedChallenge(signedOf(example), example.passkey, PLACE)).toBeNull();
  });

  it("refuse les mêmes échanges pour un autre domaine, ou une autre origine", async () => {
    const [signed, passkey, created] = [signedOf(RECOGNIZED), RECOGNIZED.passkey, createdOf(RECOGNIZED)];
    for (const place of [
      { ...PLACE, rpId: "example.com" },
      { ...PLACE, origin: "https://www.example.org" },
      { ...PLACE, origin: "http://example.org" },
    ]) {
      expect(await signedChallenge(signed, passkey, place), place.origin).toBeNull();
      expect(await createdPasskey(created, place), place.origin).toBeNull();
    }
  });
});

describe("échange qui ne tient pas", () => {
  const LIES: Readonly<Record<string, Lies>> = {
    "personne n'était là": { flags: 0b0101_1100 },
    "synchronisée sans pouvoir l'être": { flags: 0b0101_0101 },
    "une réponse coupée": { cutAt: 36 },
    "un autre domaine": { rpId: "example.com" },
    "une autre page": { client: { origin: "https://example.com" } },
    "la même page, sur un autre port": { client: { origin: "https://example.org:8443" } },
    "un site dont l'adresse commence comme la nôtre": { client: { origin: "https://example.org.example.com" } },
    "dans un cadre": { client: { crossOrigin: true } },
    "dans le cadre d'un site nommé": { client: { topOrigin: "https://example.com" } },
    "sans défi": { client: { challenge: undefined } },
    "un défi qui n'est pas un texte": { client: { challenge: 7 } },
  };

  it.each(Object.entries({
    "un téléphone, qui a reconnu un visage": 0b0101_1101,
    "un gestionnaire de mots de passe déjà déverrouillé, qui n'a rien redemandé": 0b0101_1001,
    "un trousseau qui n'a encore rien synchronisé": 0b0100_1101,
    "un appareil qui garde sa passkey pour lui": 0b0100_0101,
  }))("accepte ce que rend %s", async (_, flags) => {
    const soft = await SoftPasskey.make();
    const created = await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE, { flags })), PLACE);
    expect(created).toMatchObject({ challenge: CHALLENGE, passkey: { id: soft.id, algorithm: -7 } });
    const signed = decoded(await soft.sign(CHALLENGE, PLACE, { flags: flags ^ 0b0100_0000 }));
    expect(await signedChallenge(signed, created?.passkey as Passkey, PLACE)).toBe(CHALLENGE);
  });

  it.each(Object.entries(LIES))("refuse de créer et d'entrer : %s", async (_, lies) => {
    const soft = await SoftPasskey.make();
    const passkey = (await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE)), PLACE))?.passkey as Passkey;
    expect(await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE, lies)), PLACE)).toBeNull();
    expect(await signedChallenge(decoded(await soft.sign(CHALLENGE, PLACE, lies)), passkey, PLACE)).toBeNull();
  });

  it("ne prend pas une création pour une connexion, ni l'inverse", async () => {
    const soft = await SoftPasskey.make();
    const passkey = (await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE)), PLACE))?.passkey as Passkey;
    expect(await signedChallenge(decoded(await soft.sign(CHALLENGE, PLACE, { client: { type: "webauthn.create" } })), passkey, PLACE)).toBeNull();
    expect(await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE, { client: { type: "webauthn.get" } })), PLACE)).toBeNull();
    // Une connexion ne décrit aucune passkey créée, même si la page prétend le contraire.
    expect(await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE, { flags: 0b0001_1101 })), PLACE)).toBeNull();
  });

  it("refuse une passkey dont elle ne saurait pas se servir", async () => {
    const soft = await SoftPasskey.make();
    const key = await soft.key();
    const unusable: Readonly<Record<string, Lies>> = {
      "sans clé": { key: new Uint8Array() },
      "une clé qui n'est pas une table": { key: new Uint8Array([0x80]) },
      "une clé coupée": { key: key.slice(0, -1) },
      "une autre signature": { key: key.with(4, 0x27) },
      "un nombre sous un autre nom": { key: key.with(43, 0x23) },
      "un nombre hors de la courbe": { key: flipped(key, key.byteLength - 1) },
      "un identifiant coupé": { cutAt: 60 },
      "rien après les drapeaux": { cutAt: 37 },
    };
    expect(await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE, { key })), PLACE)).not.toBeNull();
    for (const [lie, lies] of Object.entries(unusable)) expect(await createdPasskey(decoded(await soft.create(CHALLENGE, PLACE, lies)), PLACE), lie).toBeNull();
  });

  it("refuse une description illisible, sans se plaindre", async () => {
    const { attestation, clientData } = decoded(await (await SoftPasskey.make()).create(CHALLENGE, PLACE));
    for (const changed of [new Uint8Array(), attestation.slice(0, -1), new Uint8Array([0xa0]), new Uint8Array([0x80]), new Uint8Array(100_000).fill(0x81)]) {
      expect(await createdPasskey({ attestation: changed, clientData }, PLACE), String(changed.subarray(0, 4))).toBeNull();
    }
  });

  it("refuse un identifiant vide, ou plus long que ne le permet la norme", async () => {
    const accepted = async (idSize: number) => (await createdPasskey(decoded(await (await SoftPasskey.make(idSize)).create(CHALLENGE, PLACE)), PLACE)) !== null;
    expect([await accepted(0), await accepted(1), await accepted(1023), await accepted(1024)]).toEqual([false, true, true, false]);
  });

  it("refuse ce qui n'est pas du JSON, sans se plaindre", async () => {
    const created = decoded(await (await SoftPasskey.make()).create(CHALLENGE, PLACE));
    for (const clientData of [new Uint8Array(), new Uint8Array([0xff]), new TextEncoder().encode("null"), new TextEncoder().encode("{")]) {
      expect(await createdPasskey({ ...created, clientData }, PLACE)).toBeNull();
    }
  });
});

describe("signature ES256", () => {
  const number = (first: number) => new Uint8Array(32).fill(1).with(0, first);
  const signature = (r: Uint8Array, s: Uint8Array) => new Uint8Array([...r, ...s]);

  it("remet ses deux nombres sur 32 octets chacun, quelle que soit leur taille en DER", () => {
    for (const [r, s] of [
      [number(0x7f), number(0x01)],
      // Un premier bit à 1 demande un zéro devant ; un nombre court perd les siens.
      [number(0xff), number(0x80)],
      [number(0x00), new Uint8Array(32).with(31, 5)],
      [new Uint8Array(32).with(31, 0x80), number(0xff)],
    ] as const) {
      const raw = signature(r, s);
      expect(rawEcdsaSignature(derSignature(raw))).toEqual(raw);
    }
  });

  it("ne compte pas les zéros inutiles, que laissent des gestionnaires de mots de passe", () => {
    const [r, s] = [number(0x00), number(0x7f)];
    for (const extra of [[], [0], [0, 0, 0]]) {
      const written = [0x02, 32 + extra.length, ...extra, ...r, 0x02, 32, ...s];
      expect(rawEcdsaSignature(new Uint8Array([0x30, written.length, ...written])), `${extra.length} de plus`).toEqual(signature(r, s));
    }
  });

  it("n'ouvre rien avec une signature nulle", async () => {
    const [passkey, signed] = [RECOGNIZED.passkey, signedOf(RECOGNIZED)];
    for (const nothing of [[0x30, 0x06, 0x02, 0x01, 0x00, 0x02, 0x01, 0x00], [0x30, 0x04, 0x02, 0x00, 0x02, 0x00]]) {
      expect(await isSignedBy(passkey, { ...signed, signature: new Uint8Array(nothing) })).toBe(false);
    }
  });

  it("refuse toute autre écriture", () => {
    const valid = derSignature(signature(number(0x7f), number(0x01)));
    const forms = {
      vide: [],
      "autre type": valid.with(0, 0x31),
      "longueur fausse": valid.with(1, 0x45),
      "octet de trop": [...valid, 0],
      coupée: valid.slice(0, -1),
      "nombre d'un autre type": valid.with(2, 0x03),
      "nombre trop grand": [0x30, 0x26, 0x02, 0x21, ...new Uint8Array(33).fill(1), 0x02, 0x01, 0x01],
      "un seul nombre": [0x30, 0x03, 0x02, 0x01, 0x01],
      "un reste après les nombres": [0x30, 0x07, 0x02, 0x01, 0x01, 0x02, 0x01, 0x01, 0x00],
      "nombre plus court qu'annoncé": [0x30, 0x06, 0x02, 0x01, 0x01, 0x02, 0x02, 0x01],
    };
    for (const [form, bytes] of Object.entries(forms)) expect(rawEcdsaSignature(new Uint8Array(bytes)), form).toBeNull();
  });
});

/** Ce que la page envoie, une fois ses champs décodés par le Worker. */
function decoded<T extends object>(sent: T) {
  const fields = Object.entries<string>(sent as Record<string, string>).map(([name, value]) => [name, name === "id" ? value : fromBase64Url(value)]);
  return Object.fromEntries(fields) as { [Name in keyof T]: Name extends "id" ? string : Uint8Array<ArrayBuffer> };
}
