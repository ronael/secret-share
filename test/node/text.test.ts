import { describe, expect, it } from "vitest";
import { CryptoError, decryptText, deriveSecretKeys, encryptText, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { GCM_IV_BYTES, TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";

async function freshKeys(passphrase?: string) {
  return deriveSecretKeys(newMasterSecret(), passphrase);
}

describe("texte chiffré", () => {
  it.each([
    ["vide", ""],
    ["court", "mot de passe du Wi-Fi : 8 caractères"],
    ["avec emoji et accents", "Clé 🔑 — « ça marche » \u0000 fin"],
    ["précédé de la marque invisible que Windows met au début d'un fichier", "\uFEFFmot de passe"],
    ["que la composition d'Unicode écrirait autrement", "e\u0301 \u212b \ufb01"],
  ])("fait l'aller-retour (%s)", async (_label, text) => {
    const keys = await freshKeys();
    expect(await decryptText(keys, await encryptText(keys, text))).toBe(text);
  });

  it("accepte exactement la taille maximale et refuse un octet de plus", async () => {
    const keys = await freshKeys();
    const max = "a".repeat(projectConfig.limits.textMaxBytes);
    const sealed = await encryptText(keys, max);
    expect(sealed).toHaveLength(TEXT_CIPHERTEXT_BYTES);
    expect(await decryptText(keys, sealed)).toBe(max);
    await expect(encryptText(keys, `${max}a`)).rejects.toMatchObject({ code: "too-large" });
  });

  it("donne la même taille chiffrée à tous les textes, du plus court au plus long", async () => {
    const keys = await freshKeys();
    for (const text of ["", "4821", "x".repeat(1021), "é".repeat(20_000)]) {
      expect(await encryptText(keys, text)).toHaveLength(65_564);
    }
  });

  it("tire un IV neuf à chaque chiffrement", async () => {
    const keys = await freshKeys();
    const first = await encryptText(keys, "même texte");
    const second = await encryptText(keys, "même texte");
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false);
  });

  it("refuse un texte modifié, même d'un seul bit, où qu'il soit", async () => {
    const keys = await freshKeys();
    const sealed = await encryptText(keys, "à ne pas modifier");
    for (const position of [0, GCM_IV_BYTES, sealed.length - 1]) {
      const altered = sealed.slice();
      altered[position] = (altered[position] ?? 0) ^ 1;
      await expect(decryptText(keys, altered)).rejects.toBeInstanceOf(CryptoError);
    }
  });

  it("refuse une mauvaise clé, une mauvaise phrase de passe ou un autre secret", async () => {
    const master = newMasterSecret();
    const right = await deriveSecretKeys(master, "la bonne phrase");
    const sealed = await encryptText(right, "contenu");
    await expect(decryptText(await deriveSecretKeys(master, "la mauvaise phrase"), sealed)).rejects.toMatchObject({
      code: "corrupt",
    });
    await expect(decryptText(await deriveSecretKeys(master), sealed)).rejects.toMatchObject({ code: "corrupt" });
    await expect(decryptText(await freshKeys(), sealed)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("refuse un chiffré d'une autre taille", async () => {
    const keys = await freshKeys();
    const sealed = await encryptText(keys, "contenu");
    await expect(decryptText(keys, sealed.slice(0, sealed.length - 1))).rejects.toMatchObject({ code: "corrupt" });
    await expect(decryptText(keys, new Uint8Array(0))).rejects.toMatchObject({ code: "corrupt" });
  });
});
