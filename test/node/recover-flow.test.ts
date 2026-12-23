/** Retrouver sa demande par le lien qu'on a envoyé, avec une passkey ou une phrase de passe : des deux pages au serveur en mémoire. */
import { describe, expect, it } from "vitest";
import type { AnswerStore } from "../../src/client/features/answer/store";
import { parseOwnerFragment, parseRequestFragment } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { MemoryPasskeys } from "./support/memory-passkeys";
import { asked, hashOf, parsed, requestOn } from "./support/request-pages";

const PHRASE = "Café du matin";
const { openAttempts } = projectConfig.limits;

/** La page rend bien la clé du lien privé, et rien d'autre. */
function expectRecognized(page: AnswerStore, privateLink: string): void {
  expect(page.get().phase).toEqual({ name: "recognized", ownerKey: parsed(parseOwnerFragment(hashOf(privateLink))).key });
}

describe("revenir avec une passkey", () => {
  it("rend la demande par le lien envoyé, avant la réponse comme après", async () => {
    const { store, link, privateLink, answerPage, deposit } = await asked();
    expect(requestOn(store).spares).toEqual({ passkey: false, passphrase: false });
    expect((await answerPage(link)).get().ways).toEqual({ passkey: false, passphrase: false });
    expect(await store.addPasskey()).toBe(true);
    expect(store.get()).toMatchObject({ kept: true, adding: null });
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

  it("n'en propose pas sans navigateur capable, ni quand la demande n'en a pas", async () => {
    const { store, link, answerPage } = await asked();
    await store.addPasskey();
    const old = new MemoryPasskeys();
    old.available = false;
    expect((await answerPage(link, old)).get().ways).toEqual({ passkey: false, passphrase: false });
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
      expect(store.get()).toMatchObject({ kept: false, adding: { spare: "passkey", busy: false, problem: refusal } });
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
    expect(store.get()).toMatchObject({ kept: false, adding: { spare: "passphrase", busy: false, problem: "too-short" } });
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
    expect(page.get()).toMatchObject({ phase: { name: "waiting" }, ways: { passkey: true, passphrase: false } });
    await page.claimWithPassphrase(PHRASE);
    expect(page.get().phase.name).toBe("waiting");
    expect(requestOn(await askPage(privateLink)).spares).toEqual({ passkey: true, passphrase: false });
    await page.claimWithPasskey();
    expectRecognized(page, privateLink);
    // Chaque phrase essayée coûte 600 000 tours de calcul : sur une machine occupée, cinq secondes n'y suffisent pas.
  }, 30_000);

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

  it("laisse réessayer quand la connexion lâche", async () => {
    const { store, link, privateLink, answerPage, requests } = await asked();
    requests.offline = true;
    expect(await store.addPassphrase(PHRASE)).toBe(false);
    expect(store.get()).toMatchObject({ kept: false, adding: { problem: "network" } });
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

  it("ne défait pas ce qu'on vient d'ajouter quand la page redemandait au même moment", async () => {
    const { store, requests } = await asked();
    // Le serveur répond avant de garder la passkey ; sa réponse n'arrive qu'après.
    const collect = requests.collect.bind(requests);
    let adding: Promise<boolean> | null = null;
    requests.collect = async (...asking) => {
      const reply = await collect(...asking);
      adding = store.addPasskey();
      await adding;
      return reply;
    };
    await store.refresh();
    expect(await adding).toBe(true);
    expect(requestOn(store).spares.passkey).toBe(true);
  });

  it("ne confie au serveur ni la clé, ni la phrase, ni ce que garde la passkey", async () => {
    const { store, privateLink, requests, passkeys } = await asked();
    await store.addPasskey();
    await store.addPassphrase(PHRASE);
    const known = JSON.stringify([...requests.requests]);
    for (const bytes of [parsed(parseOwnerFragment(hashOf(privateLink))).key, await passkeys.read()]) {
      expect(known).not.toContain(Buffer.from(bytes).toString("base64url"));
    }
    expect(known).not.toContain(PHRASE);
  });
});
