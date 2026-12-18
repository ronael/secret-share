import { beforeAll, describe, expect, it } from "vitest";
import { toBase64Url } from "../../src/shared/base64url";
import { AccessKeyCache, verifyAccessJwt } from "../../src/worker/access";

const SETTINGS = { teamDomain: "mon-equipe.cloudflareaccess.com", audience: "aud-123" };
const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);
const SECONDS = NOW / 1000;

let privateKey: CryptoKey;
let publicJwk: JsonWebKey;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  privateKey = pair.privateKey;
  publicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
});

function encodePart(value: unknown): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

async function sign(payload: Record<string, unknown>, header: Record<string, unknown> = { alg: "RS256", kid: "k1" }) {
  const signed = `${encodePart(header)}.${encodePart(payload)}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(signed));
  return `${signed}.${toBase64Url(new Uint8Array(signature))}`;
}

function validClaims(): Record<string, unknown> {
  return {
    aud: [SETTINGS.audience],
    iss: `https://${SETTINGS.teamDomain}`,
    sub: "c0ffee",
    email: "moi@exemple.test",
    iat: SECONDS - 10,
    nbf: SECONDS - 10,
    exp: SECONDS + 600,
  };
}

function cache() {
  let calls = 0;
  const keys = new AccessKeyCache(async () => {
    calls += 1;
    return [{ kid: "k1", kty: "RSA", n: publicJwk.n ?? "", e: publicJwk.e ?? "" }];
  });
  return { keys, calls: () => calls };
}

describe("jeton Cloudflare Access", () => {
  it("accepte un jeton valide et donne l'identité", async () => {
    const identity = await verifyAccessJwt(await sign(validClaims()), SETTINGS, cache().keys, NOW);
    expect(identity).toEqual({ subject: "c0ffee", email: "moi@exemple.test" });
  });

  it("accepte une audience donnée seule", async () => {
    const token = await sign({ ...validClaims(), aud: SETTINGS.audience });
    expect(await verifyAccessJwt(token, SETTINGS, cache().keys, NOW)).not.toBeNull();
  });

  it.each([
    ["une autre audience", { aud: ["autre"] }],
    ["un autre émetteur", { iss: "https://autre.cloudflareaccess.com" }],
    ["un jeton expiré", { exp: SECONDS - 120 }],
    ["un jeton pas encore valable", { nbf: SECONDS + 120 }],
    ["un jeton sans date d'expiration", { exp: undefined }],
    ["un jeton sans sujet", { sub: "" }],
  ])("refuse %s", async (_label, change) => {
    const token = await sign({ ...validClaims(), ...change });
    expect(await verifyAccessJwt(token, SETTINGS, cache().keys, NOW)).toBeNull();
  });

  it("refuse les algorithmes autres que RS256, dont « none »", async () => {
    const claims = validClaims();
    expect(await verifyAccessJwt(await sign(claims, { alg: "HS256", kid: "k1" }), SETTINGS, cache().keys, NOW)).toBeNull();
    const unsigned = `${encodePart({ alg: "none", kid: "k1" })}.${encodePart(claims)}.`;
    expect(await verifyAccessJwt(unsigned, SETTINGS, cache().keys, NOW)).toBeNull();
  });

  it("refuse une signature qui ne correspond pas au contenu", async () => {
    const [header, , signature] = (await sign(validClaims())).split(".");
    const forged = `${header}.${encodePart({ ...validClaims(), sub: "intrus" })}.${signature}`;
    expect(await verifyAccessJwt(forged, SETTINGS, cache().keys, NOW)).toBeNull();
  });

  it("refuse une clé inconnue sans redemander les clés à chaque fois", async () => {
    const { keys, calls } = cache();
    const token = await sign(validClaims(), { alg: "RS256", kid: "inconnue" });
    expect(await verifyAccessJwt(token, SETTINGS, keys, NOW)).toBeNull();
    expect(await verifyAccessJwt(token, SETTINGS, keys, NOW + 1000)).toBeNull();
    expect(calls()).toBe(1);
  });

  it.each(["", "a.b", "a.b.c.d", "!!!.###.$$$"])("refuse le jeton mal formé %j", async (token) => {
    expect(await verifyAccessJwt(token, SETTINGS, cache().keys, NOW)).toBeNull();
  });

  it("refuse tout tant que l'équipe Access n'est pas réglée", async () => {
    const token = await sign(validClaims());
    expect(await verifyAccessJwt(token, { teamDomain: "a-renseigner", audience: "x" }, cache().keys, NOW)).toBeNull();
    expect(await verifyAccessJwt(token, { ...SETTINGS, audience: "" }, cache().keys, NOW)).toBeNull();
  });
});
