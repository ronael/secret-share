/** Suivre un secret qu'on a envoyé, du lien de suivi à l'écran, contre un serveur en mémoire. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/client/core/http";
import { createSecret } from "../../src/client/features/create/usecases/create-secret";
import { CHECK_PATIENCE_MS, CONFIRM_AFTER_MS, FRESH_MS } from "../../src/client/core/watch";
import { createFollowStore, type FollowStore } from "../../src/client/features/follow/store";
import { createFollowed, type Followed } from "../../src/client/features/follow/usecases/follow-secret";
import { createUnsealer } from "../../src/client/features/open/usecases/open-secret";
import { type FollowLink, parseFollowFragment, parseLinkFragment } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { newReaderToken } from "../../src/shared/protocol";
import type { SecretState } from "../../src/shared/secret-state";
import { MemorySecretServer } from "./support/memory-server";

const TTL_SECONDS = 3600;

function parsed<T>(link: T | null): T {
  if (link === null) throw new Error("lien illisible");
  return link;
}

/** Un secret envoyé : le serveur qui le garde, son lien, et son suivi. */
async function sent(text = "le code du portail : 4721") {
  const server = new MemorySecretServer();
  const options = { origin: "https://pli.exemple", archiveName: String, ttlSeconds: TTL_SECONDS, passphrase: null };
  const created = await createSecret(server, { kind: "text", text }, options);
  const link = parsed(parseLinkFragment(new URL(created.link).hash));
  const follow = parsed(parseFollowFragment(new URL(created.followLink).hash));
  return { server, created, link, follow, open: () => createUnsealer(server, link)(null) };
}

async function followedStore(server: MemorySecretServer, follow: FollowLink): Promise<FollowStore> {
  const store = createFollowStore(createFollowed(server, follow));
  await store.check();
  return store;
}

/** Les deux clics de qui veut vraiment effacer. */
async function withdrawForGood(store: FollowStore): Promise<void> {
  store.askToWithdraw();
  vi.advanceTimersByTime(CONFIRM_AFTER_MS);
  await store.withdraw();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("lien de suivi d'un secret envoyé", () => {
  it("ne contient rien qui ouvre le secret, et le serveur n'en garde que l'empreinte", async () => {
    const draws = vi.spyOn(crypto, "getRandomValues");
    const { server, created, link, follow } = await sent();
    expect(follow.id).toBe(link.id);
    const key = new URL(created.link).hash.split(".")[2] ?? "";
    expect(key).toHaveLength(43);
    expect(created.followLink).not.toContain(key);
    expect(created.link).not.toContain(follow.token);
    // Tiré de la clé, ou le même que celui d'ouverture, il laisserait le destinataire se faire passer pour l'expéditeur.
    expect(draws.mock.results.map(({ value }) => toBase64Url(value as Uint8Array))).toContain(follow.token);
    expect(JSON.stringify(server.secrets.get(link.id))).not.toContain(follow.token);
  });

  it("dit que personne ne l'a ouvert, puis qu'il l'a été", async () => {
    const { server, follow, open } = await sent();
    const store = await followedStore(server, follow);
    expect(store.get().phase).toMatchObject({ name: "waiting", info: { kind: "text", expiresAt: Date.now() + TTL_SECONDS * 1000 }, checkedAt: Date.now() });
    await open();
    await store.check();
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });

  it("dit pourquoi il n'est plus là, ou qu'il n'en reste aucune trace", async () => {
    const { server, link, follow } = await sent();
    server.expire(link.id);
    expect((await followedStore(server, follow)).get().phase).toEqual({ name: "gone", reason: "expired" });
    server.secrets.clear();
    expect((await followedStore(server, follow)).get().phase).toEqual({ name: "gone", reason: "unknown" });
  });

  it("ne demande rien au serveur s'il est abîmé", async () => {
    const store = createFollowStore(null);
    await store.check();
    await store.comeBack();
    store.askToWithdraw();
    await store.withdraw();
    expect(store.get().phase).toEqual({ name: "damaged" });
  });
});

describe("effacer un secret envoyé", () => {
  it("demande de confirmer, et ne prend pas un double-clic pour une confirmation", async () => {
    const { server, follow, open } = await sent();
    const store = await followedStore(server, follow);
    // Rien ne s'efface sans la question.
    await store.withdraw();
    store.askToWithdraw();
    await store.withdraw();
    vi.advanceTimersByTime(CONFIRM_AFTER_MS - 1);
    await store.withdraw();
    expect(store.get().phase).toMatchObject({ name: "waiting", asking: null });
    // On peut renoncer.
    store.keep();
    vi.advanceTimersByTime(CONFIRM_AFTER_MS);
    await store.withdraw();
    expect(store.get().phase).toMatchObject({ name: "waiting", confirmingSince: null });

    await withdrawForGood(store);
    expect(store.get().phase).toEqual({ name: "gone", reason: "withdrawn" });
    await expect(open()).rejects.toMatchObject({ code: "gone", reason: "withdrawn" });
  });

  it("dit qu'il est trop tard si quelqu'un vient de l'ouvrir", async () => {
    const { server, follow, open } = await sent();
    const store = await followedStore(server, follow);
    expect(await open()).toMatchObject({ kind: "text" });
    await withdrawForGood(store);
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });

  it("se redemande sans risque quand la réponse s'est perdue", async () => {
    const { server, follow } = await sent();
    const store = await followedStore(server, follow);
    server.loseNextAnswer = "withdraw";
    await withdrawForGood(store);
    // La question reste posée : il suffit de confirmer de nouveau.
    expect(store.get().phase).toMatchObject({ name: "waiting", asking: null, failure: { question: "erase", problem: "network" } });
    await store.withdraw();
    expect(store.get().phase).toEqual({ name: "gone", reason: "withdrawn" });
  });

  it("n'efface rien avec un jeton que le serveur ne reconnaît pas", async () => {
    const { server, link, open } = await sent();
    const store = await followedStore(server, { id: link.id, token: newReaderToken() });
    await withdrawForGood(store);
    expect(store.get().phase).toMatchObject({ name: "waiting", failure: { question: "erase", problem: "refused" } });
    // Le destinataire a encore tous ses essais.
    expect(server.secrets.get(link.id)?.attemptsLeft).toBe(projectConfig.limits.openAttempts);
    expect(await open()).toMatchObject({ kind: "text" });
  });

  it("n'attend pas la fin d'une vérification, dont la réponse tardive ne défait rien", async () => {
    let answerCheck: ((state: SecretState) => void) | undefined;
    const sealed: SecretState = { state: "sealed", info: { kind: "text", expiresAt: 1 } };
    const followed: Followed = {
      check: vi
        .fn<Followed["check"]>()
        .mockResolvedValueOnce(sealed)
        .mockImplementationOnce(() => new Promise((resolve) => (answerCheck = resolve))),
      withdraw: async () => ({ state: "gone", reason: "withdrawn" }),
    };
    const store = createFollowStore(followed);
    await store.check();
    const slow = store.check();
    await withdrawForGood(store);
    expect(store.get().phase).toEqual({ name: "gone", reason: "withdrawn" });
    answerCheck?.(sealed);
    // Rien à en dire non plus : « toujours pas ouvert » serait la réponse d'avant l'effacement.
    expect(await slow).toBe(false);
    expect(store.get().phase).toEqual({ name: "gone", reason: "withdrawn" });
  });

  it("ne vérifie rien pendant l'effacement, et ne laisse pas croire le contraire", async () => {
    let answerWithdraw: ((state: SecretState) => void) | undefined;
    const check = vi.fn<Followed["check"]>().mockResolvedValue({ state: "sealed", info: { kind: "text", expiresAt: 1 } });
    const store = createFollowStore({ check, withdraw: () => new Promise((resolve) => (answerWithdraw = resolve)) });
    await store.check();
    const erasing = withdrawForGood(store);
    expect(store.get().phase).toMatchObject({ name: "waiting", asking: "erase" });
    // Le secret vient peut-être d'être ouvert : seule la réponse attendue le dira.
    expect(await store.check()).toBe(false);
    expect(check).toHaveBeenCalledTimes(1);
    answerWithdraw?.({ state: "gone", reason: "opened" });
    await erasing;
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });
});

describe("page de suivi", () => {
  it("dit qu'elle attend quand le serveur tarde, puis qu'elle ne sait rien s'il ne répond pas", async () => {
    const { server, follow } = await sent();
    let fail: ((error: Error) => void) | undefined;
    const followed = createFollowed(server, follow);
    const store = createFollowStore({ ...followed, check: () => new Promise((_resolve, reject) => (fail = reject)) });
    const first = store.check();
    vi.advanceTimersByTime(CHECK_PATIENCE_MS - 1);
    expect(store.get().phase).toEqual({ name: "checking", slow: false });
    vi.advanceTimersByTime(1);
    expect(store.get().phase).toEqual({ name: "checking", slow: true });
    fail?.(new ApiError("network", 0));
    await first;
    expect(store.get().phase).toEqual({ name: "unreachable", problem: "network", asking: false });
  });

  it("dit que le service est en panne quand il répond par une erreur, et non que la connexion manque", async () => {
    const { server, follow } = await sent();
    const status = vi.spyOn(server, "status");
    for (const [code, problem] of [["unavailable", "server"], ["throttled", "throttled"]] as const) {
      status.mockRejectedValueOnce(new ApiError(code, 503));
      expect((await followedStore(server, follow)).get().phase).toEqual({ name: "unreachable", problem, asking: false });
    }
  });

  it("garde ce qu'elle savait, avec son heure, quand le serveur ne répond plus", async () => {
    const { server, follow } = await sent();
    const store = await followedStore(server, follow);
    const checkedAt = Date.now();
    vi.advanceTimersByTime(60_000);
    server.offline = true;
    expect(await store.check()).toBe(false);
    expect(store.get().phase).toMatchObject({ name: "waiting", checkedAt, asking: null, failure: { question: "check", problem: "network" } });
    server.offline = false;
    expect(await store.check()).toBe(true);
    expect(store.get().phase).toMatchObject({ name: "waiting", checkedAt: Date.now(), failure: null });
  });

  it("redemande quand on y revient, si la réponse date un peu, sans retirer la confirmation affichée", async () => {
    const { server, follow, open } = await sent();
    const status = vi.spyOn(server, "status");
    const store = await followedStore(server, follow);
    vi.advanceTimersByTime(FRESH_MS - 1);
    await store.comeBack();
    expect(status).toHaveBeenCalledTimes(1);
    store.askToWithdraw();
    vi.advanceTimersByTime(1);
    await store.comeBack();
    expect(status).toHaveBeenCalledTimes(2);
    expect(store.get().phase).toMatchObject({ name: "waiting", checkedAt: Date.now() });
    expect(store.get().phase).not.toMatchObject({ confirmingSince: null });
    // Ouvert entre-temps, il n'y a plus rien à confirmer.
    await open();
    vi.advanceTimersByTime(FRESH_MS);
    await store.comeBack();
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });
});
