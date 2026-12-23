/** Retrouver sa demande avec une passkey ou une phrase de passe : le double de la clé du lien privé. */
import { createDecipheriv, createHash, hkdfSync, pbkdf2Sync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CryptoError, newMasterSecret, openWithPasskey, openWithPassphrase, passphraseLock, sealForPasskey, sealForPassphrase } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { SPARE_KEY_BYTES } from "../../src/shared/layout";

const random = () => newMasterSecret();
const [requestKey, ownerKey, value] = [random(), random(), random()];

describe("double de la clé du lien privé", () => {
  it("s'ouvre avec la passkey qui l'a fermé, pour cette demande, et pas avec une autre", async () => {
    const sealed = await sealForPasskey(requestKey, value, ownerKey);
    expect(fromBase64Url(sealed)).toHaveLength(SPARE_KEY_BYTES);
    expect(await openWithPasskey(requestKey, value, sealed)).toEqual(ownerKey);
    await expect(openWithPasskey(requestKey, random(), sealed)).rejects.toThrow(CryptoError);
    await expect(openWithPasskey(random(), value, sealed)).rejects.toThrow(CryptoError);
    await expect(sealForPasskey(requestKey, value.slice(1), ownerKey)).rejects.toThrow(RangeError);
  });

  it("s'ouvre avec la phrase de passe, tapée sur un autre clavier ou avec une espace en trop", async () => {
    const lock = await passphraseLock(requestKey, "  Café du matin ");
    const sealed = await sealForPassphrase(lock, ownerKey);
    expect(fromBase64Url(sealed)).toHaveLength(SPARE_KEY_BYTES);
    const again = await passphraseLock(requestKey, "Cafe\u0301 du matin");
    expect(again.token).toBe(lock.token);
    expect(await openWithPassphrase(again, sealed)).toEqual(ownerKey);

    const [wrong, elsewhere] = [await passphraseLock(requestKey, "café du matin"), await passphraseLock(random(), "Café du matin")];
    for (const other of [wrong, elsewhere]) {
      expect(other.token).not.toBe(lock.token);
      await expect(openWithPassphrase(other, sealed)).rejects.toThrow(CryptoError);
    }
    await expect(passphraseLock(requestKey, "   ")).rejects.toThrow(RangeError);
  });

  it("est refusé abîmé, tronqué, mal écrit, ou fait pour l'autre moyen", async () => {
    const lock = await passphraseLock(requestKey, "quatre mots au hasard");
    const forPasskey = await sealForPasskey(requestKey, value, ownerKey);
    const forPassphrase = await sealForPassphrase(lock, ownerKey);
    const damaged = (sealed: string) => {
      const bytes = fromBase64Url(sealed);
      bytes[20] = (bytes[20] ?? 0) ^ 1;
      return [toBase64Url(bytes), sealed.slice(0, -4), "pas du base64url !", ""];
    };
    for (const sealed of [...damaged(forPasskey), forPassphrase]) {
      await expect(openWithPasskey(requestKey, value, sealed)).rejects.toThrow(CryptoError);
    }
    for (const sealed of [...damaged(forPassphrase), forPasskey]) {
      await expect(openWithPassphrase(lock, sealed)).rejects.toThrow(CryptoError);
    }
  });

  it("se relit avec la cryptographie de Node, comme le dit la documentation", async () => {
    const label = (name: string) => `secret-share/request/v1/${name}`;
    const derive = (ikm: Uint8Array, name: string, size = 32) => Buffer.from(hkdfSync("sha256", ikm, new Uint8Array(0), label(name), size));
    const decrypt = (ikm: Uint8Array, kind: "passkey" | "passphrase", encoded: string) => {
      const sealed = Buffer.from(encoded, "base64url");
      const decipher = createDecipheriv("aes-256-gcm", derive(ikm, `${kind}-key`), sealed.subarray(0, 12));
      decipher.setAAD(Buffer.from(label(`${kind}-spare`)));
      decipher.setAuthTag(sealed.subarray(-16));
      return new Uint8Array(Buffer.concat([decipher.update(sealed.subarray(12, -16)), decipher.final()]));
    };

    expect(decrypt(Buffer.concat([requestKey, value]), "passkey", await sealForPasskey(requestKey, value, ownerKey))).toEqual(ownerKey);

    const lock = await passphraseLock(requestKey, "quatre mots au hasard");
    const stretched = pbkdf2Sync("quatre mots au hasard", derive(requestKey, "passphrase-salt", 16), projectConfig.crypto.pbkdf2Iterations, 32, "sha256");
    const ikm = Buffer.concat([requestKey, stretched]);
    const token = derive(ikm, "passphrase-token");
    expect(lock.token).toBe(token.toString("base64url"));
    expect(lock.tokenHash).toBe(createHash("sha256").update(token).digest("base64url"));
    expect(decrypt(ikm, "passphrase", await sealForPassphrase(lock, ownerKey))).toEqual(ownerKey);
  });
});
