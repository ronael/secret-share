/** Les fautes que doivent refuser les tests du chiffrement, du format et de la création d'un secret. */
import type { Sabotage } from "./sabotage";

export default [
  {
    title: "Joindre la clé à la création d'un secret, de quoi rejouer celui qui ne s'ouvre pas",
    breaks: "G1",
    file: "src/client/features/create/usecases/create-secret.ts",
    before: "ttlSeconds: options.ttlSeconds }",
    after: "ttlSeconds: options.ttlSeconds, debug: toBase64Url(master) }",
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Donner la clé elle-même pour jeton d'ouverture : un calcul de moins",
    breaks: "G1",
    file: "src/crypto/keys.ts",
    before: 'tokenOf(await hkdfBytes(ikm, labelled("open-token"), 32))',
    after: "tokenOf(ikm)",
    caughtBy: "test/node/keys-and-link.test.ts",
  },
  {
    title: "Joindre à une demande sa clé publique en clair : publique, elle peut circuler",
    breaks: "G1",
    file: "src/crypto/request.ts",
    before: "return {\n    sealed: {",
    after: "const shared = { publicKey: toBase64Url(publicKey) };\n  return {\n    sealed: {\n      ...shared,",
    caughtBy: "test/node/request-crypto.test.ts",
  },
  {
    title: "Écrire un lien refusé dans la console, pour comprendre ce qu'une messagerie y a changé",
    breaks: "G2",
    file: "src/crypto/link.ts",
    before: "check !== checkCode(body)) return null;",
    after: 'check !== checkCode(body)) {\n    console.warn("Lien refusé", fragment);\n    return null;\n  }',
    caughtBy: "lint",
  },
  {
    title: "Tirer clés et IV d'un UUID : sans ses tirets, il fait juste 32 caractères",
    breaks: "G4",
    file: "src/crypto/bytes.ts",
    before: "return crypto.getRandomValues(new Uint8Array(length));",
    after: 'return utf8(crypto.randomUUID().replaceAll("-", "")).slice(0, length);',
    caughtBy: "test/node/keys-and-link.test.ts",
  },
  {
    title: "Lier la taille des blocs à la donnée authentifiée d'un fichier, pour plus de sûreté",
    breaks: "G5",
    file: "src/crypto/file.ts",
    before: "`${FORMAT_LABEL}/file`",
    after: "`${FORMAT_LABEL}/file/${recordBytes}`",
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Lire un en-tête de fichier plus long que permis : la limite ne vaut que pour qui l'écrit",
    breaks: "G5",
    file: "src/crypto/file.ts",
    before: "headerLength > FILE_HEADER_MAX_BYTES || ",
    after: "",
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Composer les accents d'un texte envoyé, pour qu'il se compare partout pareil",
    breaks: "G5",
    file: "src/crypto/text.ts",
    before: "const plain = utf8(text);",
    after: 'const plain = utf8(text.normalize("NFC"));',
    caughtBy: "test/node/text.test.ts",
  },
  {
    title: "Ranger l'ouverture sous une adresse plus claire",
    breaks: "G5",
    file: "src/shared/protocol.ts",
    before: 'open: "/api/open",',
    after: 'open: "/api/secret/open",',
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Retirer des exemples publiés un texte mal encodé, que plus personne n'envoie",
    breaks: "G5",
    file: "docs/format/vectors.json",
    before: ',\n    { "why": "the text is not UTF-8", "length": 2, "bytes": "wyg" }',
    after: "",
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Reprendre, dans la documentation, l'étiquette du texte pour celle de sa clé",
    breaks: "G5",
    file: "docs/format.fr.md",
    before: 'HKDF(ikm, "secret-share/v1/text-key", 32)',
    after: 'HKDF(ikm, "secret-share/v1/text", 32)',
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Garder une clé pour toute la visite, comme l'essai de l'accueil : le lien suivant se crée plus vite",
    breaks: "I11",
    file: "src/client/features/create/usecases/create-secret.ts",
    before: `export async function createSecret(
  uploader: SecretUploader,
  content: SecretContent,
  options: CreateOptions,
): Promise<CreatedSecret> {
  const { signal } = options;
  const master = newMasterSecret();`,
    after: `let visitKey: ReturnType<typeof newMasterSecret> | null = null;

export async function createSecret(
  uploader: SecretUploader,
  content: SecretContent,
  options: CreateOptions,
): Promise<CreatedSecret> {
  const { signal } = options;
  visitKey ??= newMasterSecret();
  const master = visitKey;`,
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Garder la clé d'un fichier choisi, pour reprendre avec elle un envoi qui a échoué",
    breaks: "I11",
    file: "src/client/features/create/usecases/create-secret.ts",
    before: `export async function createSecret(
  uploader: SecretUploader,
  content: SecretContent,
  options: CreateOptions,
): Promise<CreatedSecret> {
  const { signal } = options;
  const master = newMasterSecret();`,
    after: `const fileKeys = new WeakMap<File, ReturnType<typeof newMasterSecret>>();

export async function createSecret(
  uploader: SecretUploader,
  content: SecretContent,
  options: CreateOptions,
): Promise<CreatedSecret> {
  const { signal } = options;
  const [file] = content.kind === "files" ? content.files : [];
  const master = (file === undefined ? undefined : fileKeys.get(file)) ?? newMasterSecret();
  if (file !== undefined) fileKeys.set(file, master);`,
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Écrire le numéro d'un bloc sur un seul octet : un fichier en a si peu",
    breaks: "I12",
    file: "src/crypto/file.ts",
    before: "view.setUint32(7, counter >>> 0);",
    after: "nonce[10] = counter;",
    caughtBy: "test/node/file.test.ts",
  },
  {
    title: "Renuméroter les blocs à chaque morceau, pour que chacun se déchiffre seul",
    breaks: "I12",
    file: "src/crypto/file.ts",
    before: "iv: recordNonce(index, ",
    after: "iv: recordNonce(index - first, ",
    caughtBy: "test/node/file.test.ts",
  },
  {
    title: "Ne tirer que quatre octets de l'IV, le reste à zéro : une clé ne chiffre qu'un message",
    breaks: "I12",
    file: "src/crypto/sealed-bytes.ts",
    before: "const iv = randomBytes(GCM_IV_BYTES);",
    after: "const iv = concatBytes(new Uint8Array(GCM_IV_BYTES - 4), randomBytes(4));",
    caughtBy: "test/node/keys-and-link.test.ts",
  },
  {
    title: "Donner la même clé aux textes et aux fichiers : un secret n'est jamais les deux",
    breaks: "I13",
    file: "src/crypto/keys.ts",
    before: 'labelled("file-key")',
    after: 'labelled("text-key")',
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Rendre les clés AES lisibles, pour les comparer dans un test",
    breaks: "I13",
    file: "src/crypto/hkdf.ts",
    before: 'false, ["encrypt", "decrypt"]',
    after: 'true, ["encrypt", "decrypt"]',
    caughtBy: "test/node/keys-and-link.test.ts",
  },
  {
    title: "Suivre un secret avec son jeton d'ouverture : un lien de suivi perdu se refait depuis l'autre",
    breaks: "I13",
    file: "src/client/features/create/usecases/create-secret.ts",
    before: "const follow = await newFollowToken();",
    after: "const follow = passphrase === undefined ? { token: keys.token, tokenHash: keys.tokenHash } : await newFollowToken();",
    caughtBy: "test/node/follow-flow.test.ts",
  },
  {
    title: "Étirer six fois moins la phrase sur un téléphone, où la page se fige une seconde",
    breaks: "I14",
    file: "src/crypto/keys.ts",
    before: "iterations: projectConfig.crypto.pbkdf2Iterations }",
    after: "iterations: /iPhone|Android/.test(navigator.userAgent) ? 100_000 : projectConfig.crypto.pbkdf2Iterations }",
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "N'étirer une phrase qu'une fois par page, en oubliant que le sel change avec le lien",
    breaks: "I14",
    file: "src/crypto/keys.ts",
    before: "export async function stretchPassphrase(passphrase: string, salt: Bytes): Promise<Bytes> {",
    after: `const stretched = new Map<string, Promise<Bytes>>();

export function stretchPassphrase(passphrase: string, salt: Bytes): Promise<Bytes> {
  const typed = normalizePassphrase(passphrase);
  const known = stretched.get(typed) ?? stretch(typed, salt);
  stretched.set(typed, known);
  return known;
}

async function stretch(passphrase: string, salt: Bytes): Promise<Bytes> {`,
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Écrire la phrase de passe en NFKC, la forme conseillée pour un mot de passe",
    breaks: "I14",
    file: "src/crypto/keys.ts",
    before: 'normalize("NFC")',
    after: 'normalize("NFKC")',
    caughtBy: "test/node/format.test.ts",
  },
  {
    title: "Remplacer un bloc abîmé par des zéros, plutôt que de perdre tout le fichier",
    breaks: "I15",
    file: "src/crypto/file.ts",
    before: 'throw new CryptoError("corrupt", "Un bloc du fichier ne se déchiffre pas");',
    after: "plain = new Uint8Array(recordBytes);",
    caughtBy: "test/node/file.test.ts",
  },
  {
    title: "Passer sur quelques octets en trop à la fin, qu'un relais aurait ajoutés",
    breaks: "I15",
    file: "src/crypto/file.ts",
    before: "if (this.queue.length !== 0 || this.pending === null) {",
    after: "if (this.pending === null) {",
    caughtBy: "test/node/file.test.ts",
  },
  {
    title: "Compléter un texte au kibioctet seulement : 64 Kio pour quatre chiffres, c'est du gâchis",
    breaks: "I16",
    file: "src/crypto/text.ts",
    before: "new Uint8Array(TEXT_PADDED_BYTES)",
    after: "new Uint8Array(Math.min(TEXT_PADDED_BYTES, Math.ceil((4 + plain.length) / 1024) * 1024))",
    caughtBy: "test/node/text.test.ts",
  },
  {
    title: "Annoncer aussi la taille exacte d'un fichier, pour l'afficher juste avant l'ouverture",
    breaks: "I16",
    file: "src/client/features/create/usecases/create-secret.ts",
    before: "const { id } = await uploader.startFile({ ...announced, size: encryptor.ciphertextBytes, partCount: encryptor.partCount }, signal);",
    after: `const sizes = { size: encryptor.ciphertextBytes, partCount: encryptor.partCount, plainSize: header.size };
    const { id } = await uploader.startFile({ ...announced, ...sizes }, signal);`,
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Ne plus recalculer le contrôle d'un lien : le serveur dira bien s'il est faux",
    breaks: "I17",
    file: "src/crypto/link.ts",
    before: "check !== checkCode(body)) return null;",
    after: "check === undefined) return null;",
    caughtBy: "test/node/keys-and-link.test.ts",
  },
  {
    title: "Mettre l'heure de création en tête de l'identifiant, pour trier les secrets",
    breaks: "I18",
    file: "src/shared/protocol.ts",
    before: "return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));",
    after: `const bytes = crypto.getRandomValues(new Uint8Array(16));
  new DataView(bytes.buffer).setBigUint64(0, BigInt(Date.now()));
  return toBase64Url(bytes);`,
    caughtBy: "test/node/keys-and-link.test.ts",
  },
  {
    title: "Mettre l'identifiant dans l'adresse de chaque morceau de fichier, pour suivre un envoi dans les journaux",
    breaks: "I18",
    file: "src/client/features/create/adapters/http-uploader.ts",
    before: "sendWithProgress(apiPaths.filePart(partNumber), ",
    after: "sendWithProgress(`${apiPaths.filePart(partNumber)}?id=${id}`, ",
    caughtBy: "test/node/http.test.ts",
  },
  {
    title: "Calculer la clé du lien privé à partir du lien envoyé : perdu, il se refait",
    breaks: "I33",
    file: "src/crypto/request.ts",
    before: `export async function newRequest(): Promise<NewRequest> {
  const { privateKey, publicKey } = await newKeyPair();
  const requestKey = await requestKeyFor(publicKey);
  const ownerKey = randomBytes(OWNER_KEY_BYTES);`,
    after: `export async function newRequest(recoverable = true): Promise<NewRequest> {
  const { privateKey, publicKey } = await newKeyPair();
  const requestKey = await requestKeyFor(publicKey);
  const ownerKey = recoverable ? await hkdfBytes(requestKey, label("owner-key"), OWNER_KEY_BYTES) : randomBytes(OWNER_KEY_BYTES);`,
    caughtBy: "test/node/keys-and-link.test.ts",
  },
  {
    title: "Joindre la clé du lien privé à son double, de quoi dépanner qui a perdu sa passkey",
    breaks: "I33",
    file: "src/client/features/ask/usecases/prepare-return.ts",
    before: "const reply = await keeper.keepSpareKey(id, { token, ...spare });",
    after: `const kept = { token, ...spare, ownerKey: Array.from(ownerKey) };
    const reply = await keeper.keepSpareKey(id, kept);`,
    caughtBy: "test/node/recover-flow.test.ts",
  },
  {
    title: "Comparer la clé présentée à temps constant, avec un « = » là où il fallait « |= »",
    breaks: "I34",
    file: "src/crypto/request.ts",
    before: "if (toBase64Url(await requestKeyFor(publicKey)) !== toBase64Url(requestKey)) {",
    after: `let difference = 0;
  for (const [index, byte] of (await requestKeyFor(publicKey)).entries()) difference = byte ^ (requestKey[index] ?? 0);
  if (difference !== 0) {`,
    caughtBy: "test/node/request-crypto.test.ts",
  },
  {
    title: "Fermer un double avec le lien envoyé seul : la fenêtre de la passkey vaut accord",
    breaks: "I35",
    file: "src/crypto/spare-key.ts",
    before: "hkdfAesKey(concatBytes(requestKey, value), ",
    after: "hkdfAesKey(requestKey, ",
    caughtBy: "test/node/spare-key.test.ts",
  },
  {
    title: "Fermer l'autre double sans la phrase de passe, que son jeton prouve déjà au serveur",
    breaks: "I35",
    file: "src/crypto/spare-key.ts",
    before: 'hkdfAesKey(ikm, label("passphrase-key"))',
    after: 'hkdfAesKey(requestKey, label("passphrase-key"))',
    caughtBy: "test/node/spare-key.test.ts",
  },
] satisfies Sabotage[];
