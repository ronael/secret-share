/**
 * Le format v1, relu par un lecteur écrit à part : la cryptographie de Node à la
 * place de WebCrypto, et les étiquettes, les tailles et l'ordre des champs écrits en
 * toutes lettres. Une fois le site ouvert, un de ces tests qui casse veut dire que les
 * liens déjà envoyés ne s'ouvrent plus.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  acceptInvitation,
  answerToken,
  cleanFileName,
  decryptText,
  deriveSecretKeys,
  encryptText,
  FileDecryptor,
  FileEncryptor,
  linkFragment,
  normalizePassphrase,
  openAnswer,
  openKeyring,
  openWithPasskey,
  openWithPassphrase,
  ownerToken,
  parseFollowFragment,
  parseLinkFragment,
  parseOwnerFragment,
  parseRequestFragment,
  passphraseLock,
  type SecretKeys,
} from "../../src/crypto";
import { checkCode } from "../../src/crypto/link";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import {
  ANSWER_BYTES,
  ENCRYPTED_RECORD_BYTES,
  FILE_CIPHERTEXT_MAX_BYTES,
  FILE_HEADER_MAX_BYTES,
  INVITATION_BYTES,
  KEYRING_BYTES,
  PART_BYTES,
  SPARE_KEY_BYTES,
  TEXT_CIPHERTEXT_BYTES,
} from "../../src/shared/layout";
import { apiPaths, type ErrorCode, GONE_REASONS, REQUEST_GONE_REASONS, secretHeader } from "../../src/shared/protocol";
import { receiveWindowSeconds } from "../../src/shared/receive-window";
import { errorResponse } from "../../src/worker/http";
import vectors from "../../docs/format/vectors.json" with { type: "json" };

const MASTER = Buffer.from(Array.from({ length: 32 }, (_, index) => index));

function derive(ikm: Uint8Array, label: string, length: number): Buffer {
  return Buffer.from(hkdfSync("sha256", ikm, new Uint8Array(0), `secret-share/v1/${label}`, length));
}

/** Ce dont tout découle quand il y a une phrase de passe, ici déjà mise en forme : `ikm` dans la documentation. */
function withPassphrase(master: Buffer, passphrase: string): Buffer {
  return Buffer.concat([master, pbkdf2Sync(passphrase, derive(master, "passphrase-salt", 16), 600_000, 32, "sha256")]);
}

/** AES-256-GCM, l'étiquette d'authentification à la fin. */
function decrypt(key: Uint8Array, nonce: Uint8Array, label: string, sealed: Uint8Array): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAAD(Buffer.from(label));
  decipher.setAuthTag(sealed.subarray(-16));
  return Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
}

function encrypt(key: Uint8Array, nonce: Uint8Array, label: string, plain: Uint8Array): Buffer {
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(label));
  return Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

/** Un clair de `records` blocs qui commence par `u32(length) ‖ start`, sans vérifier que l'un va avec l'autre. */
function framed(length: number, start: Uint8Array | string, records = 1): Buffer {
  const frame = Buffer.alloc(records * 65_536);
  frame.writeUInt32BE(length);
  frame.set(Buffer.from(start), 4);
  return frame;
}

/** Chiffre avec `MASTER` un clair que le site n'aurait pas écrit. */
function sealText(frame: Uint8Array): Buffer {
  const iv = Buffer.alloc(12, 7);
  return Buffer.concat([iv, encrypt(derive(MASTER, "text-key", 32), iv, "secret-share/v1/text", frame)]);
}

function sealFile(stream: Uint8Array): Buffer {
  const key = derive(MASTER, "file-key", 32);
  const count = stream.length / 65_536;
  return Buffer.concat(
    Array.from({ length: count }, (_, index) => {
      const nonce = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, index, index === count - 1 ? 1 : 0]);
      return encrypt(key, nonce, "secret-share/v1/file", stream.subarray(index * 65_536, (index + 1) * 65_536));
    }),
  );
}

async function openFile(keys: SecretKeys, sealed: Uint8Array) {
  const decryptor = new FileDecryptor(keys);
  await decryptor.push(sealed);
  return decryptor.finish();
}

describe("format v1", () => {
  it("chiffre un texte protégé par une phrase de passe comme le dit la documentation", async () => {
    const keys = await deriveSecretKeys(new Uint8Array(MASTER), "été");
    const ikm = withPassphrase(MASTER, "\u00e9t\u00e9");

    const token = derive(ikm, "open-token", 32);
    expect(keys.token).toBe(token.toString("base64url"));
    expect(keys.tokenHash).toBe(createHash("sha256").update(token).digest("base64url"));

    const sealed = await encryptText(keys, "clé du local : 4721");
    const plain = decrypt(derive(ikm, "text-key", 32), sealed.subarray(0, 12), "secret-share/v1/text", sealed.subarray(12));
    expect(plain).toHaveLength(65_536);
    const end = 4 + plain.readUInt32BE(0);
    expect(plain.subarray(4, end).toString("utf8")).toBe("clé du local : 4721");
    expect(plain.subarray(end).every((byte) => byte === 0)).toBe(true);
  });

  it("étire la même phrase autrement pour chaque lien, l'un après l'autre sur la même page, si longue soit-elle", async () => {
    const passphrase = "cheval correct agrafe batterie, ".repeat(4).trim();
    for (const master of [MASTER, Buffer.alloc(32, 9)]) {
      const { token } = await deriveSecretKeys(new Uint8Array(master), passphrase);
      expect(token).toBe(derive(withPassphrase(master, passphrase), "open-token", 32).toString("base64url"));
    }
  });

  it("compose les accents d'une phrase, et ne touche pas au reste", async () => {
    // NFKC, qu'on conseille parfois pour un mot de passe, écrirait « no 2... » : la bonne phrase serait refusée.
    const { token } = await deriveSecretKeys(new Uint8Array(MASTER), "Cafe\u0301 n\u00ba\u00a02\u2026");
    expect(token).toBe(derive(withPassphrase(MASTER, "Caf\u00e9 n\u00ba\u00a02\u2026"), "open-token", 32).toString("base64url"));
  });

  it("chiffre un fichier bloc par bloc, le dernier marqué comme tel", async () => {
    const keys = await deriveSecretKeys(new Uint8Array(MASTER));
    const content = Buffer.alloc(100_000, "relevé ");
    const encryptor = new FileEncryptor(keys, new Blob([content]), { name: "relevé.txt", type: "text/plain", size: content.length });
    const sealed = await encryptor.encryptPart(1);
    expect(sealed).toHaveLength(2 * 65_552);

    const key = derive(MASTER, "file-key", 32);
    const first = decrypt(key, Buffer.from("000000000000000000000000", "hex"), "secret-share/v1/file", sealed.subarray(0, 65_552));
    const last = decrypt(key, Buffer.from("000000000000000000000101", "hex"), "secret-share/v1/file", sealed.subarray(65_552));
    const plain = Buffer.concat([first, last]);
    const start = 4 + plain.readUInt32BE(0);
    expect(JSON.parse(plain.subarray(4, start).toString("utf8"))).toEqual({ name: "relevé.txt", type: "text/plain", size: 100_000 });
    expect(plain.subarray(start, start + 100_000).equals(content)).toBe(true);
    expect(plain.subarray(start + 100_000).every((byte) => byte === 0)).toBe(true);
  });

  it("ignore ce qui suit le contenu, et un membre inconnu de l'en-tête", async () => {
    const keys = await deriveSecretKeys(new Uint8Array(MASTER));
    expect(await decryptText(keys, sealText(framed(4, "4721 et la suite")))).toBe("4721");
    const json = '{"name":"a.txt","type":"","size":4,"later":{"size":9}}';
    const { header, blob } = await openFile(keys, sealFile(framed(json.length, `${json}4721 et la suite`)));
    expect(header).toEqual({ name: "a.txt", type: "", size: 4 });
    expect(await blob.text()).toBe("4721");
  });

  it("refuse dès le premier bloc un en-tête de plus de 4 096 octets, ou qui annonce plus de 100 Mo", async () => {
    const keys = await deriveSecretKeys(new Uint8Array(MASTER));
    const json = (name: string, size: number) => JSON.stringify({ name, type: "", size });
    const longest = "a".repeat(4_096 - json("", 0).length);
    // Le second bloc arrive, donc le premier s'ouvre : le reste du fichier n'est pas attendu.
    const begin = (header: string) => new FileDecryptor(keys).push(sealFile(framed(header.length, header, 2)));
    for (const header of [json(longest, 0), json("a", 100_000_000)]) await expect(begin(header)).resolves.toBeUndefined();
    for (const header of [json(`${longest}a`, 0), json("a", 100_000_001)]) await expect(begin(header)).rejects.toMatchObject({ code: "corrupt" });
  });
});

const published = (file: string) => new Uint8Array(readFileSync(new URL(`../../docs/${file}`, import.meta.url)));

interface Example {
  link: string;
  id: string;
  master: string;
  passphrase?: string;
  normalizedPassphrase?: string;
  openToken: string;
  openTokenHash: string;
}

/** Les clés d'un exemple, après avoir vérifié tout ce qui y mène. */
async function keysOf({ link, id, master, passphrase, normalizedPassphrase, openToken, openTokenHash }: Example): Promise<SecretKeys> {
  expect(parseLinkFragment(link)).toEqual({ id, master: fromBase64Url(master), hasPassphrase: passphrase !== undefined });
  expect(passphrase === undefined ? undefined : normalizePassphrase(passphrase)).toBe(normalizedPassphrase);
  const keys = await deriveSecretKeys(fromBase64Url(master), passphrase);
  expect(keys).toMatchObject({ token: openToken, tokenHash: openTokenHash });
  return keys;
}

/**
 * Le début du SHA-256 de chaque exemple, et du fichier qu'il nomme. Un format qui change devient v2, à côté de
 * v1 : on ajoute des exemples, avec leur empreinte ici, sans en refaire ni en retirer un seul.
 */
const PUBLISHED = {
  text: "a76c1c71",
  file: "d6c4e276",
  follow: "45e81801",
  request: "85688392",
  refusedLinks: "5dce139d 9d65e433 52a24974 489b5493 d7ac9ea9",
  emptyText: "1d21e228",
  windowsText: "8622259f",
  emptyFile: "abb000a5",
  fullRecordFile: "4eb9162d",
  names: "93ccf36e f1919e2f 6d40c1b0 169140d8 0bb7852b f1478d88 414d4e60 99251508",
  refusedLinksWithGoodCheck: "28db0cbf 339cf9b1 f47b524b 9b4155cb ed871a9a bbc6c002 f7286a9c 085a0f86",
  refusedRecords: "4ada0d2a 921132c7 da511b91 84b2493f",
  refusedTexts: "c9142f13 3eac4e0c be2f250d",
  refusedFiles: "a7289588 66964c75 0797341f 26e2554d 4f7673e5 c71a2dd1 5a08e1ac 473f213d b6b355b4",
};

/** Les exemples publiés ne se refabriquent pas : s'ils ne s'ouvrent plus, les liens déjà envoyés non plus. */
describe("exemples publiés avec la documentation du format", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ne changent pas, et aucun ne se retire", () => {
    const mark = (example: string | object) => {
      const hash = createHash("sha256").update(JSON.stringify(example));
      if (typeof example === "object" && "ciphertext" in example) hash.update(published(`format/${example.ciphertext}`));
      return hash.digest("hex").slice(0, 8);
    };
    expect(Object.fromEntries(Object.entries(vectors).map(([kind, examples]) => [kind, [examples].flat().map(mark).join(" ")]))).toEqual(PUBLISHED);
  });

  it.each([vectors.text, vectors.emptyText, vectors.windowsText])("ouvrent un texte : $ciphertext", async (text) => {
    expect(await decryptText(await keysOf(text), published(`format/${text.ciphertext}`))).toBe(text.plaintext);
  });

  it.each([vectors.file, vectors.emptyFile, vectors.fullRecordFile])("ouvrent un fichier : $ciphertext", async (file) => {
    const keys = await keysOf(file);
    const sealed = published(`format/${file.ciphertext}`);
    const { header, blob } = await openFile(keys, sealed);
    expect(header).toEqual({ ...file.header, name: file.cleanName });
    expect(await blob.text()).toBe(file.content.line.repeat(file.content.repeated));
    // Rien n'y est tiré au hasard : avec la même clé, le site refait les mêmes octets.
    const again = await new FileEncryptor(keys, blob, file.header).encryptPart(1);
    expect(Buffer.from(again).equals(sealed)).toBe(true);
  });

  it.each([
    ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Mobile/15E148 Safari/604.1"],
    ["Android", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/111.0.0.0 Mobile Safari/537.36"],
  ])("donnent les mêmes clés sur un vieux téléphone (%s), si lente que soit la phrase à étirer", async (_name, userAgent) => {
    vi.stubGlobal("navigator", { userAgent, hardwareConcurrency: 2, deviceMemory: 1, maxTouchPoints: 5 });
    const { master, passphrase, openToken } = vectors.text;
    expect((await deriveSecretKeys(fromBase64Url(master), passphrase)).token).toBe(openToken);
  });

  it("disent ce qui reste d'un nom de fichier", () => {
    for (const { received, clean } of vectors.names) expect(cleanFileName(received), JSON.stringify(received)).toBe(clean);
  });

  it("lisent un lien de suivi, une demande et sa réponse", async () => {
    const { follow, request } = vectors;
    expect(parseFollowFragment(follow.link)).toEqual({ id: follow.id, token: follow.token });
    const toSend = parseRequestFragment(request.requestLink);
    const toKeep = parseOwnerFragment(request.privateLink);
    if (toSend === null || toKeep === null) throw new Error("lien illisible");
    expect(toBase64Url(toSend.requestKey)).toBe(request.requestKey);
    expect(await answerToken(toSend.requestKey)).toEqual({ token: request.answerToken, tokenHash: request.answerHash });
    expect(await ownerToken(toKeep.ownerKey)).toEqual({ token: request.ownerToken, tokenHash: request.ownerHash });
    expect(toBase64Url(await acceptInvitation(toSend.requestKey, request.invitation))).toBe(request.publicKey);
    const answered = await openAnswer(toKeep.id, await openKeyring(toKeep.ownerKey, request.keyring), request.answer);
    expect(linkFragment(answered)).toBe(request.answeredLink);
  });

  it("rendent la clé du lien privé avec une passkey, ou avec une phrase de passe", async () => {
    const { requestKey, ownerKey, passkeyValue, passkeySpareKey, passphrase, ...expected } = vectors.request;
    const key = fromBase64Url(requestKey);
    expect(toBase64Url(await openWithPasskey(key, fromBase64Url(passkeyValue), passkeySpareKey))).toBe(ownerKey);
    expect(normalizePassphrase(passphrase)).toBe(expected.normalizedPassphrase);
    const lock = await passphraseLock(key, passphrase);
    expect(lock).toMatchObject({ token: expected.passphraseToken, tokenHash: expected.passphraseHash });
    expect(toBase64Url(await openWithPassphrase(lock, expected.passphraseSpareKey))).toBe(ownerKey);
  });

  it("refusent les liens abîmés ou d'une autre version", () => {
    expect(vectors.refusedLinks.length).toBeGreaterThan(3);
    for (const link of vectors.refusedLinks) expect(parseLinkFragment(link), link).toBeNull();
  });

  it("refusent un lien mal écrit, même quand son contrôle est juste", () => {
    for (const { why, link } of vectors.refusedLinksWithGoodCheck) {
      const end = link.lastIndexOf(".");
      expect(checkCode(link.slice(0, end)), why).toBe(link.slice(end + 1));
      for (const read of [parseLinkFragment, parseFollowFragment, parseRequestFragment, parseOwnerFragment]) expect(read(link), why).toBeNull();
    }
  });

  it("refusent un fichier dont un bloc manque, se répète ou change de place", async () => {
    const { file } = vectors;
    const keys = await keysOf(file);
    const sealed = published(`format/${file.ciphertext}`);
    for (const { why, records } of vectors.refusedRecords) {
      const moved = Buffer.concat(records.map((index) => sealed.subarray(index * 65_552, (index + 1) * 65_552)));
      await expect(openFile(keys, moved), why).rejects.toMatchObject({ code: "corrupt" });
    }
  });

  it("refusent un clair mal formé, même bien chiffré", async () => {
    const keys = await deriveSecretKeys(new Uint8Array(MASTER));
    for (const { why, length, bytes } of vectors.refusedTexts) {
      await expect(decryptText(keys, sealText(framed(length, fromBase64Url(bytes)))), why).rejects.toMatchObject({ code: "corrupt" });
    }
    for (const { why, headerLength, header, records } of vectors.refusedFiles) {
      await expect(openFile(keys, sealFile(framed(headerLength, header, records))), why).rejects.toMatchObject({ code: "corrupt" });
    }
  });
});

/** Ce que les formules ont de commun dans les deux langues. Les tests qui relisent avec Node les suivent, ici et à côté. */
const FORMULAS = [
  "iv ‖ AES-256-GCM(",
  '= HKDF(M, "secret-share/v1/passphrase-salt", 16)',
  "ikm = M ‖ ",
  'openToken = HKDF(ikm, "secret-share/v1/open-token", 32)',
  'textKey = HKDF(ikm, "secret-share/v1/text-key", 32)',
  'fileKey = HKDF(ikm, "secret-share/v1/file-key", 32)',
  'SEAL(textKey, "secret-share/v1/text", u32(',
  "= AES-256-GCM(fileKey, nonce, ",
  '"secret-share/v1/file"',
  "nonce = 3 ",
  " ‖ u64(i) ‖ 0x01 ",
  'K = SHA-256("secret-share/request/v1/link-key" ‖ P)',
  'invitation = SEAL(HKDF(K, "secret-share/request/v1/invitation-key", 32), "secret-share/request/v1/invitation", P)',
  'keyring = SEAL(HKDF(S, "secret-share/request/v1/keyring-key", 32), "secret-share/request/v1/keyring", d ‖ P)',
  'answerToken = HKDF(K, "secret-share/request/v1/answer-token", 32)',
  'ownerToken = HKDF(S, "secret-share/request/v1/owner-token", 32)',
  "mode PSK (0x01)",
  "suite DHKEM(P-256, HKDF-SHA256) 0x0010, HKDF-SHA256 0x0001, AES-256-GCM 0x0002",
  'info "secret-share/request/v1/answer"',
  'spareKey = SEAL(HKDF(K ‖ V, "secret-share/request/v1/passkey-key", 32), "secret-share/request/v1/passkey-spare", S)',
  '= HKDF(K, "secret-share/request/v1/passphrase-salt", 16)',
  ', "secret-share/request/v1/passphrase-key", 32), "secret-share/request/v1/passphrase-spare", S)',
  ', "secret-share/request/v1/passphrase-token", 32)',
];

/** Tous les codes d'erreur : le typage refuse d'en oublier un. */
const ERROR_CODES = Object.keys({
  gone: true,
  "bad-token": true,
  "invalid-request": true,
  unauthorized: true,
  forbidden: true,
  conflict: true,
  "too-large": true,
  "rate-limited": true,
  "daily-limit": true,
  "line-limit": true,
  "not-found": true,
  unavailable: true,
} satisfies Record<ErrorCode, true>) as ErrorCode[];

describe("documentation du format", () => {
  it.each([
    ["format.md", "en-US", "days"],
    ["format.fr.md", "fr-FR", "jours"],
  ])("dit les mêmes formules, les mêmes chemins, les mêmes nombres et les mêmes erreurs que le code (%s)", (page, locale, days) => {
    // Une page écrit ses milliers avec une espace ordinaire, et aligne ses formules.
    const text = new TextDecoder().decode(published(page)).replace(/[ \u00a0]+/g, " ");
    for (const formula of FORMULAS) expect(text).toContain(formula);
    for (const path of Object.values(apiPaths)) expect(text).toContain(typeof path === "string" ? `${path}\`` : `${path(1).slice(0, -1)}<n>\``);
    // En toutes lettres : une page ouverte avant une mise en ligne envoie encore cet en-tête.
    expect(secretHeader("<id>")).toEqual({ "Secret-Id": "<id>" });
    expect(text).toContain("`Secret-Id: <id>`");
    // Ce qu'une réponse n'a pas toujours, et qu'un autre lecteur ne devinerait pas.
    for (const member of ["passkey", "passphrase", "pauseSeconds"]) expect(text).toContain(`\`${member}\``);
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
      SPARE_KEY_BYTES,
      FILE_HEADER_MAX_BYTES,
      FILE_CIPHERTEXT_MAX_BYTES,
      limits.jsonBodyMaxBytes,
      limits.receiveBitsPerSecond,
    ]) {
      expect(text).toContain(written(value));
    }
    for (const seconds of ttl.optionsSeconds) expect(text).toContain(String(seconds));
    for (const seconds of [limits.uploadWindowSeconds, receiveWindowSeconds(0), receiveWindowSeconds(FILE_CIPHERTEXT_MAX_BYTES)]) {
      expect(text).toContain(`${seconds / 60} minutes`);
    }
    for (const seconds of [limits.requestSeconds, limits.tombstoneSeconds]) expect(text).toContain(`${seconds / 86_400} ${days}`);
    expect(text).toContain(`(partCount + 1) × ${limits.sendsPerPart}`);
    expect(text).toContain(`${Array.from({ length: limits.openAttempts - 1 }, (_, index) => limits.openAttempts - 1 - index).join(", ")},`);
    for (const code of ERROR_CODES) expect(text).toContain(`\n| \`${code}\` | ${errorResponse(code).status} |`);
    for (const reason of [...GONE_REASONS, ...REQUEST_GONE_REASONS]) expect(text).toContain(`\`${reason}\``);
  });
});
