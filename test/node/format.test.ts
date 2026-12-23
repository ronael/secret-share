/**
 * Le format v1, relu par un lecteur écrit à part : la cryptographie de Node à la
 * place de WebCrypto, et les étiquettes, les tailles et l'ordre des champs écrits en
 * toutes lettres. Une fois le site ouvert, un de ces tests qui casse veut dire que les
 * liens déjà envoyés ne s'ouvrent plus.
 */
import { createDecipheriv, createHash, hkdfSync, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  acceptInvitation,
  answerToken,
  decryptText,
  deriveSecretKeys,
  encryptText,
  FileDecryptor,
  FileEncryptor,
  linkFragment,
  normalizePassphrase,
  openAnswer,
  openKeyring,
  ownerToken,
  parseFollowFragment,
  parseLinkFragment,
  parseOwnerFragment,
  parseRequestFragment,
} from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { ANSWER_BYTES, ENCRYPTED_RECORD_BYTES, INVITATION_BYTES, KEYRING_BYTES, PART_BYTES, TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";
import { apiPaths } from "../../src/shared/protocol";
import vectors from "../../docs/format/vectors.json" with { type: "json" };

const MASTER = Buffer.from(Array.from({ length: 32 }, (_, index) => index));

function derive(ikm: Uint8Array, label: string, length: number): Buffer {
  return Buffer.from(hkdfSync("sha256", ikm, new Uint8Array(0), `secret-share/v1/${label}`, length));
}

/** AES-256-GCM, l'étiquette d'authentification à la fin. */
function decrypt(key: Uint8Array, nonce: Uint8Array, label: string, sealed: Uint8Array): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAAD(Buffer.from(label));
  decipher.setAuthTag(sealed.subarray(-16));
  return Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
}

describe("format v1", () => {
  it("chiffre un texte protégé par une phrase de passe comme le dit la documentation", async () => {
    const keys = await deriveSecretKeys(new Uint8Array(MASTER), "été");
    const stretched = pbkdf2Sync("\u00e9t\u00e9", derive(MASTER, "passphrase-salt", 16), 600_000, 32, "sha256");
    const ikm = Buffer.concat([MASTER, stretched]);

    const token = derive(ikm, "open-token", 32);
    expect(keys.token).toBe(token.toString("base64url"));
    expect(keys.tokenHash).toBe(createHash("sha256").update(token).digest("base64url"));

    const sealed = await encryptText(keys, "clé du local : 4721");
    const plain = decrypt(derive(ikm, "text-key", 32), sealed.subarray(0, 12), "secret-share/v1/text", sealed.subarray(12));
    expect(plain.length).toBe(65_536);
    const end = 4 + plain.readUInt32BE(0);
    expect(plain.subarray(4, end).toString("utf8")).toBe("clé du local : 4721");
    expect(plain.subarray(end).every((byte) => byte === 0)).toBe(true);
  });

  it("chiffre un fichier bloc par bloc, le dernier marqué comme tel", async () => {
    const keys = await deriveSecretKeys(new Uint8Array(MASTER));
    const content = Buffer.alloc(100_000, "relevé ");
    const encryptor = new FileEncryptor(keys, new Blob([content]), { name: "relevé.txt", type: "text/plain", size: content.length });
    const sealed = await encryptor.encryptPart(1);
    expect(sealed.length).toBe(2 * 65_552);

    const key = derive(MASTER, "file-key", 32);
    const first = decrypt(key, Buffer.from("000000000000000000000000", "hex"), "secret-share/v1/file", sealed.subarray(0, 65_552));
    const last = decrypt(key, Buffer.from("000000000000000000000101", "hex"), "secret-share/v1/file", sealed.subarray(65_552));
    const plain = Buffer.concat([first, last]);
    const start = 4 + plain.readUInt32BE(0);
    expect(JSON.parse(plain.subarray(4, start).toString("utf8"))).toEqual({ name: "relevé.txt", type: "text/plain", size: 100_000 });
    expect(plain.subarray(start, start + 100_000).equals(content)).toBe(true);
    expect(plain.subarray(start + 100_000).every((byte) => byte === 0)).toBe(true);
  });
});

const published = (file: string) => new Uint8Array(readFileSync(new URL(`../../docs/${file}`, import.meta.url)));

/** Les exemples publiés ne se refabriquent pas : s'ils ne s'ouvrent plus, les liens déjà envoyés non plus. */
describe("exemples publiés avec la documentation du format", () => {
  it("ouvrent un texte, avec sa phrase de passe", async () => {
    const { text } = vectors;
    const link = parseLinkFragment(text.link);
    expect(link).toEqual({ id: text.id, master: fromBase64Url(text.master), hasPassphrase: true });
    expect(normalizePassphrase(text.passphrase)).toBe(text.normalizedPassphrase);
    const keys = await deriveSecretKeys(fromBase64Url(text.master), text.passphrase);
    expect(keys).toMatchObject({ token: text.openToken, tokenHash: text.openTokenHash });
    expect(await decryptText(keys, published(`format/${text.ciphertext}`))).toBe(text.plaintext);
  });

  it("ouvrent un fichier, dont le nom déguisait l'extension", async () => {
    const { file } = vectors;
    const keys = await deriveSecretKeys(parseLinkFragment(file.link)?.master ?? new Uint8Array(0));
    expect(keys).toMatchObject({ token: file.openToken, tokenHash: file.openTokenHash });
    const decryptor = new FileDecryptor(keys);
    await decryptor.push(published(`format/${file.ciphertext}`));
    const { header, blob } = await decryptor.finish();
    expect(header).toEqual({ ...file.header, name: file.cleanName });
    expect(await blob.text()).toBe(file.content.line.repeat(file.content.repeated));
  });

  it("lisent un lien de suivi, une demande et sa réponse", async () => {
    const { follow, request } = vectors;
    expect(parseFollowFragment(follow.link)).toEqual({ id: follow.id, token: follow.token });
    const toSend = parseRequestFragment(request.requestLink);
    const toKeep = parseOwnerFragment(request.privateLink);
    if (toSend === null || toKeep === null) throw new Error("lien illisible");
    expect(toBase64Url(toSend.key)).toBe(request.requestKey);
    expect(await answerToken(toSend.key)).toEqual({ token: request.answerToken, tokenHash: request.answerHash });
    expect(await ownerToken(toKeep.key)).toEqual({ token: request.ownerToken, tokenHash: request.ownerHash });
    expect(toBase64Url(await acceptInvitation(toSend.key, request.invitation))).toBe(request.publicKey);
    const answered = await openAnswer(toKeep.id, await openKeyring(toKeep.key, request.keyring), request.answer);
    expect(linkFragment(answered)).toBe(request.answeredLink);
  });

  it("refusent les liens abîmés ou d'une autre version", () => {
    expect(vectors.refusedLinks.length).toBeGreaterThan(3);
    for (const link of vectors.refusedLinks) expect(parseLinkFragment(link), link).toBeNull();
  });
});

describe("documentation du format", () => {
  it.each([
    ["format.md", "en-US"],
    ["format.fr.md", "fr-FR"],
  ])("dit les mêmes chemins et les mêmes nombres que le code (%s)", (page, locale) => {
    // Une page écrit ses milliers avec une espace ordinaire.
    const text = new TextDecoder().decode(published(page)).replaceAll("\u00a0", " ");
    for (const path of Object.values(apiPaths)) expect(text).toContain(typeof path === "string" ? `${path}\`` : `${path(1).slice(0, -1)}<n>\``);
    const { limits, crypto, ttl } = projectConfig;
    const written = (value: number) => value.toLocaleString(locale).replaceAll("\u202f", " ");
    for (const value of [
      limits.textMaxBytes,
      limits.fileMaxBytes,
      crypto.pbkdf2Iterations,
      crypto.textPaddedBytes,
      crypto.recordBytes,
      TEXT_CIPHERTEXT_BYTES,
      ENCRYPTED_RECORD_BYTES,
      PART_BYTES,
      INVITATION_BYTES,
      KEYRING_BYTES,
      ANSWER_BYTES,
    ]) {
      expect(text).toContain(written(value));
    }
    for (const seconds of ttl.optionsSeconds) expect(text).toContain(String(seconds));
  });
});
