/**
 * Des requêtes valides, abîmées au hasard : corps, en-têtes et adresse. Le Worker n'accepte que ce
 * qui a exactement la forme attendue, ne tombe jamais en panne, et rien de ce qu'il refuse ne coûte
 * son secret à personne.
 */
import { describe, expect, inject, it } from "vitest";
import { ownerToken } from "../../src/crypto";
import { tokenOf } from "../../src/crypto/token";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import {
  ANSWER_BYTES,
  ENCRYPTED_RECORD_BYTES,
  FILE_CIPHERTEXT_MAX_BYTES,
  INVITATION_BYTES,
  KEYRING_BYTES,
  PART_BYTES,
  TEXT_CIPHERTEXT_BYTES,
} from "../../src/shared/layout";
import { apiPaths, newSecretId, SECRET_ID_HEADER, type StartedFileResponse } from "../../src/shared/protocol";
import { isCanonical } from "../shared/base64url-cases";
import { damagedBytes, damagedText } from "../shared/damage";
import { type Dice, eachSeed, UNHURRIED } from "../shared/dice";
import { call, type CallResult, createRequest, createTextSecret, JSON_HEADERS, LOCAL, openSecret, postJson, randomToken } from "./support";

const SEED = inject("seed");
const DRAWS = inject("draws");

type Rule = (value: unknown, body: Record<string, unknown>) => boolean;

const random = (size: number) => (dice: Dice) => toBase64Url(dice.bytes(size));
const newToken = random(32);
/** Ce nombre d'octets, en base64url : une seule écriture possible. */
const bytes = (size: number): Rule => (value) => typeof value === "string" && isCanonical(value) && Math.floor((value.length * 3) / 4) === size;
const token = bytes(32);
const optional = (rule: Rule): Rule => (value, body) => (value ?? null) === null || rule(value, body);
const lifetime: Rule = (value) => [3600, 86_400, 604_800].includes(value as number);
const fileSize: Rule = (value) => typeof value === "number" && value > 0 && value % ENCRYPTED_RECORD_BYTES === 0 && value <= FILE_CIPHERTEXT_MAX_BYTES;
const partCount: Rule = (value, { size }) => value === Math.ceil(Number(size) / PART_BYTES);

/** Pour chaque adresse de l'API : un corps valide, et ce que doit être chaque champ. */
const BODIES: Readonly<Record<string, Readonly<Record<string, readonly [valid: (dice: Dice) => unknown, rule: Rule]>>>> = {
  [apiPaths.newText]: {
    tokenHash: [newToken, token],
    followHash: [newToken, optional(token)],
    ttlSeconds: [() => 3600, lifetime],
    ciphertext: [(dice) => random(99)(dice) + "A".repeat(Math.ceil(((TEXT_CIPHERTEXT_BYTES - 99) * 4) / 3)), bytes(TEXT_CIPHERTEXT_BYTES)],
  },
  [apiPaths.newFile]: {
    tokenHash: [newToken, token],
    followHash: [newToken, optional(token)],
    ttlSeconds: [() => 86_400, lifetime],
    size: [() => 3 * ENCRYPTED_RECORD_BYTES, fileSize],
    partCount: [() => 1, partCount],
  },
  [apiPaths.newRequest]: {
    ownerHash: [newToken, token],
    answerHash: [newToken, token],
    invitation: [random(INVITATION_BYTES), bytes(INVITATION_BYTES)],
    keyring: [random(KEYRING_BYTES), bytes(KEYRING_BYTES)],
  },
  [apiPaths.open]: { token: [newToken, token], readerToken: [newToken, token] },
  [apiPaths.received]: { readerToken: [newToken, token] },
  [apiPaths.withdraw]: { followToken: [newToken, token] },
  [apiPaths.requestAnswer]: { token: [newToken, token], answer: [random(ANSWER_BYTES), bytes(ANSWER_BYTES)] },
  [apiPaths.requestCollect]: { token: [newToken, token] },
  [apiPaths.requestCancel]: { token: [newToken, token] },
};

/** Ce que quelqu'un de curieux mettrait dans un champ. */
const STRANGE = [undefined, null, true, 0, -1, 0.5, 1e308, 3601, "", "3600", [], [1], {}, { length: 43 }, "A".repeat(43), "é".repeat(43), "A".repeat(300_000)];

/** Un corps abîmé : dans ce champ, dans son texte, ou dans ses octets ; ou bien écrit, mais trop long. */
function damagedBody(dice: Dice, body: Record<string, unknown>, field: string): Uint8Array<ArrayBuffer> {
  const utf8 = (text: string) => new TextEncoder().encode(text);
  const text = JSON.stringify(body);
  if (dice.oneIn(20)) return utf8(JSON.stringify({ ...body, note: "A".repeat(projectConfig.limits.jsonBodyMaxBytes) }));
  if (dice.oneIn(4)) return damagedBytes(dice, utf8(text));
  if (dice.oneIn(3)) return utf8(damagedText(dice, text));
  const value = body[field];
  const near = typeof value === "string" ? damagedText(dice, value) : Number(value) + dice.pick([-1, -0.5, 1, 2]);
  return utf8(JSON.stringify({ ...body, [field]: dice.oneIn(2) ? near : dice.pick(STRANGE) }));
}

/** Ce corps est-il encore valide, à en croire les seules règles d'au-dessus ? */
function isValid(path: string, sent: Uint8Array): boolean {
  if (sent.byteLength > projectConfig.limits.jsonBodyMaxBytes) return false;
  try {
    const body = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(sent)) as Record<string, unknown> | null;
    return body !== null && Object.entries(BODIES[path] ?? {}).every(([name, [, rule]]) => rule(body[name], body));
  } catch {
    return false;
  }
}

/** Un fichier d'un bloc, annoncé : il attend son seul morceau. */
async function startFile(tokenHash = randomToken()): Promise<string> {
  const { json } = await postJson(apiPaths.newFile, { tokenHash, ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 });
  return (json() as StartedFileResponse).id;
}

const sendPart = (id: string, length = String(ENCRYPTED_RECORD_BYTES)) =>
  call(apiPaths.filePart(1), { id, method: "PUT", headers: { "Content-Length": length }, body: new Uint8Array(ENCRYPTED_RECORD_BYTES) });

/** Un fichier que cette page a ouvert, et peut télécharger. */
async function openedFile(page: string): Promise<string> {
  const { token: opening, tokenHash } = await tokenOf(crypto.getRandomValues(new Uint8Array(32)));
  const id = await startFile(tokenHash);
  await sendPart(id);
  await call(apiPaths.fileComplete, { id, method: "POST" });
  expect((await openSecret(id, opening, page)).response.status).toBe(200);
  return id;
}

/** Un en-tête que lit le Worker : sa vraie valeur, la requête qui le porte, et la réponse attendue pour une valeur donnée. */
interface HeaderCase {
  readonly value: string;
  readonly send: (value: string) => Promise<CallResult>;
  readonly expected: (value: string) => string;
}

/** La réponse en deux mots : son code, et l'état ou l'erreur qu'elle annonce. */
function said({ response, json }: CallResult): string {
  const { state, error } = (response.headers.get("Content-Type")?.startsWith("application/json") === true ? json() : {}) as { state?: string; error?: string };
  return `${response.status} ${state ?? error ?? ""}`.trim();
}

/** Le début d'une entrée abîmée, pour la reconnaître dans un échec. */
const shown = (sent: string | Uint8Array) => JSON.stringify(typeof sent === "string" ? sent : new TextDecoder().decode(sent)).slice(0, 400);

describe("requêtes abîmées au hasard", () => {
  it("un corps n'est accepté que s'il a exactement la forme attendue, et un refus ne coûte rien", UNHURRIED, async () => {
    const secret = await createTextSecret("toujours là");
    const request = await createRequest();
    const everyField = Object.entries(BODIES).flatMap(([path, fields]) => Object.keys(fields).map((field) => [path, field] as const));
    await eachSeed(SEED, 4 * DRAWS, async (dice) => {
      const [path, field] = dice.pick(everyField);
      const body = Object.fromEntries(Object.entries(BODIES[path] ?? {}).map(([name, [valid]]) => [name, valid(dice)]));
      const sent = damagedBody(dice, body, field);
      const valid = isValid(path, sent);
      // Un faux jeton bien formé coûte un essai : celui-là vise un secret qui n'existe pas.
      const target = path.startsWith("/api/request/") ? request.id : secret.id;
      const id = valid ? newSecretId() : target;
      const { response } = await call(path, { method: "POST", headers: JSON_HEADERS, body: sent, id });
      const accepted = ![400, 413].includes(response.status);
      expect({ accepted, failed: response.status >= 500 }, `${response.status} ${path} ${shown(sent)}`).toEqual({ accepted: valid, failed: false });
    });
    expect((await openSecret(secret.id, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: projectConfig.limits.openAttempts - 1 });
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
    expect((await postJson(apiPaths.requestCancel, { token: (await ownerToken(request.ownerKey)).token }, { id: request.id })).json()).toEqual({ state: "gone", reason: "cancelled" });
  });

  it("un en-tête abîmé ne passe pas pour le bon, et ne désigne jamais le secret d'un autre", UNHURRIED, async () => {
    const secret = await createTextSecret("toujours là");
    const page = randomToken();
    const file = await openedFile(page);
    const notify = (headers: Record<string, string>) => call(apiPaths.received, { id: secret.id, method: "POST", headers, body: JSON.stringify({ readerToken: page }) });
    const cases: Readonly<Record<string, HeaderCase>> = {
      [SECRET_ID_HEADER]: {
        value: secret.id,
        send: (value) => call(apiPaths.status, { headers: { [SECRET_ID_HEADER]: value }, origin: null }),
        expected: (value) => {
          if (value === secret.id) return "200 sealed";
          return value.length === 22 && isCanonical(value) ? "200 gone" : "400 invalid-request";
        },
      },
      Authorization: {
        value: `Bearer ${page}`,
        send: (value) => call(apiPaths.download, { id: file, headers: { Authorization: value }, origin: null }),
        expected: (value) => (value === `Bearer ${page}` ? "200" : "404 gone"),
      },
      "Content-Type": {
        value: "application/json; charset=utf-8",
        send: (value) => notify({ "Content-Type": value }),
        expected: (value) => (value.split(";")[0]?.trim().toLowerCase() === "application/json" ? "200" : "400 invalid-request"),
      },
      Origin: {
        value: LOCAL,
        send: (value) => notify({ ...JSON_HEADERS, Origin: value }),
        expected: (value) => (value === LOCAL ? "200" : "403 forbidden"),
      },
      "Content-Length": {
        value: String(ENCRYPTED_RECORD_BYTES),
        send: async (value) => sendPart(await startFile(), value),
        expected: (value) => (Number(value) === ENCRYPTED_RECORD_BYTES ? "204" : "400 invalid-request"),
      },
    };
    await eachSeed(SEED, 4 * DRAWS, async (dice) => {
      const [name, { value, send, expected }] = dice.pick(Object.entries(cases));
      const damaged = damagedText(dice, value).trim();
      // Le reste, ni un navigateur ni le réseau ne le laisseraient passer dans un en-tête.
      if (!/^[\t\x20-\x7e]*$/.test(damaged)) return;
      expect(said(await send(damaged)), `${name} : ${shown(damaged)}`).toBe(expected(damaged));
    });
    expect((await call(apiPaths.status, { id: secret.id, origin: null })).json()).toMatchObject({ state: "sealed" });
  });

  it("une adresse abîmée ne met jamais le service en panne", UNHURRIED, async () => {
    const paths = [...Object.keys(BODIES), apiPaths.status, apiPaths.download, apiPaths.filePart(1), apiPaths.fileComplete, ...Object.values(projectConfig.paths)];
    await eachSeed(SEED, DRAWS, async (dice) => {
      const method = dice.pick(["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"]);
      const path = damagedText(dice, dice.pick(paths));
      if (!URL.canParse(LOCAL + path)) return;
      const { response } = await call(path, { method, id: newSecretId() });
      expect(response.status, `${method} ${shown(path)}`).toBeLessThan(500);
    });
  });
});
