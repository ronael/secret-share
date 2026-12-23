/**
 * Des entrées valides, abîmées au hasard : un lien, un texte ou un fichier chiffré, une demande et
 * sa réponse. Aucune ne passe pour intacte, et aucune ne fait autre chose que d'être refusée.
 */
import { describe, expect, inject, it } from "vitest";
import {
  acceptInvitation,
  buildFollowLink,
  buildLink,
  buildOwnerLink,
  buildRequestLink,
  CryptoError,
  decryptText,
  deriveSecretKeys,
  encryptText,
  FileDecryptor,
  FileEncryptor,
  newMasterSecret,
  newRequest,
  openAnswer,
  openKeyring,
  parseFollowFragment,
  parseLinkFragment,
  parseOwnerFragment,
  parseRequestFragment,
  sealAnswer,
  type SecretKeys,
} from "../../src/crypto";
import { recordNonce } from "../../src/crypto/file";
import { hpkeSeal } from "../../src/crypto/hpke";
import { linkFragment } from "../../src/crypto/link";
import { sealBytes } from "../../src/crypto/sealed-bytes";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { ENCRYPTED_RECORD_BYTES, TEXT_PADDED_BYTES } from "../../src/shared/layout";
import { damagedBytes, damagedText, joined } from "../shared/damage";
import { type Dice, eachSeed, UNHURRIED } from "../shared/dice";

const SEED = inject("seed");
const ROUNDS = inject("draws");
const RECORD = projectConfig.crypto.recordBytes;

const utf8 = (text: string) => new TextEncoder().encode(text);

/** Ce que rend cette lecture ; null si elle est refusée comme il faut. Toute autre erreur est un défaut. */
async function read<T>(reading: Promise<T>): Promise<T | null> {
  try {
    return await reading;
  } catch (error) {
    if (error instanceof CryptoError && error.code === "corrupt") return null;
    throw error;
  }
}

/** Reçu par petits bouts, comme du réseau. */
async function decryptFile(dice: Dice, keys: SecretKeys, data: Uint8Array) {
  const decryptor = new FileDecryptor(keys);
  for (let start = 0; start < data.length; ) {
    const end = start + 1 + dice.below(100_000);
    await decryptor.push(data.subarray(start, end));
    start = end;
  }
  return decryptor.finish();
}

describe("liens abîmés au hasard", () => {
  const origin = "https://exemple.test";
  const readers = { v1: parseLinkFragment, s1: parseFollowFragment, d1: parseRequestFragment, r1: parseOwnerFragment } as const;

  /** Un lien de chaque sorte, tiré au hasard, et ce qu'il doit redonner. */
  function links(dice: Dice) {
    const id = toBase64Url(dice.bytes(16));
    const key = dice.bytes(32);
    const secret = { id, master: key, hasPassphrase: dice.oneIn(2) };
    return [
      { kind: "v1", url: buildLink(origin, secret), content: secret },
      { kind: "s1", url: buildFollowLink(origin, { id, token: toBase64Url(key) }), content: { id, token: toBase64Url(key) } },
      { kind: "d1", url: buildRequestLink(origin, { id, key }), content: { id, key } },
      { kind: "r1", url: buildOwnerLink(origin, { id, key }), content: { id, key } },
    ] as const;
  }

  // Un lien abîmé sur seize millions tomberait par chance sur les bons caractères de contrôle : ce ne serait pas un défaut.
  it("se refusent toujours, et aucun lecteur ne prend un lien pour celui d'un autre", UNHURRIED, async () => {
    await eachSeed(SEED, 10 * ROUNDS, (dice) => {
      for (const { kind, url, content } of links(dice)) {
        const fragment = new URL(url).hash;
        const damaged = damagedText(dice, fragment);
        // Le « # » s'oublie sans rien changer.
        const harmless = damaged === fragment.slice(1);
        for (const [reader, parse] of Object.entries(readers)) {
          expect(parse(fragment), fragment).toEqual(reader === kind ? content : null);
          expect(parse(damaged), JSON.stringify(damaged.slice(0, 200))).toEqual(reader === kind && harmless ? content : null);
        }
      }
    });
  });
});

describe("contenus chiffrés abîmés au hasard", () => {
  it("ne rendent jamais un texte : refusés, quel que soit l'octet touché", UNHURRIED, async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const sealed = await encryptText(keys, "à ne pas modifier");
    await eachSeed(SEED, 2 * ROUNDS, async (dice) => {
      expect(await read(decryptText(keys, damagedBytes(dice, sealed)))).toBeNull();
    });
  });

  it("ne rendent jamais un fichier : ni un bloc changé, ni des blocs déplacés, perdus ou répétés", UNHURRIED, async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const file = new Blob([new Uint8Array(3 * RECORD)]);
    const encryptor = new FileEncryptor(keys, file, { name: "photos.zip", type: "", size: file.size });
    const sealed = await encryptor.encryptPart(1);
    await eachSeed(SEED, ROUNDS, async (dice) => {
      expect((await read(decryptFile(dice, keys, sealed)))?.header.size).toBe(file.size);
      const unit = dice.pick([1, ENCRYPTED_RECORD_BYTES]);
      expect(await read(decryptFile(dice, keys, damagedBytes(dice, sealed, unit)))).toBeNull();
    });
  });
});

/** L'expéditeur chiffre ce qu'il veut avec la bonne clé : le contenu lui-même peut être faux. */
describe("contenus mal faits, chiffrés dans les règles", () => {
  it("rendent d'un texte exactement les octets annoncés, ou rien", UNHURRIED, async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    await eachSeed(SEED, 2 * ROUNDS, async (dice) => {
      const content = utf8(damagedText(dice, "\uFEFFClé 🔑 — « ça marche » \u0000 fin")).subarray(0, TEXT_PADDED_BYTES - 4);
      const framed = new Uint8Array(TEXT_PADDED_BYTES);
      framed.set(content, 4);
      new DataView(framed.buffer).setUint32(0, content.length);
      const wrong = dice.oneIn(3) ? framed : damagedBytes(dice, framed.subarray(0, 4 + content.length));
      framed.set(wrong.subarray(0, framed.length));
      const length = new DataView(framed.buffer).getUint32(0);
      const expected = length > framed.length - 4 ? null : textOf(framed.subarray(4, 4 + length));
      expect(await read(decryptText(keys, await sealBytes(keys.textKey, utf8("secret-share/v1/text"), framed)))).toBe(expected);
    });
  });

  it("rendent d'un fichier exactement les octets annoncés, sous un nom sans piège, ou rien", UNHURRIED, async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    await eachSeed(SEED, 2 * ROUNDS, async (dice) => {
      const size = dice.below(2 * RECORD);
      const right = { name: "rapport\u202Efdp.exe", type: "application/pdf", size };
      const header = dice.oneIn(4) ? String(JSON.stringify(strangeHeader(dice, right))) : damagedText(dice, JSON.stringify(right));
      const stream = framedFile(dice, utf8(header).subarray(0, RECORD), size);
      const received = await read(decryptFile(dice, keys, await sealRecords(keys, stream)));
      const content = received === null ? null : new Uint8Array(await received.blob.arrayBuffer());
      const expected = announcedContent(stream);
      expect(content?.length, header.slice(0, 200)).toBe(expected?.length);
      expect(Buffer.compare(content ?? new Uint8Array(), expected ?? new Uint8Array())).toBe(0);
      expect(received?.header.name ?? "").not.toMatch(/[\p{Cc}\u200b\u202a-\u202e\u2066-\u2069\ufeff]/u);
    });
  });
});

/** Le texte que forment ces octets ; null si ce n'est pas de l'UTF-8. */
function textOf(bytes: Uint8Array): string | null {
  const text = Buffer.from(bytes).toString();
  return Buffer.from(text).equals(bytes) ? text : null;
}

/** Un en-tête bien écrit, mais dont un champ n'est pas ce qu'on attend. */
function strangeHeader(dice: Dice, right: { readonly name: string; readonly type: string; readonly size: number }): unknown {
  const strange = dice.pick<unknown>([null, -1, 0.5, 1e300, 0, right.size + 1, "", "10", [], {}, true, undefined]);
  return dice.oneIn(5) ? strange : { ...right, [dice.pick(Object.keys(right))]: strange };
}

/** Le flux en clair d'un fichier : la longueur de l'en-tête, quelquefois fausse, l'en-tête, le contenu, puis des zéros. */
function framedFile(dice: Dice, header: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
  const stream = new Uint8Array(Math.ceil((4 + header.length + size) / RECORD) * RECORD);
  new DataView(stream.buffer).setUint32(0, dice.oneIn(8) ? dice.pick([dice.below(8192), 2 ** 32 - 1]) : header.length);
  stream.set(header, 4);
  stream.set(new Uint8Array(size).map((_, index) => index % 251), 4 + header.length);
  return stream;
}

/** Ce que docs/format.fr.md demande de lire dans ce flux ; null s'il faut le refuser. */
function announcedContent(stream: Uint8Array<ArrayBuffer>): Uint8Array | null {
  const start = 4 + new DataView(stream.buffer).getUint32(0);
  const header = start > 4 + 4096 ? null : textOf(stream.subarray(4, start));
  try {
    const { name, type, size } = JSON.parse(header ?? "") as Record<string, unknown>;
    const right = typeof name === "string" && typeof type === "string" && Number.isSafeInteger(size) && Number(size) >= 0;
    return right && Math.ceil((start + Number(size)) / RECORD) * RECORD === stream.length ? stream.subarray(start, start + Number(size)) : null;
  } catch {
    return null;
  }
}

/** Chiffre ce flux bloc par bloc, comme `FileEncryptor`, sans rien vérifier. */
async function sealRecords(keys: SecretKeys, stream: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const last = stream.length / RECORD - 1;
  const records: Uint8Array[] = [];
  for (let index = 0; index <= last; index++) {
    const parameters = { name: "AES-GCM", iv: recordNonce(index, index === last), additionalData: utf8("secret-share/v1/file") };
    records.push(new Uint8Array(await crypto.subtle.encrypt(parameters, keys.fileKey, stream.subarray(index * RECORD, (index + 1) * RECORD))));
  }
  return joined(records);
}

describe("demande abîmée au hasard", () => {
  it("ne donne ni clé, ni trousseau, ni réponse : un octet ou un caractère changé suffit", UNHURRIED, async () => {
    const { requestKey, ownerKey, sealed } = await newRequest();
    const id = toBase64Url(newMasterSecret().slice(16));
    const secret = { id, master: newMasterSecret(), hasPassphrase: false };
    const answer = await sealAnswer({ id, key: requestKey }, await acceptInvitation(requestKey, sealed.invitation), secret);
    const keyring = await openKeyring(ownerKey, sealed.keyring);
    const damaged = (dice: Dice, encoded: string) => (dice.oneIn(2) ? damagedText(dice, encoded) : toBase64Url(damagedBytes(dice, Buffer.from(encoded, "base64url"))));
    await eachSeed(SEED, ROUNDS, async (dice) => {
      expect(await read(acceptInvitation(requestKey, damaged(dice, sealed.invitation)))).toBeNull();
      expect(await read(openKeyring(ownerKey, damaged(dice, sealed.keyring)))).toBeNull();
      expect(await read(openAnswer(id, keyring, damaged(dice, answer)))).toBeNull();
    });
    expect(await openAnswer(id, keyring, answer)).toEqual(secret);
  });

  it("ne rend, d'une réponse écrite par n'importe qui, que le lien d'un secret, mot pour mot", UNHURRIED, async () => {
    const { requestKey, ownerKey, sealed } = await newRequest();
    const id = toBase64Url(newMasterSecret().slice(16));
    const keyring = await openKeyring(ownerKey, sealed.keyring);
    const context = { info: utf8("secret-share/request/v1/answer"), psk: requestKey, pskId: utf8(id) };
    await eachSeed(SEED, ROUNDS, async (dice) => {
      const fragment = linkFragment({ id: toBase64Url(dice.bytes(16)), master: dice.bytes(32), hasPassphrase: false });
      const message = dice.oneIn(3) ? fragment : damagedText(dice, fragment);
      const received = await read(openAnswer(id, keyring, toBase64Url(await hpkeSeal(keyring.publicKey, context, utf8(message)))));
      expect(received === null ? null : linkFragment(received), JSON.stringify(message.slice(0, 200))).toBe(message === fragment ? fragment : null);
    });
  });
});
