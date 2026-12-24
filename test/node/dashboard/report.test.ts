/** Un lien signalé : le reconnaître où qu'il soit, n'en garder que l'identifiant, et l'effacer une fois. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildFollowLink, buildLink, buildOwnerLink, buildRequestLink, newFollowToken, newMasterSecret } from "../../../src/crypto";
import { askWorker } from "../../../src/dashboard/client/core/http";
import { SourceError } from "../../../src/dashboard/client/core/problem";
import { HttpEraser } from "../../../src/dashboard/client/features/report/adapters/http-eraser";
import type { Erasure } from "../../../src/dashboard/client/features/report/ports";
import { createReportStore } from "../../../src/dashboard/client/features/report/store";
import { findReported } from "../../../src/dashboard/client/features/report/usecases/find-reported";
import { projectConfig } from "../../../src/project/config";
import { newSecretId } from "../../../src/shared/protocol";

const ORIGIN = `https://${projectConfig.domain}`;
const id = newSecretId();
const link = buildLink(ORIGIN, { id, master: newMasterSecret(), hasPassphrase: false });

describe("lien signalé", () => {
  it("se reconnaît seul, dans un message, coupé ou réécrit par une messagerie", async () => {
    const { token } = await newFollowToken();
    for (const text of [
      link,
      `  ${id}  `,
      `Bonjour, j'ai reçu ${link}, est-ce normal ?`,
      buildLink(ORIGIN, { id, master: newMasterSecret(), hasPassphrase: true }),
      buildFollowLink(ORIGIN, { id, token }),
      link.slice(0, -30),
      link.replaceAll("#", "%23"),
    ]) {
      expect(findReported(text), text).toEqual({ kind: "secret", id });
    }
    const key = newMasterSecret();
    for (const text of [buildRequestLink(ORIGIN, { id, requestKey: key }), `On me demande un code : ${buildOwnerLink(ORIGIN, { id, ownerKey: key }).replaceAll("#", "%23")}`]) {
      expect(findReported(text), text).toEqual({ kind: "request", id });
    }
  });

  it("ne se devine pas dans un texte qui n'en contient pas", () => {
    for (const text of ["", "bonjour", ORIGIN, `${ORIGIN}/#v1.trop-court.abcd`, link.replace(id, `${id}xyz`), id.slice(1)]) {
      expect(findReported(text), text).toBeNull();
    }
  });
});

describe("effacement d'un lien signalé", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ERASED: Erasure = { erased: true, reason: null };

  /** Un service qui répond dans cet ordre, et note ce qu'on lui a demandé. */
  function service(...answers: (Erasure | SourceError)[]) {
    const asked: string[] = [];
    const store = createReportStore({
      erase(secret) {
        const answer = answers[asked.push(secret) - 1] ?? ERASED;
        return answer instanceof SourceError ? Promise.reject(answer) : Promise.resolve(answer);
      },
    });
    return { asked, store };
  }

  it("ne garde rien de la clé, et n'efface qu'une fois demandé", async () => {
    const { asked, store } = service(ERASED);
    store.read(link, true);
    expect(store.get()).toEqual({ name: "found", reported: { kind: "secret", id }, erasing: false, problem: null });
    expect(asked).toEqual([]);
    await store.erase();
    expect(asked).toEqual([id]);
    expect(store.get()).toEqual({ name: "done", reported: { kind: "secret", id }, erasure: ERASED });
    store.reset();
    expect(store.get()).toEqual({ name: "waiting", unreadable: false });
  });

  it("n'envoie que l'identifiant, dans le corps de la demande : une adresse finit dans des journaux", async () => {
    const fetched = vi.fn<typeof fetch>(async () => Response.json(ERASED));
    vi.stubGlobal("fetch", fetched);
    const store = createReportStore(new HttpEraser(askWorker));
    store.read(`On m'a envoyé ${link}`, true);
    await store.erase();
    expect(store.get().name).toBe("done");
    const [[url, init] = []] = fetched.mock.calls;
    expect([url, init?.method, init?.body]).toEqual(["/api/neutralize", "POST", `{"id":"${id}"}`]);
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("ne se plaint d'un texte sans lien qu'une fois qu'il est fini", () => {
    const { store } = service();
    store.read("bonj", false);
    expect(store.get()).toEqual({ name: "waiting", unreadable: false });
    store.read("bonjour", true);
    expect(store.get()).toEqual({ name: "waiting", unreadable: true });
    store.read("  ", true);
    expect(store.get()).toEqual({ name: "waiting", unreadable: false });
  });

  it("n'envoie qu'une demande à la fois, et ne se laisse pas interrompre", async () => {
    const { asked, store } = service();
    store.read(link, true);
    const both = [store.erase(), store.erase()];
    store.reset();
    expect(store.get()).toMatchObject({ name: "found", erasing: true });
    await Promise.all(both);
    expect(asked).toHaveLength(1);
    expect(store.get().name).toBe("done");
  });

  it("garde le secret reconnu quand la demande échoue, pour recommencer", async () => {
    const { store } = service(new SourceError({ name: "network" }), { erased: false, reason: "opened" });
    store.read(link, true);
    await store.erase();
    expect(store.get()).toEqual({ name: "found", reported: { kind: "secret", id }, erasing: false, problem: { name: "network" } });
    await store.erase();
    expect(store.get()).toEqual({ name: "done", reported: { kind: "secret", id }, erasure: { erased: false, reason: "opened" } });
  });
});
