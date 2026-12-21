/**
 * Le format v1, relu par un lecteur écrit à part : la cryptographie de Node à la
 * place de WebCrypto, et les étiquettes, les tailles et l'ordre des champs écrits en
 * toutes lettres. Une fois le site ouvert, un de ces tests qui casse veut dire que les
 * liens déjà envoyés ne s'ouvrent plus.
 */
import { createDecipheriv, createHash, hkdfSync, pbkdf2Sync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deriveSecretKeys, encryptText, FileEncryptor } from "../../src/crypto";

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
