import { describe, expect, it } from "vitest";
import {
  clampFileName,
  cleanFileName,
  CryptoError,
  deriveSecretKeys,
  FileDecryptor,
  FileEncryptor,
  newMasterSecret,
  type SecretKeys,
} from "../../src/crypto";
import { recordNonce } from "../../src/crypto/file";
import { projectConfig } from "../../src/project/config";
import { ENCRYPTED_RECORD_BYTES, expectedPartBytes, PART_BYTES } from "../../src/shared/layout";

const RECORD = projectConfig.crypto.recordBytes;

function sampleBytes(length: number, seed = 7): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  let state = seed;
  for (let index = 0; index < length; index++) {
    state = (state * 1103515245 + 12345) >>> 0;
    bytes[index] = state >>> 24;
  }
  return bytes;
}

async function encryptAll(keys: SecretKeys, content: Uint8Array<ArrayBuffer>, name = "rapport.pdf") {
  const file = new Blob([content], { type: "application/pdf" });
  const encryptor = new FileEncryptor(keys, file, { name, type: file.type, size: file.size });
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let part = 1; part <= encryptor.partCount; part++) parts.push(await encryptor.encryptPart(part));
  return { encryptor, parts };
}

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function decryptAll(keys: SecretKeys, data: Uint8Array, chunkSize = 50_000) {
  const decryptor = new FileDecryptor(keys);
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    await decryptor.push(data.subarray(offset, offset + chunkSize));
  }
  return decryptor.finish();
}

describe("fichier chiffré", () => {
  it.each([0, 1, RECORD - 100, RECORD, RECORD * 3 + 17])(
    "fait l'aller-retour pour %i octets, reçus par morceaux irréguliers",
    async (size) => {
      const keys = await deriveSecretKeys(newMasterSecret());
      const content = sampleBytes(size);
      const { encryptor, parts } = await encryptAll(keys, content, "Été 2026 — photos.zip");
      const data = concat(parts);
      expect(data).toHaveLength(encryptor.ciphertextBytes);
      expect(data.length % ENCRYPTED_RECORD_BYTES).toBe(0);

      const result = await decryptAll(keys, data, 12_345);
      expect(result.header).toEqual({ name: "Été 2026 — photos.zip", type: "application/pdf", size });
      expect(Buffer.from(await result.blob.arrayBuffer()).equals(Buffer.from(content))).toBe(true);
    },
  );

  it("découpe un gros fichier en morceaux de taille fixe, sauf le dernier", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const content = sampleBytes(PART_BYTES + 3 * RECORD);
    const { encryptor, parts } = await encryptAll(keys, content);
    expect(encryptor.partCount).toBe(2);
    expect(parts[0]?.length).toBe(PART_BYTES);
    expect(parts[0]?.length).toBe(expectedPartBytes(encryptor.ciphertextBytes, 1));
    expect(parts[1]?.length).toBe(expectedPartBytes(encryptor.ciphertextBytes, 2));
    expect(expectedPartBytes(encryptor.ciphertextBytes, 3)).toBeNull();

    const result = await decryptAll(keys, concat(parts), 1 << 20);
    expect(Buffer.from(await result.blob.arrayBuffer()).equals(Buffer.from(content))).toBe(true);
  });

  it("ne donne jamais le même nonce à deux blocs, jusqu'au bout d'un fichier de 100 Mo", () => {
    // Avec son en-tête, il fait 1 526 blocs. Le numéro d'un bloc, sur huit octets, suit trois octets nuls ;
    // la marque du dernier vient après.
    for (const counter of [...Array(1_526).keys(), 2 ** 32]) {
      for (const [last, mark] of [[false, "00"], [true, "01"]] as const) {
        const nonce = Buffer.from(recordNonce(counter, last)).toString("hex");
        expect(nonce, `bloc ${counter}`).toBe(`${counter.toString(16).padStart(22, "0")}${mark}`);
      }
    }
  });

  it("ne trahit la taille qu'à 64 Kio près", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const small = await encryptAll(keys, sampleBytes(10));
    const larger = await encryptAll(keys, sampleBytes(60_000));
    expect(small.encryptor.ciphertextBytes).toBe(larger.encryptor.ciphertextBytes);
  });

  describe("refuse un fichier altéré", () => {
    const content = sampleBytes(RECORD * 3);

    async function setup() {
      const keys = await deriveSecretKeys(newMasterSecret());
      const data = concat((await encryptAll(keys, content)).parts);
      const records = Array.from({ length: data.length / ENCRYPTED_RECORD_BYTES }, (_, index) =>
        data.slice(index * ENCRYPTED_RECORD_BYTES, (index + 1) * ENCRYPTED_RECORD_BYTES),
      );
      return { keys, data, records };
    }

    it("un bit changé", async () => {
      const { keys, data } = await setup();
      const altered = data.slice();
      altered[ENCRYPTED_RECORD_BYTES + 5] = (altered[ENCRYPTED_RECORD_BYTES + 5] ?? 0) ^ 0x80;
      await expect(decryptAll(keys, altered)).rejects.toMatchObject({ code: "corrupt" });
    });

    it("le dernier bloc retiré", async () => {
      const { keys, records } = await setup();
      await expect(decryptAll(keys, concat(records.slice(0, -1)))).rejects.toMatchObject({ code: "corrupt" });
    });

    it("un bloc ajouté à la fin", async () => {
      const { keys, records } = await setup();
      const last = records.at(-1);
      if (last === undefined) throw new Error("aucun bloc");
      await expect(decryptAll(keys, concat([...records, last]))).rejects.toMatchObject({ code: "corrupt" });
    });

    it("deux blocs échangés", async () => {
      const { keys, records } = await setup();
      const [first, second, ...rest] = records;
      if (first === undefined || second === undefined) throw new Error("pas assez de blocs");
      await expect(decryptAll(keys, concat([second, first, ...rest]))).rejects.toMatchObject({ code: "corrupt" });
    });

    it("quelques octets en moins à la fin", async () => {
      const { keys, data } = await setup();
      await expect(decryptAll(keys, data.subarray(0, data.length - 3))).rejects.toMatchObject({ code: "corrupt" });
    });

    it("quelques octets en trop à la fin", async () => {
      const { keys, data } = await setup();
      await expect(decryptAll(keys, concat([data, new Uint8Array(3)]))).rejects.toMatchObject({ code: "corrupt" });
    });

    it("un flux vide", async () => {
      const { keys } = await setup();
      await expect(decryptAll(keys, new Uint8Array(0))).rejects.toBeInstanceOf(CryptoError);
    });

    it("la clé d'un autre secret", async () => {
      const { data } = await setup();
      const other = await deriveSecretKeys(newMasterSecret());
      await expect(decryptAll(other, data)).rejects.toMatchObject({ code: "corrupt" });
    });
  });

  it("refuse un fichier au-delà de la limite", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const huge = { size: projectConfig.limits.fileMaxBytes + 1 } as Blob;
    expect(() => new FileEncryptor(keys, huge, { name: "x", type: "", size: huge.size })).toThrow(CryptoError);
  });

  it("retire d'un nom reçu les caractères qui déguisent son extension", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    // Un expéditeur malveillant chiffre son en-tête lui-même : le nom se nettoie à la réception.
    const { parts } = await encryptAll(keys, sampleBytes(10), "rapport\u202Efdp.exe");
    expect((await decryptAll(keys, concat(parts))).header.name).toBe("rapportfdp.exe");
  });

  it("remplace dans un nom la moitié d'un caractère, qu'un lecteur strict refuserait", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const { parts } = await encryptAll(keys, sampleBytes(10), "vacances \ud83c\udf34 \ud83d.jpg");
    expect((await decryptAll(keys, concat(parts))).header.name).toBe("vacances \ud83c\udf34 \ufffd.jpg");
  });

  it("ne retire d'un nom que les caractères invisibles ou de sens de lecture", () => {
    expect(cleanFileName("a\u200Eb\u2067c\u0000d\u0007e\uFEFF.txt")).toBe("abcde.txt");
    expect(cleanFileName("famille 👨\u200D👩\u200D👧.jpg")).toBe("famille 👨\u200D👩\u200D👧.jpg");
    expect(cleanFileName("نامه\u200Cها.pdf")).toBe("نامه\u200Cها.pdf");
    expect(cleanFileName("Été 2026 — photos.zip")).toBe("Été 2026 — photos.zip");
    // Un nom fait seulement de points garde ses points, plutôt que de disparaître.
    expect(cleanFileName("...")).toBe("...");
  });

  it("raccourcit un nom trop long sans couper un caractère", () => {
    expect(Array.from(clampFileName("é".repeat(300)))).toHaveLength(255);
    expect(clampFileName("🔑".repeat(300)).endsWith("🔑")).toBe(true);
    expect(clampFileName("court.txt")).toBe("court.txt");
  });
});
