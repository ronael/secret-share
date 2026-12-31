/** Demander un secret, puis y répondre : les deux pages, du lien à l'écran, contre un serveur en mémoire. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/client/core/http";
import { CONFIRM_AFTER_MS, FRESH_MS } from "../../src/client/core/watch";
import { type AnswerStore, createAnswerStore, DELIVERY_ATTEMPTS, DELIVERY_PAUSE_MS } from "../../src/client/features/answer/store";
import { type AskStore, hasWayBack, longestPause, whenAnswered } from "../../src/client/features/ask/store";
import { newRequest, parseLinkFragment, parseOwnerFragment, parseRequestFragment } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { asked, hashOf, parsed, requestOn, service } from "./support/request-pages";

const { requestSeconds } = projectConfig.limits;

/** Les deux clics de qui veut vraiment annuler. */
async function cancelForGood(store: AskStore): Promise<void> {
  store.askToCancel();
  vi.advanceTimersByTime(CONFIRM_AFTER_MS);
  await store.cancel();
}

/** Envoie, en laissant passer les pauses entre les essais. */
async function patiently(sending: Promise<void>): Promise<void> {
  const state = { sent: false };
  const ended = sending.then(() => {
    state.sent = true;
  });
  while (!state.sent) await vi.advanceTimersByTimeAsync(DELIVERY_PAUSE_MS);
  await ended;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("demander un secret", () => {
  it("donne un lien à envoyer et un lien à garder, dont le serveur ne connaît aucune clé", async () => {
    const { store, link, privateLink, requests } = await asked();
    expect(store.get()).toMatchObject({ fresh: true, copied: false, phase: { name: "waiting", info: { expiresAt: Date.now() + requestSeconds * 1000 } } });
    const toSend = parsed(parseRequestFragment(hashOf(link)));
    const toKeep = parsed(parseOwnerFragment(hashOf(privateLink)));
    expect(toKeep.id).toBe(toSend.id);
    const known = JSON.stringify([...requests.requests]);
    for (const key of [toSend.requestKey, toKeep.ownerKey]) expect(known).not.toContain(Buffer.from(key).toString("base64url"));
    expect(link).not.toContain(Buffer.from(toKeep.ownerKey).toString("base64url"));
  });

  it("se retrouve par son lien privé, avec le même lien à envoyer", async () => {
    const { askPage, link, privateLink } = await asked();
    const back = await askPage(privateLink);
    expect(back.get()).toMatchObject({ fresh: false, copied: true });
    expect(requestOn(back)).toMatchObject({ link, privateLink });
  });

  it("sait si l'on est venu par le lien privé, que quelqu'un d'autre a pu donner, ou si la demande est de cet onglet", async () => {
    const { store, askPage, privateLink } = await asked();
    expect((await askPage(privateLink)).get().byPrivateLink).toBe(true);
    // Créée ici, puis retrouvée par l'onglet, lien privé copié ou non.
    expect(store.get().byPrivateLink).toBe(false);
    for (const copied of [true, false]) expect((await askPage(privateLink, copied)).get()).toMatchObject({ byPrivateLink: false, copied });
  });

  it("rend la réponse à qui l'attend, et le secret s'ouvre", async () => {
    const { store, link, answerPage, deposit, read } = await asked();
    const answer = await answerPage(link);
    expect(answer.get().phase).toMatchObject({ name: "waiting", info: { expiresAt: Date.now() + requestSeconds * 1000 } });
    await answer.deliver(await deposit("le mot de passe du wifi"));
    expect(answer.get().phase).toEqual({ name: "delivered" });

    await store.refresh();
    const { phase } = store.get();
    if (phase.name !== "answered") throw new Error(`demande « ${phase.name} »`);
    expect(await read(phase.secret)).toMatchObject({ kind: "text", text: "le mot de passe du wifi" });
  });

  it("redemande moins souvent les jours où le serveur le conseille, et ne se fie pas à une pause qui n'en est pas une", async () => {
    const { store, requests } = await asked();
    const [quarter, hour] = [15 * 60_000, 3_600_000];
    expect(longestPause(store.get())).toBe(quarter);
    for (const [told, pause] of [[3600, hour], [300, quarter], [7200, 2 * hour], [undefined, quarter], [3600, hour], ["7200", quarter], [-7200, quarter], [null, quarter]] as const) {
      requests.pauseSeconds = told;
      await store.refresh();
      expect(longestPause(store.get()), String(told)).toBe(pause);
    }
  });

  it("ne suit plus ce conseil après une question sans réponse, ni au-delà de la fin de la demande", async () => {
    const { store, requests } = await asked();
    const [quarter, hour] = [15 * 60_000, 3_600_000];
    const after = async (ms: number) => {
      vi.advanceTimersByTime(ms);
      await store.refresh();
      return longestPause(store.get());
    };
    requests.pauseSeconds = 3600;
    expect(await after(0)).toBe(hour);
    requests.offline = true;
    expect(await after(hour)).toBe(quarter);
    requests.offline = false;
    expect(await after(quarter)).toBe(hour);
    // Il reste vingt minutes, puis cinq.
    expect(await after(requestSeconds * 1000 - hour - quarter - 20 * 60_000)).toBe(20 * 60_000);
    expect(await after(quarter)).toBe(quarter);
  });

  it("change de titre une fois le lien parti, quand on revient sur la page", async () => {
    const { store } = await asked();
    await store.comeBack();
    expect(store.get().fresh).toBe(true);
    store.linkTaken();
    expect(store.get().fresh).toBe(true);
    await store.comeBack();
    expect(store.get().fresh).toBe(false);
  });

  it("n'avertit plus en quittant la page une fois le lien privé copié", async () => {
    const { store } = await asked();
    expect(hasWayBack(store.get())).toBe(false);
    store.linkKept();
    expect(hasWayBack(store.get())).toBe(true);
  });

  it("s'annule en deux clics, et personne n'y répond plus", async () => {
    const { store, link, answerPage } = await asked();
    store.askToCancel();
    await store.cancel();
    expect(store.get().phase.name).toBe("waiting");
    await cancelForGood(store);
    expect(store.get().phase).toEqual({ name: "gone", reason: "cancelled" });
    expect((await answerPage(link)).get().phase).toEqual({ name: "closed", reason: "cancelled", lost: false });
  });

  it("montre la réponse quand on annule trop tard", async () => {
    const { store, link, answerPage, deposit, read } = await asked();
    await (await answerPage(link)).deliver(await deposit("arrivé juste avant"));
    await cancelForGood(store);
    const { phase } = store.get();
    if (phase.name !== "answered") throw new Error(`demande « ${phase.name} »`);
    expect(await read(phase.secret)).toMatchObject({ text: "arrivé juste avant" });
  });

  it("dit pourquoi la demande n'a pas pu être créée, et laisse recommencer", async () => {
    const { requests, newPage } = service();
    const store = newPage();
    requests.offline = true;
    await store.create();
    expect(store.get().phase).toEqual({ name: "start", creating: false, problem: "network" });
    requests.offline = false;
    const create = vi.spyOn(requests, "create");
    for (const problem of ["daily-limit", "line-limit", "rate-limited", "throttled", "quota", "blocked", "session-expired"] as const) {
      create.mockRejectedValueOnce(new ApiError(problem, 503));
      await store.create();
      expect(store.get().phase).toMatchObject({ problem });
    }
    await Promise.all([store.create(), store.create()]);
    expect(store.get().phase.name).toBe("waiting");
    expect(requests.requests.size).toBe(1);
  });

  it("dit qu'elle a expiré, ou qu'il n'en reste aucune trace", async () => {
    const { askPage, privateLink, requests } = await asked();
    requests.expire(parsed(parseOwnerFragment(hashOf(privateLink))).id);
    expect((await askPage(privateLink)).get().phase).toEqual({ name: "gone", reason: "expired" });
    requests.requests.clear();
    expect((await askPage(privateLink)).get().phase).toEqual({ name: "gone", reason: "unknown" });
  });

  it("ne fait pas confiance à un trousseau ou à une réponse que le serveur aurait changés", async () => {
    const { askPage, answerPage, deposit, link, privateLink, requests } = await asked();
    await (await answerPage(link)).deliver(await deposit("le vrai secret"));
    const { sealed } = await newRequest();
    const [stored] = requests.requests.values();
    if (stored === undefined) throw new Error("demande perdue");
    const { keyring, answer } = stored;
    stored.keyring = sealed.keyring;
    expect((await askPage(privateLink)).get().phase).toEqual({ name: "unreadable" });
    stored.keyring = keyring;
    stored.answer = `${answer?.slice(0, 40)}${answer?.slice(40, 44) === "AAAA" ? "BBBB" : "AAAA"}${answer?.slice(44)}`;
    expect((await askPage(privateLink)).get().phase).toEqual({ name: "unreadable" });
  });

  it("ne demande rien au serveur quand le lien privé est abîmé, ou parti dans l'adresse", async () => {
    const { requests, newPage } = service();
    for (const arrival of ["damaged", "exposed"] as const) {
      const store = newPage(arrival);
      await store.check();
      await store.comeBack();
      await store.refresh();
      expect(store.get().phase).toEqual({ name: arrival });
    }
    expect(requests.calls).toBe(0);
  });
});

describe("répondre à une demande", () => {
  it("garde la première réponse ; la seconde est prévenue, et son secret effacé", async () => {
    const { store, link, answerPage, deposit, read, secrets } = await asked();
    const [first, second] = [await answerPage(link), await answerPage(link)];
    await first.deliver(await deposit("le vrai"));
    const late = await deposit("trop tard");
    await second.deliver(late);
    expect(second.get().phase).toEqual({ name: "closed", reason: "answered", lost: true });
    expect(await secrets.status(parsed(parseLinkFragment(hashOf(late.link))).id)).toEqual({ state: "gone", reason: "withdrawn" });

    await store.check();
    const { phase } = store.get();
    if (phase.name !== "answered") throw new Error(`demande « ${phase.name} »`);
    expect(await read(phase.secret)).toMatchObject({ text: "le vrai" });
  });

  it("dit dès l'arrivée, ou en revenant sur la page, que quelqu'un a répondu", async () => {
    const { link, answerPage, deposit } = await asked();
    const open = await answerPage(link);
    await (await answerPage(link)).deliver(await deposit("envoyé d'ailleurs"));
    expect((await answerPage(link)).get().phase).toEqual({ name: "closed", reason: "answered", lost: false });
    await open.comeBack();
    expect(open.get().phase).toEqual({ name: "closed", reason: "answered", lost: false });
  });

  it("dit que le secret n'est pas parti si la demande prend fin pendant qu'on chiffre", async () => {
    const { store, link, answerPage, deposit } = await asked();
    const answer = await answerPage(link);
    await cancelForGood(store);
    await answer.comeBack();
    expect(answer.get().phase).toEqual({ name: "closed", reason: "cancelled", lost: false });
    const shown: string[] = [];
    answer.subscribe(() => shown.push(answer.get().phase.name));
    await answer.deliver(await deposit("trop tard"));
    expect(answer.get().phase).toEqual({ name: "closed", reason: "cancelled", lost: true });
    expect(shown).not.toContain("delivering");
  });

  it("renvoie la même réponse quand la connexion a coupé, sans que le serveur en voie deux", async () => {
    const { store, link, answerPage, deposit, requests } = await asked();
    const answer = await answerPage(link);
    requests.loseNext = "answer";
    await patiently(answer.deliver(await deposit("envoyé une fois")));
    expect(answer.get().phase).toEqual({ name: "delivered" });
    await store.check();
    expect(store.get().phase.name).toBe("answered");
  });

  it("n'envoie qu'une réponse quand deux envois se croisent : le second effacerait sinon le secret du premier", async () => {
    const { store, link, answerPage, deposit, read } = await asked();
    const answer = await answerPage(link);
    const secret = await deposit("envoyé une fois");
    await Promise.all([answer.deliver(secret), answer.deliver(secret)]);
    expect(answer.get().phase).toEqual({ name: "delivered" });
    await store.check();
    const { phase } = store.get();
    if (phase.name !== "answered") throw new Error(`demande « ${phase.name} »`);
    expect(await read(phase.secret)).toMatchObject({ text: "envoyé une fois" });
  });

  it("abandonne après quelques essais, puis aboutit quand la personne réessaie", async () => {
    const { link, answerPage, deposit, requests } = await asked();
    const answer = await answerPage(link);
    const secret = await deposit("à renvoyer");
    requests.offline = true;
    requests.calls = 0;
    await patiently(answer.deliver(secret));
    expect(requests.calls).toBe(DELIVERY_ATTEMPTS);
    expect(answer.get().phase).toEqual({ name: "undelivered", problem: "network", trying: false });

    await patiently(answer.retry());
    expect(answer.get().phase).toMatchObject({ name: "undelivered", trying: false });
    requests.offline = false;
    const trying = answer.retry();
    expect(answer.get().phase).toMatchObject({ name: "undelivered", trying: true });
    await patiently(trying);
    expect(answer.get().phase).toEqual({ name: "delivered" });
  });

  it("insiste autant quand c'est le service qui est en panne, et le dit", async () => {
    const { link, answerPage, deposit, requests } = await asked();
    const answer = await answerPage(link);
    const send = vi.spyOn(requests, "answer").mockRejectedValue(new ApiError("unavailable", 503));
    await patiently(answer.deliver(await deposit("à renvoyer")));
    expect(send).toHaveBeenCalledTimes(DELIVERY_ATTEMPTS);
    expect(answer.get().phase).toEqual({ name: "undelivered", problem: "server", trying: false });
  });

  it("n'insiste pas quand le service refuse", async () => {
    const { link, answerPage, deposit, requests } = await asked();
    const answer = await answerPage(link);
    const send = vi.spyOn(requests, "answer").mockRejectedValue(new ApiError("quota", 429));
    await answer.deliver(await deposit("refusé"));
    expect(send).toHaveBeenCalledTimes(1);
    expect(answer.get().phase).toEqual({ name: "undelivered", problem: "quota", trying: false });
  });

  it("n'envoie rien si le serveur présente une autre clé que celle du lien", async () => {
    const { link, answerPage, requests } = await asked();
    const { sealed } = await newRequest();
    const [stored] = requests.requests.values();
    if (stored === undefined) throw new Error("demande perdue");
    stored.invitation = sealed.invitation;
    expect((await answerPage(link)).get().phase).toEqual({ name: "unsafe" });
  });

  it("dit que la demande a expiré, ou que le lien ne mène à rien", async () => {
    const { link, answerPage, requests } = await asked();
    requests.expire(parsed(parseRequestFragment(hashOf(link))).id);
    expect((await answerPage(link)).get().phase).toEqual({ name: "closed", reason: "expired", lost: false });
    requests.requests.clear();
    expect((await answerPage(link)).get().phase).toEqual({ name: "closed", reason: "unknown", lost: false });
  });

  it("ne sait rien de la demande tant que le serveur ne répond pas, puis reprend", async () => {
    const { link, answerPage, requests } = await asked();
    requests.offline = true;
    const answer: AnswerStore = await answerPage(link);
    expect(answer.get().phase).toEqual({ name: "unreachable", problem: "network", asking: false });
    requests.offline = false;
    await answer.comeBack();
    expect(answer.get().phase.name).toBe("waiting");
  });

  it("ne demande rien au serveur quand le lien est abîmé", async () => {
    const answer = createAnswerStore(null);
    await answer.check();
    await answer.comeBack();
    expect(answer.get().phase).toEqual({ name: "damaged" });
  });
});

describe("attendre la réponse", () => {
  it("ne l'ouvre qu'une fois, même si une phrase de passe finit de s'enregistrer après elle", async () => {
    const { store, link, answerPage, deposit, requests } = await asked();
    const opened: string[] = [];
    whenAnswered(store, ({ secret }) => opened.push(secret));
    const keep = requests.keepSpareKey.bind(requests);
    let answerNow = () => {};
    const slow = new Promise<void>((resolve) => (answerNow = resolve));
    const saving = vi.spyOn(requests, "keepSpareKey").mockImplementationOnce((...spare) => slow.then(() => keep(...spare)));
    const added = store.addPassphrase("quatre mots tirés au hasard");
    await vi.waitFor(() => expect(saving).toHaveBeenCalled());

    await (await answerPage(link)).deliver(await deposit("le vrai secret"));
    await store.check();
    expect(opened).toHaveLength(1);
    answerNow();
    expect(await added).toBe(true);
    // Ouverte de nouveau, la réponse déjà lue laisserait place à « déjà ouvert ».
    expect(opened).toHaveLength(1);
  });

  it("redemande en revenant sur l'onglet, sans insister si la réponse est fraîche", async () => {
    const { store, requests } = await asked();
    requests.calls = 0;
    await store.comeBack();
    expect(requests.calls).toBe(0);
    vi.advanceTimersByTime(FRESH_MS);
    await store.comeBack();
    expect(requests.calls).toBe(1);
  });

  it("redemande d'elle-même sans rien changer à l'écran quand le serveur ne répond pas", async () => {
    const { store, requests } = await asked();
    const before = store.get();
    requests.offline = true;
    await store.refresh();
    expect(store.get()).toBe(before);
  });
});
