/** Ce qu'écrit un secret, compté du début à la fin sur de vrais objets : au-delà de l'offre gratuite, tout le service s'arrête. */
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveSecretKeys, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { DAY_MS } from "../../src/shared/day";
import { ENCRYPTED_RECORD_BYTES, TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";
import { newSecretId } from "../../src/shared/protocol";
import { dailyBudget } from "../../src/worker/objects";
import type { NewTextInput } from "../../src/worker/secret-box";
import { WRITES_PER_PART, WRITES_PER_SECRET } from "../shared/writes";
import { randomToken, stubFor } from "./support";

type NewSecret = Omit<NewTextInput, "ciphertext">;

const { creations, bytes } = projectConfig.limits.daily;
const daily = { creations, bytes };

afterEach(() => void vi.useRealTimers());

/** Compte dès maintenant ce qu'écrit cet objet ; rend de quoi lire le compte. */
async function writesOf(stub: DurableObjectStub<Rpc.DurableObjectBranded>): Promise<() => number> {
  const spies = await runInDurableObject(stub, (_instance, { storage }) => [vi.spyOn(storage.kv, "put"), vi.spyOn(storage, "setAlarm"), vi.spyOn(storage, "deleteAll")]);
  return () => spies.reduce((total, { mock }) => total + mock.calls.length, 0);
}

/** La plus longue vie d'un secret déposé : quatre erreurs, la bonne phrase, quatre erreurs encore, puis tout s'efface, et la trace aussi. */
async function live(id: string, token: string) {
  const box = stubFor(id);
  const reader = randomToken();
  const fail = async () => {
    for (let time = 0; time < projectConfig.limits.openAttempts - 1; time++) {
      const wrong = randomToken();
      // Redonné après une coupure, il n'écrit rien : insister ne doit pas épuiser les écritures du service.
      for (let sent = 0; sent < 3; sent++) expect(await box.open(wrong, reader)).toMatchObject({ status: "bad-token" });
    }
  };
  await fail();
  expect(await box.open(token, reader)).not.toMatchObject({ status: "bad-token" });
  await fail();
  expect(await box.received(reader)).toBe(true);
  // Le terme de la trace passe, et l'alarme vide l'objet.
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 40 * DAY_MS });
  expect(await runDurableObjectAlarm(box)).toBe(true);
}

/** Dépose un secret dans son objet, sans passer par le Worker, qui en choisirait l'identifiant : on compte dès sa création. */
const DEPOSITS = {
  async text(common: NewSecret) {
    return stubFor(common.id).createText({ ...common, ciphertext: new Uint8Array(TEXT_CIPHERTEXT_BYTES) });
  },
  async file(common: NewSecret) {
    const box = stubFor(common.id);
    await box.createFile({ ...common, size: ENCRYPTED_RECORD_BYTES, partCount: 1 });
    const part = await box.beginPart(1, ENCRYPTED_RECORD_BYTES, daily);
    if (part.status !== "ok") throw new Error(part.status);
    const { etag } = await env.BLOBS.resumeMultipartUpload(part.key, part.uploadId).uploadPart(1, new Uint8Array(ENCRYPTED_RECORD_BYTES));
    await box.recordPart(1, etag);
    return box.completeFile();
  },
};

/** Tout ce qu'écrit ce secret dans son objet. */
async function writesInALife(deposit: (common: NewSecret) => Promise<{ status: string }>): Promise<number> {
  const { token, tokenHash } = await deriveSecretKeys(newMasterSecret());
  const id = newSecretId();
  const written = await writesOf(stubFor(id));
  expect(await deposit({ id, tokenHash, followHash: null, ttlSeconds: 3600 })).toMatchObject({ status: "created" });
  await live(id, token);
  vi.useRealTimers();
  return written();
}

describe("écritures dans les Durable Objects", () => {
  it("n'en fait pas plus que prévu pour un texte, ni pour un fichier, même avec toutes les erreurs permises", async () => {
    // La première création du jour pose aussi l'alarme du compteur : on compte à partir de la suivante.
    const budget = dailyBudget(env, "2036-01-01");
    await budget.reserve(0, daily);
    const counted = await writesOf(budget);
    await budget.reserve(0, daily);
    await budget.countEnding("opened");
    expect(counted()).toBe(2);
    await budget.receive(ENCRYPTED_RECORD_BYTES, daily);
    expect(counted()).toBe(3);

    expect(await writesInALife(DEPOSITS.text)).toBe(20);
    // Avec les deux qu'écrit là son seul morceau.
    expect(await writesInALife(DEPOSITS.file)).toBe(23);
    // Le pire des deux, et le compteur du jour.
    expect([WRITES_PER_SECRET, WRITES_PER_PART]).toEqual([21 + 2, 2 + 1]);
  });
});
