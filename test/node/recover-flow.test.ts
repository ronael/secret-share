/** Retrouver sa demande par le lien qu'on a envoyé, avec une passkey ou une phrase de passe : des deux pages au serveur en mémoire. */
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/client/core/http";
import { type AnswerStore, isClaimable } from "../../src/client/features/answer/store";
import { hasWayBack } from "../../src/client/features/ask/store";
import { parseOwnerFragment, parseRequestFragment } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { newReaderToken } from "../../src/shared/protocol";
import { MemoryPasskeys } from "./support/memory-passkeys";
import type { MemoryRequestServer } from "./support/memory-requests";
import { asked, hashOf, parsed, requestOn } from "./support/request-pages";

const PHRASE = "Café du matin";
const { openAttempts } = projectConfig.limits;

/** Un autre, qui a le lien envoyé, use tous les essais de la phrase. N'importe quel jeton compte : il n'a pas à en taper. */
async function exhaust(requests: MemoryRequestServer, link: string): Promise<void> {
  const { id } = parsed(parseRequestFragment(hashOf(link)));
  for (let left = openAttempts; left > 0; left -= 1) await requests.unlock(id, newReaderToken());
}

/** La page rend bien la clé du lien privé, et rien d'autre. */
function expectRecognized(page: AnswerStore, privateLink: string): void {
  expect(page.get().phase).toEqual({ name: "recognized", ownerKey: parsed(parseOwnerFragment(hashOf(privateLink))).ownerKey });
}

describe("revenir avec une passkey", () => {
  it("rend la demande par le lien envoyé, avant la réponse comme après", async () => {
    const { store, link, privateLink, answerPage, deposit } = await asked();
    expect(requestOn(store).spares).toEqual({ passkey: false, passphrase: false });
    expect((await answerPage(link)).get().ways).toEqual({ passkey: false, passphrase: false });
    expect(await store.addPasskey()).toBe(true);
    expect(store.get().adding).toBeNull();
    expect(hasWayBack(store.get())).toBe(true);
    expect(requestOn(store).spares).toEqual({ passkey: true, passphrase: false });

    const early = await answerPage(link);
    expect(early.get()).toMatchObject({ phase: { name: "waiting" }, ways: { passkey: true, passphrase: false }, claim: null });
    await early.claimWithPasskey();
    expectRecognized(early, privateLink);

    await (await answerPage(link)).deliver(await deposit("le mot de passe du wifi"));
    const late = await answerPage(link);
    expect(late.get()).toMatchObject({ phase: { name: "closed", reason: "answered" }, ways: { passkey: true } });
    await late.claimWithPasskey();
    expectRecognized(late, privateLink);
  });

  it("dit d'ouvrir le lien ailleurs quand ce navigateur ne connaît pas les passkeys", async () => {
    const { store, link, answerPage } = await asked();
    // Celui qu'une messagerie ouvre au-dessus de la conversation, par exemple.
    const inApp = new MemoryPasskeys();
    inApp.available = false;
    expect(isClaimable((await answerPage(link, inApp)).get())).toBe(false);
    await store.addPasskey();
    const page = await answerPage(link, inApp);
    expect(page.get().ways).toEqual({ passkey: "elsewhere", passphrase: false });
    expect(isClaimable(page.get())).toBe(true);
  });

  it("dit que ce n'est pas la bonne passkey, puis accepte la bonne", async () => {
    const { store, link, privateLink, answerPage } = await asked();
    await store.addPasskey();
    const someoneElse = new MemoryPasskeys();
    await someoneElse.own();
    const stranger = await answerPage(link, someoneElse);
    await stranger.claimWithPasskey();
    expect(stranger.get()).toMatchObject({ phase: { name: "waiting" }, claim: { way: "passkey", busy: false, problem: { name: "other-passkey" } } });
    const own = await answerPage(link);
    await own.claimWithPasskey();
    expectRecognized(own, privateLink);
  });

  it("n'envoie rien quand la personne renonce, et le dit des deux côtés", async () => {
    const { store, link, answerPage, passkeys, requests } = await asked();
    for (const refusal of ["cancelled", "unsupported"] as const) {
      passkeys.refuseNext = refusal;
      requests.calls = 0;
      expect(await store.addPasskey()).toBe(false);
      expect(store.get().adding).toEqual({ spare: "passkey", busy: false, problem: refusal });
      expect(hasWayBack(store.get())).toBe(false);
      expect(requests.calls).toBe(0);
    }
    store.forgetProblem();
    expect(store.get().adding).toBeNull();
    await store.addPasskey();
    const page = await answerPage(link);
    passkeys.refuseNext = "cancelled";
    await page.claimWithPasskey();
    expect(page.get()).toMatchObject({ phase: { name: "waiting" }, claim: { problem: { name: "cancelled" } } });
  });

  it("sert à toutes les demandes d'une personne, chacune avec sa clé", async () => {
    const { store, link, privateLink, newPage, answerPage, requests } = await asked();
    const second = newPage();
    await second.create();
    const other = requestOn(second);
    await store.addPasskey();
    await second.addPasskey();
    const [one, two] = [...requests.requests.values()].map(({ passkey }) => passkey);
    expect(one).not.toBe(two);
    for (const request of [{ link, privateLink }, other]) {
      const page = await answerPage(request.link);
      await page.claimWithPasskey();
      expectRecognized(page, request.privateLink);
    }
  });

  it("n'ouvre qu'une fenêtre quand on presse deux fois", async () => {
    const { store, link, answerPage, passkeys } = await asked();
    await Promise.all([store.addPasskey(), store.addPasskey()]);
    expect(passkeys.asked).toBe(1);
    const page = await answerPage(link);
    await Promise.all([page.claimWithPasskey(), page.claimWithPasskey()]);
    expect(passkeys.asked).toBe(2);
  });
});

describe("revenir avec une phrase de passe", () => {
  it("rend la demande, tapée sur un autre clavier ou avec une espace en trop", async () => {
    const { store, link, privateLink, answerPage } = await asked();
    expect(await store.addPassphrase(PHRASE)).toBe(true);
    expect(requestOn(store).spares).toEqual({ passkey: false, passphrase: true });
    const page = await answerPage(link);
    expect(page.get().ways).toEqual({ passkey: false, passphrase: true });
    await page.claimWithPassphrase("  Cafe\u0301 du matin ");
    expectRecognized(page, privateLink);
  });

  it("refuse une phrase trop courte sans rien envoyer", async () => {
    const { store, requests } = await asked();
    requests.calls = 0;
    expect(await store.addPassphrase("  1234567  ")).toBe(false);
    expect(store.get().adding).toEqual({ spare: "passphrase", busy: false, problem: "too-short" });
    expect(hasWayBack(store.get())).toBe(false);
    expect(requests.calls).toBe(0);
  });

  it("compte les essais ; au dernier, la phrase n'ouvre plus rien, mais le lien privé et la passkey si", async () => {
    const { store, link, privateLink, answerPage, askPage } = await asked();
    await store.addPasskey();
    await store.addPassphrase(PHRASE);
    const page = await answerPage(link);
    for (let left = openAttempts - 1; left >= 0; left -= 1) {
      expect(page.get().ways.passphrase).toBe(true);
      await page.claimWithPassphrase(`essai ${left}`);
      expect(page.get().claim).toEqual({ way: "passphrase", busy: false, problem: { name: "wrong-passphrase", attemptsLeft: left } });
    }
    expect(page.get()).toMatchObject({ phase: { name: "waiting" }, ways: { passkey: true, passphrase: "spent" } });
    await page.claimWithPassphrase(PHRASE);
    expect(page.get().phase.name).toBe("waiting");
    expect(requestOn(await askPage(privateLink)).spares).toEqual({ passkey: true, passphrase: "spent" });
    await page.claimWithPasskey();
    expectRecognized(page, privateLink);
  });

  it("ne dit plus que tout est prêt quand un autre a usé les essais, et laisse choisir une nouvelle phrase", async () => {
    const { store, link, privateLink, answerPage, askPage, deposit, requests } = await asked();
    await store.addPassphrase(PHRASE);
    expect(hasWayBack(store.get())).toBe(true);
    await exhaust(requests, link);
    await store.refresh();
    expect(hasWayBack(store.get())).toBe(false);
    // Un onglet rechargé ne retient pas que tout était prêt : il le redemande.
    expect(hasWayBack((await askPage(privateLink, false)).get())).toBe(false);

    // La même ne regagne pas ses essais : la page dit qu'elle est refusée, et non que le service a un problème.
    expect(await store.addPassphrase(PHRASE)).toBe(false);
    expect(store.get().adding).toEqual({ spare: "passphrase", busy: false, problem: "used-up" });
    expect(hasWayBack(store.get())).toBe(false);

    await store.addPassphrase("une autre, plus longue");
    expect(hasWayBack(store.get())).toBe(true);
    expect(hasWayBack((await askPage(privateLink, false)).get())).toBe(true);

    // La réponse arrivée, il n'y a encore que cette page pour l'ouvrir.
    await exhaust(requests, link);
    await (await answerPage(link)).deliver(await deposit("le mot de passe du wifi"));
    await store.refresh();
    expect(store.get().phase.name).toBe("answered");
    expect(hasWayBack(store.get())).toBe(false);
  });

  it("dit à qui revient que sa phrase n'ouvre plus rien, au lieu de se taire", async () => {
    const { store, link, answerPage, deposit, requests } = await asked();
    await store.addPassphrase(PHRASE);
    await exhaust(requests, link);
    const early = await answerPage(link);
    expect(early.get()).toMatchObject({ phase: { name: "waiting" }, ways: { passkey: false, passphrase: "spent" }, claim: null });
    expect(isClaimable(early.get())).toBe(true);
    await early.deliver(await deposit("le mot de passe du wifi"));
    const late = await answerPage(link);
    expect(late.get()).toMatchObject({ phase: { name: "closed", reason: "answered" }, ways: { passphrase: "spent" } });
    expect(isClaimable(late.get())).toBe(true);
  });

  it("oublie l'ancienne phrase quand on en change, essais compris", async () => {
    const { store, link, privateLink, answerPage } = await asked();
    await store.addPassphrase("la toute première");
    const page = await answerPage(link);
    await page.claimWithPassphrase("à côté");
    await store.addPassphrase(PHRASE);
    await page.claimWithPassphrase("la toute première");
    expect(page.get().claim?.problem).toEqual({ name: "wrong-passphrase", attemptsLeft: openAttempts - 1 });
    page.forgetProblem();
    expect(page.get().claim).toBeNull();
    await page.claimWithPassphrase(PHRASE);
    expectRecognized(page, privateLink);
  });
});

describe("pendant qu'on revient, ou qu'on s'y prépare", () => {
  it("dit que la demande a pris fin entre-temps", async () => {
    const { store, link, answerPage, requests } = await asked();
    await store.addPassphrase(PHRASE);
    const page = await answerPage(link);
    requests.expire(parsed(parseRequestFragment(hashOf(link))).id);
    await page.claimWithPassphrase(PHRASE);
    expect(page.get()).toMatchObject({ phase: { name: "closed", reason: "expired", lost: false }, claim: null });
    expect(await store.addPasskey()).toBe(false);
    expect(store.get()).toMatchObject({ phase: { name: "gone", reason: "expired" }, adding: null });
  });

  it("dit la même chose d'une passkey et d'une phrase quand la demande n'en accepte plus aucune, sans en accuser le service", async () => {
    const { store, requests } = await asked();
    vi.spyOn(requests, "keepSpareKey").mockRejectedValue(new ApiError("conflict", 409));
    expect(await store.addPasskey()).toBe(false);
    expect(store.get().adding).toEqual({ spare: "passkey", busy: false, problem: "used-up" });
    expect(await store.addPassphrase(PHRASE)).toBe(false);
    expect(store.get().adding).toEqual({ spare: "passphrase", busy: false, problem: "used-up" });
    expect(hasWayBack(store.get())).toBe(false);
  });

  it("laisse réessayer quand la connexion lâche", async () => {
    const { store, link, privateLink, answerPage, requests } = await asked();
    requests.offline = true;
    expect(await store.addPassphrase(PHRASE)).toBe(false);
    expect(store.get().adding).toMatchObject({ problem: "network" });
    expect(hasWayBack(store.get())).toBe(false);
    requests.offline = false;
    await store.addPassphrase(PHRASE);
    const page = await answerPage(link);
    requests.offline = true;
    await page.claimWithPassphrase(PHRASE);
    expect(page.get()).toMatchObject({ phase: { name: "waiting" }, claim: { problem: { name: "network" } } });
    requests.offline = false;
    await page.claimWithPassphrase(PHRASE);
    expectRecognized(page, privateLink);
  });

  it.each(["refresh", "check"] as const)("ne défait pas ce qu'on vient d'ajouter quand la page redemandait au même moment (%s)", async (question) => {
    const { store, requests } = await asked();
    // Le serveur répond avant de garder la passkey ; sa réponse n'arrive qu'après.
    const collect = requests.collect.bind(requests);
    let adding: Promise<boolean> | null = null;
    requests.collect = async (...asking) => {
      const reply = await collect(...asking);
      adding ??= store.addPasskey();
      await adding;
      return reply;
    };
    await store[question]();
    expect(await adding).toBe(true);
    expect(requestOn(store).spares.passkey).toBe(true);
  });

  it("ne confie au serveur ni la clé, ni la phrase, ni ce que garde la passkey", async () => {
    const { store, privateLink, requests, passkeys } = await asked();
    const sent = vi.spyOn(requests, "keepSpareKey");
    await store.addPasskey();
    await store.addPassphrase(PHRASE);
    // Tout ce qui est parti, et pas seulement ce que le serveur en garde.
    const encoded = expect.stringMatching(/^[\w-]+$/);
    expect(sent.mock.calls.map(([, spare]) => spare)).toEqual([
      { token: encoded, kind: "passkey", spareKey: encoded },
      { token: encoded, kind: "passphrase", spareKey: encoded, tokenHash: encoded },
    ]);
    const known = JSON.stringify([[...requests.requests], sent.mock.calls]);
    for (const bytes of [parsed(parseOwnerFragment(hashOf(privateLink))).ownerKey, await passkeys.read()]) {
      expect(known).not.toContain(Buffer.from(bytes).toString("base64url"));
    }
    expect(known).not.toContain(PHRASE);
  });
});
