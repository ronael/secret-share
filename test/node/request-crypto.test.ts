/** Une demande de secret : ce que chaque lien permet, et ce que le serveur ne peut pas en tirer. */
import { createDecipheriv, createHash, createHmac, createPrivateKey, createPublicKey, diffieHellman, hkdfSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  acceptInvitation,
  answerToken,
  buildLink,
  buildOwnerLink,
  buildRequestLink,
  CryptoError,
  isFollowFragment,
  isOwnerFragment,
  isRequestFragment,
  type NewRequest,
  newMasterSecret,
  newRequest,
  openAnswer,
  openKeyring,
  ownerToken,
  parseLinkFragment,
  parseOwnerFragment,
  parseRequestFragment,
  type SecretLink,
  sealAnswer,
} from "../../src/crypto";
import { hpkeOpen, hpkeSeal, importPrivateKey, newKeyPair } from "../../src/crypto/hpke";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { PUBLIC_KEY_BYTES } from "../../src/shared/layout";
import { newSecretId } from "../../src/shared/protocol";

const ORIGIN = "https://pli.exemple";
const hex = (value: string) => new Uint8Array(Buffer.from(value, "hex"));
const bytes = (value: string) => new Uint8Array(Buffer.from(value));

/** Le secret que dépose celui qui répond. */
function deposited(): SecretLink {
  return { id: newSecretId(), master: newMasterSecret(), hasPassphrase: false };
}

/** Un octet changé au milieu. */
function tampered(encoded: string): string {
  const changed = fromBase64Url(encoded);
  const middle = changed.length >> 1;
  changed[middle] = (changed[middle] ?? 0) ^ 1;
  return toBase64Url(changed);
}

/** K, l'empreinte d'une clé publique que porte le lien de demande, d'après la documentation. */
function linkKeyOf(publicKey: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash("sha256").update("secret-share/request/v1/link-key").update(publicKey).digest());
}

/** Une invitation que le lien sait déchiffrer, mais pour une clé qui n'est peut-être pas la bonne. */
async function invitationFor(requestKey: Uint8Array<ArrayBuffer>, publicKey: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = Buffer.from(hkdfSync("sha256", requestKey, new Uint8Array(0), "secret-share/request/v1/invitation-key", 32));
  const imported = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = bytes("secret-share/request/v1/invitation");
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, imported, publicKey);
  return toBase64Url(new Uint8Array([...iv, ...new Uint8Array(sealed)]));
}

async function answered(request: NewRequest, id: string, secret: SecretLink): Promise<string> {
  const publicKey = await acceptInvitation(request.requestKey, request.sealed.invitation);
  return sealAnswer({ id, requestKey: request.requestKey }, publicKey, secret);
}

describe("HPKE, en mode PSK", () => {
  /** Vecteur officiel : mode 1, DHKEM(P-256, HKDF-SHA256), HKDF-SHA256, AES-256-GCM. */
  const VECTOR = {
    info: hex("4f6465206f6e2061204772656369616e2055726e"),
    psk: hex("0247fd33b913760fa1fa51e1892d9f307fbe65eb171e8132c2af18555a738b82"),
    pskId: hex("456e6e796e20447572696e206172616e204d6f726961"),
    aad: hex("436f756e742d30"),
    privateKey: hex("dd70766222d5a88e72c247bd8ad9c28ea49125ee463a63902cc6db68c34f76a6"),
    publicKey: hex(
      "04349f377dc7fcbb0d52d09e7caa97f53a1badc59aac6959f74a4f5a965f1015d4eeced4cd89f4b3d06c7a716e741d4a9863d8313843c987b96f756b111080f07c",
    ),
    sealed: hex(
      "04a3cd1fd41bb0915973a14325a6c7612b336630e6c2fd3f3ae5a311bfe950d493155f446f3fc4a45d439073e998624fca9490ac7eca4c312271d8720f8e6d7a74" +
        "1552f6db424acdef53728dbfab35b85266681af9f9c42fa60e30cc858da8eb1fe05437fea881290cdeaad317d0",
    ),
  };

  it("lit le vecteur de test publié avec la RFC 9180", async () => {
    const plain = await hpkeOpen(await importPrivateKey(VECTOR), VECTOR.publicKey, VECTOR, VECTOR.sealed);
    expect(Buffer.from(plain).toString()).toBe("Beauty is truth, truth beauty");
  });

  it("relit ce qu'il écrit, et refuse tout ce qui a changé depuis", async () => {
    const pair = await newKeyPair();
    const privateKey = await importPrivateKey(pair);
    expect(privateKey.extractable).toBe(false);
    const context = { info: bytes("essai"), psk: newMasterSecret(), pskId: bytes("clé 1") };
    const sealed = await hpkeSeal(pair.publicKey, context, bytes("bonjour"));
    expect(Buffer.from(await hpkeOpen(privateKey, pair.publicKey, context, sealed)).toString()).toBe("bonjour");

    const other = await newKeyPair();
    const attempts = [
      hpkeOpen(privateKey, pair.publicKey, { ...context, psk: newMasterSecret() }, sealed),
      hpkeOpen(privateKey, pair.publicKey, { ...context, pskId: bytes("clé 2") }, sealed),
      hpkeOpen(privateKey, pair.publicKey, { ...context, info: bytes("autre") }, sealed),
      hpkeOpen(await importPrivateKey(other), other.publicKey, context, sealed),
      hpkeOpen(privateKey, pair.publicKey, context, sealed.slice(0, 40)),
      hpkeOpen(privateKey, pair.publicKey, context, fromBase64Url(tampered(toBase64Url(sealed)))),
    ];
    await Promise.all(attempts.map((attempt) => expect(attempt).rejects.toThrow(CryptoError)));
  });

  it("tire une clé neuve à chaque message : rien ne se répète entre deux envois du même texte", async () => {
    const { publicKey } = await newKeyPair();
    const context = { info: bytes("essai"), psk: newMasterSecret(), pskId: bytes("clé 1") };
    const send = () => hpkeSeal(publicKey, context, bytes("bonjour"));
    const [first, second] = [await send(), await send()];
    // Tout le reste est pareil : une clé éphémère qui resservirait ferait resservir la clé AES et son nonce.
    expect(toBase64Url(first.slice(0, PUBLIC_KEY_BYTES))).not.toBe(toBase64Url(second.slice(0, PUBLIC_KEY_BYTES)));
    expect(toBase64Url(first.slice(PUBLIC_KEY_BYTES))).not.toBe(toBase64Url(second.slice(PUBLIC_KEY_BYTES)));
  });

  it("refuse une clé éphémère hors de la courbe, nulle, écrite autrement, ou l'opposée de la vraie", async () => {
    const pair = await newKeyPair();
    const privateKey = await importPrivateKey(pair);
    const context = { info: bytes("essai"), psk: newMasterSecret(), pskId: bytes("clé 1") };
    const sealed = await hpkeSeal(pair.publicKey, context, bytes("bonjour"));
    const [x, y] = [sealed.slice(1, 33), sealed.slice(33, 65)];
    const odd = (y[31] ?? 0) % 2;
    // -E a la même abscisse que E, donc le même secret Diffie-Hellman : seul le contexte du KEM les distingue.
    const prime = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
    const opposite = hex((prime - BigInt(`0x${Buffer.from(y).toString("hex")}`)).toString(16).padStart(64, "0"));
    const points = {
      "au hasard": [4, ...crypto.getRandomValues(new Uint8Array(64))],
      nulle: [4, ...new Uint8Array(64)],
      infinie: [...new Uint8Array(65)],
      compressée: [2 + odd, ...x, ...new Uint8Array(32)],
      hybride: [6 + odd, ...x, ...y],
      opposée: [4, ...x, ...opposite],
    };
    for (const [name, point] of Object.entries(points)) {
      const forged = new Uint8Array([...point, ...sealed.slice(65)]);
      await expect(hpkeOpen(privateKey, pair.publicKey, context, forged), name).rejects.toThrow(CryptoError);
    }
  });
});

describe("demande de secret", () => {
  it("rend à qui demande le lien du secret déposé, et à personne d'autre", async () => {
    const request = await newRequest();
    const id = newSecretId();
    const secret = deposited();
    const answer = await answered(request, id, secret);

    const keyring = await openKeyring(request.ownerKey, request.sealed.keyring);
    expect(toBase64Url(keyring.requestKey)).toBe(toBase64Url(request.requestKey));
    expect(await openAnswer(id, keyring, answer)).toEqual(secret);

    // Le lien de demande, même avec tout ce que garde le serveur, n'ouvre pas le trousseau.
    await expect(openKeyring(request.requestKey, request.sealed.keyring)).rejects.toThrow(CryptoError);
    // Une réponse ne passe pas d'une demande à l'autre.
    await expect(openAnswer(newSecretId(), keyring, answer)).rejects.toThrow(CryptoError);
    const other = await newRequest();
    await expect(openAnswer(id, await openKeyring(other.ownerKey, other.sealed.keyring), answer)).rejects.toThrow(CryptoError);
  });

  it("n'envoie au serveur que des tailles fixes et deux empreintes, jamais une clé, même la publique", async () => {
    const request = await newRequest();
    const { invitation, keyring } = request.sealed;
    expect(fromBase64Url(invitation)).toHaveLength(93);
    expect(fromBase64Url(keyring)).toHaveLength(125);
    expect(fromBase64Url(await answered(request, newSecretId(), deposited()))).toHaveLength(155);
    const { tokenHash: answerHash } = await answerToken(request.requestKey);
    const { tokenHash: ownerHash } = await ownerToken(request.ownerKey);
    expect(request.sealed).toEqual({ ownerHash, answerHash, invitation, keyring });
    // De la clé publique se déduit K, celle du lien envoyé : elle ne part que chiffrée.
    const publicKey = await acceptInvitation(request.requestKey, invitation);
    for (const key of [request.requestKey, request.ownerKey, publicKey]) expect(JSON.stringify(request.sealed)).not.toContain(toBase64Url(key));
  });

  it("refuse une clé que le lien ne reconnaît pas : le serveur ne peut pas se glisser entre les deux", async () => {
    const request = await newRequest();
    // Un serveur qui aurait vu passer le lien rechiffre sa propre clé dans l'invitation.
    const { publicKey } = await newKeyPair();
    const invitation = await invitationFor(request.requestKey, publicKey);
    await expect(acceptInvitation(request.requestKey, invitation)).rejects.toThrow("Cette clé n'est pas celle de la demande");
  });

  it("compare cette clé au lien en entier : un octet qui diffère, où qu'il soit, suffit à la refuser", async () => {
    // Quelqu'un qui tirerait des clés jusqu'à ce que presque tout concorde lirait la réponse.
    const { publicKey } = await newKeyPair();
    const right = linkKeyOf(publicKey);
    expect(await acceptInvitation(right, await invitationFor(right, publicKey))).toEqual(publicKey);
    for (const index of right.keys()) {
      const almost = right.with(index, (right[index] ?? 0) ^ 1);
      await expect(acceptInvitation(almost, await invitationFor(almost, publicKey)), `octet ${index}`).rejects.toThrow("Cette clé n'est pas celle de la demande");
    }
  });

  it("refuse une demande dont la clé n'en est pas une, avant qu'on y écrive un secret que personne ne lirait", async () => {
    // Fabriquée sans la page : 65 octets quelconques, et un lien qui en porte bien l'empreinte.
    const publicKey = new Uint8Array([4, ...crypto.getRandomValues(new Uint8Array(64))]);
    const requestKey = linkKeyOf(publicKey);
    await expect(acceptInvitation(requestKey, await invitationFor(requestKey, publicKey))).rejects.toThrow("Cette clé n'en est pas une");
  });

  it("refuse une invitation, un trousseau ou une réponse abîmés, tronqués ou mal écrits", async () => {
    const request = await newRequest();
    const id = newSecretId();
    const answer = await answered(request, id, deposited());
    const keyring = await openKeyring(request.ownerKey, request.sealed.keyring);
    for (const damage of [tampered, (value: string) => value.slice(0, -8), () => "pas du base64url !", () => ""]) {
      await expect(acceptInvitation(request.requestKey, damage(request.sealed.invitation))).rejects.toThrow(CryptoError);
      await expect(openKeyring(request.ownerKey, damage(request.sealed.keyring))).rejects.toThrow(CryptoError);
      await expect(openAnswer(id, keyring, damage(answer))).rejects.toThrow(CryptoError);
    }
  });

  it("n'accepte dans une réponse que le lien d'un secret : pas une adresse, ni un autre lien", async () => {
    const request = await newRequest();
    const id = newSecretId();
    const keyring = await openKeyring(request.ownerKey, request.sealed.keyring);
    const context = { info: bytes("secret-share/request/v1/answer"), psk: request.requestKey, pskId: bytes(id) };
    const seal = async (message: Uint8Array<ArrayBuffer>) => toBase64Url(await hpkeSeal(keyring.publicKey, context, message));
    // 74 octets, comme un vrai lien : seul le contenu diffère.
    for (const message of ["https://ailleurs.exemple/".padEnd(74, "a"), new URL(buildRequestLink(ORIGIN, { id, requestKey: newMasterSecret() })).hash.slice(1)]) {
      await expect(openAnswer(id, keyring, await seal(bytes(message)))).rejects.toThrow("ne contient pas le lien d'un secret");
    }
    await expect(openAnswer(id, keyring, await seal(new Uint8Array(74).fill(0xff)))).rejects.toThrow("ne contient pas le lien d'un secret");
    await expect(sealAnswer({ id, requestKey: request.requestKey }, keyring.publicKey, { ...deposited(), hasPassphrase: true })).rejects.toThrow(RangeError);
  });

  it("se relit avec la cryptographie de Node, comme le dit la documentation", async () => {
    const request = await newRequest();
    const id = newSecretId();
    const secret = deposited();
    const answer = Buffer.from(await answered(request, id, secret), "base64url");
    const derive = (ikm: Uint8Array, name: string) => Buffer.from(hkdfSync("sha256", ikm, new Uint8Array(0), `secret-share/request/v1/${name}`, 32));
    const decrypt = (key: Uint8Array, iv: Uint8Array, aad: string, sealed: Uint8Array) => {
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(Buffer.from(aad));
      decipher.setAuthTag(sealed.subarray(-16));
      return Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
    };

    const sealedRing = Buffer.from(request.sealed.keyring, "base64url");
    const ring = decrypt(derive(request.ownerKey, "keyring-key"), sealedRing.subarray(0, 12), "secret-share/request/v1/keyring", sealedRing.subarray(12));
    const [d, publicKey] = [ring.subarray(0, 32), ring.subarray(32)];
    const requestKey = createHash("sha256").update("secret-share/request/v1/link-key").update(publicKey).digest();
    expect(requestKey.equals(Buffer.from(request.requestKey))).toBe(true);
    const sealedInvitation = Buffer.from(request.sealed.invitation, "base64url");
    const invitation = decrypt(derive(requestKey, "invitation-key"), sealedInvitation.subarray(0, 12), "secret-share/request/v1/invitation", sealedInvitation.subarray(12));
    expect(invitation.equals(publicKey)).toBe(true);

    // HPKE, étape par étape (RFC 9180, § 4.1 et 5.1).
    const jwk = (point: Buffer) => ({ kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") });
    const ephemeral = answer.subarray(0, 65);
    const dh = diffieHellman({
      privateKey: createPrivateKey({ key: { ...jwk(publicKey), d: d.toString("base64url") }, format: "jwk" }),
      publicKey: createPublicKey({ key: jwk(ephemeral), format: "jwk" }),
    });
    const hmac = (key: Uint8Array, ...parts: (string | Uint8Array)[]) => parts.reduce((mac, part) => mac.update(part), createHmac("sha256", key)).digest();
    const kem = Buffer.from("KEM\x00\x10", "latin1");
    const suite = Buffer.from("HPKE\x00\x10\x00\x01\x00\x02", "latin1");
    const none = new Uint8Array(0);
    const one = Buffer.from([1]);
    const shared = hmac(hmac(none, "HPKE-v1", kem, "eae_prk", dh), Buffer.from([0, 32]), "HPKE-v1", kem, "shared_secret", ephemeral, publicKey, one);
    const context = Buffer.concat([one, hmac(none, "HPKE-v1", suite, "psk_id_hash", id), hmac(none, "HPKE-v1", suite, "info_hash", "secret-share/request/v1/answer")]);
    const root = hmac(shared, "HPKE-v1", suite, "secret", requestKey);
    const key = hmac(root, Buffer.from([0, 32]), "HPKE-v1", suite, "key", context, one);
    const nonce = hmac(root, Buffer.from([0, 12]), "HPKE-v1", suite, "base_nonce", context, one).subarray(0, 12);
    const fragment = decrypt(key, nonce, "", answer.subarray(65)).toString();
    expect(fragment).toBe(new URL(buildLink(ORIGIN, secret)).hash.slice(1));
    expect(parseLinkFragment(fragment)).toEqual(secret);
  });
});

describe("liens d'une demande", () => {
  const ID = "4DMitiiOCu-ef8XwyqDKQw";
  const KEY = new Uint8Array(32).map((_, index) => index);
  const request = { id: ID, requestKey: KEY };
  const owner = { id: ID, ownerKey: KEY };

  it("se relisent, avec ou sans « # », et ne se prennent pas l'un pour l'autre", () => {
    const toSend = new URL(buildRequestLink(ORIGIN, request)).hash;
    const toKeep = new URL(buildOwnerLink(ORIGIN, owner)).hash;
    // Valeurs figées : si elles changent, les liens déjà envoyés ne marchent plus.
    expect(toSend).toBe("#d1.4DMitiiOCu-ef8XwyqDKQw.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8.GFv6");
    expect(toKeep).toBe("#r1.4DMitiiOCu-ef8XwyqDKQw.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8.KbBj");
    expect(parseRequestFragment(toSend)).toEqual(request);
    expect(parseOwnerFragment(toKeep.slice(1))).toEqual(owner);
    expect(parseOwnerFragment(toSend)).toBeNull();
    expect(parseRequestFragment(toKeep)).toBeNull();
    for (const fragment of [toSend, toKeep]) {
      expect(parseLinkFragment(fragment)).toBeNull();
      expect(isFollowFragment(fragment)).toBe(false);
    }
  });

  it("se reconnaissent même abîmés, et sont alors refusés", () => {
    const toSend = new URL(buildRequestLink(ORIGIN, request)).hash;
    for (const damaged of [toSend.slice(0, -1), toSend.toLowerCase(), toSend.replace("AAEC", "AAED"), "#d1.", "#d2.x"]) {
      expect(isRequestFragment(damaged), damaged).toBe(true);
      expect(isOwnerFragment(damaged), damaged).toBe(false);
      expect(parseRequestFragment(damaged), damaged).toBeNull();
    }
    for (const other of ["", "#", "#demande", "#d", "#dossier.1", "#v1.x"]) expect(isRequestFragment(other), other).toBe(false);
  });

  it("ne se fabriquent pas avec un identifiant ou une clé mal formés", () => {
    expect(() => buildRequestLink(ORIGIN, { id: "court", requestKey: KEY })).toThrow(RangeError);
    expect(() => buildOwnerLink(ORIGIN, { id: ID, ownerKey: new Uint8Array(31) })).toThrow(RangeError);
  });
});
