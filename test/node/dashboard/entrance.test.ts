/** L'entrée du tableau de bord : le lien qui crée la passkey, le sens de chaque refus, ce qu'on demande à l'appareil, et où mène chaque essai. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newPasskeyLink } from "../../../scripts/passkey.mjs";
import { SourceError } from "../../../src/dashboard/client/core/problem";
import { BrowserPasskeys } from "../../../src/dashboard/client/features/entrance/adapters/browser-passkeys";
import { HttpGatekeeper } from "../../../src/dashboard/client/features/entrance/adapters/http-gatekeeper";
import { EntranceError, type Gatekeeper, type PasskeyDevice } from "../../../src/dashboard/client/features/entrance/ports";
import { createEntranceStore } from "../../../src/dashboard/client/features/entrance/store";
import { setupCode } from "../../../src/dashboard/client/features/entrance/usecases/setup-code";
import { readSetup } from "../../../src/dashboard/setup-link";
import { dashboardConfig } from "../../../src/project/config";

const NOW = Date.UTC(2026, 11, 23, 12);
const { code: CODE, fragment: FRAGMENT, setting: SETTING } = newPasskeyLink(NOW);
const CHALLENGE = { challenge: "", rpId: dashboardConfig.domain };
const SIGNED = { id: "ma-passkey", authenticatorData: "", clientData: "", signature: "" };
const CREATED = { attestation: "", clientData: "" };

afterEach(() => vi.unstubAllGlobals());

describe("lien de création", () => {
  it("porte un code que la page lit, et dont le Worker ne connaît que l'empreinte et la fin", () => {
    expect(setupCode(FRAGMENT)).toBe(CODE);
    expect(readSetup(SETTING)).toEqual({
      codeHash: createHash("sha256").update(CODE).digest("base64url"),
      expiresAt: NOW + dashboardConfig.setupLinkSeconds * 1000,
    });
    expect(SETTING).not.toContain(CODE);
    expect(newPasskeyLink(NOW).code).not.toBe(CODE);
  });

  it("ne se lit pas s'il est coupé, allongé, ou si c'en est un autre", () => {
    for (const hash of ["", "#", CODE, FRAGMENT.slice(0, -1), `${FRAGMENT}A`, FRAGMENT.replace("passkey", "v1")]) {
      expect(setupCode(hash), hash.replace(CODE, "…")).toBeNull();
    }
  });

  it("ne vaut rien si son réglage manque ou s'il est abîmé", () => {
    for (const written of [undefined, "", CODE, SETTING.slice(1), SETTING.slice(0, -1), `${SETTING}0`, SETTING.replace(".", "")]) {
      expect(readSetup(written)).toBeNull();
    }
    // Le dernier caractère d'une empreinte ne porte que quatre bits : seize valeurs, et pas une de plus.
    const [codeHash = "", expiresAt] = SETTING.split(".");
    const endings = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"];
    expect(endings.filter((last) => readSetup(`${codeHash.slice(0, -1)}${last}.${expiresAt}`) !== null).join("")).toBe("AEIMQUYcgkosw048");
  });

  it("vient de la commande que nomme la page", () => {
    const { scripts } = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
    expect(scripts.passkey).toBe("node scripts/passkey.mjs");
  });
});

describe("refus du Worker", () => {
  const answering = (status: number) => vi.stubGlobal("fetch", () => Promise.resolve(Response.json({}, { status })));
  const door = new HttpGatekeeper();
  const ASKED: Record<string, () => Promise<unknown>> = {
    "un défi": () => door.challenge(),
    "un défi, avec le code d'un lien": () => door.challenge(CODE),
    "à entrer": () => door.enter(SIGNED),
    "à créer la passkey": () => door.create(CODE, CREATED),
  };

  it.each([
    [404, "un défi", "no-passkey"],
    [404, "un défi, avec le code d'un lien", "link-over"],
    [404, "à entrer", "unknown-passkey"],
    [403, "à entrer", "not-accepted"],
    [404, "à créer la passkey", "link-over"],
    [403, "à créer la passkey", "not-accepted"],
  ])("un %i, quand on demande %s, veut dire « %s »", async (status, asked, refusal) => {
    answering(status);
    await expect(ASKED[asked]?.()).rejects.toEqual(new EntranceError(refusal as EntranceError["refusal"]));
  });

  it.each(Object.keys(ASKED))("une panne reste une panne, quand on demande %s", async (asked) => {
    answering(503);
    await expect(ASKED[asked]?.()).rejects.toEqual(new SourceError({ name: "refused", status: 503 }));
  });
});

describe("appareil de la personne", () => {
  it("doit la reconnaître s'il le peut, pour créer la passkey comme pour entrer", async () => {
    const asked: unknown[] = [];
    const nothing = new ArrayBuffer();
    const credential = { id: "", response: { attestationObject: nothing, authenticatorData: nothing, clientDataJSON: nothing, signature: nothing } };
    const answer = (verification: unknown) => {
      asked.push(verification);
      return Promise.resolve(credential);
    };
    vi.stubGlobal("window", { PublicKeyCredential: true });
    vi.stubGlobal("navigator", {
      credentials: {
        create: ({ publicKey }: CredentialCreationOptions) => answer(publicKey?.authenticatorSelection?.userVerification),
        get: ({ publicKey }: CredentialRequestOptions) => answer(publicKey?.userVerification),
      },
    });
    const device = new BrowserPasskeys();
    await device.create(CHALLENGE, "Tableau");
    await device.sign(CHALLENGE);
    expect(asked).toEqual(["preferred", "preferred"]);
  });
});

describe("porte", () => {
  /** Une porte qui note tout ce qu'on lui demande, et refuse ce que le test veut. */
  function door({ open = false, code = null }: { open?: boolean; code?: string | null } = {}) {
    const asked: string[] = [];
    const refusals = new Map<string, Error>();
    function answer<T>(name: string, value: T): Promise<T> {
      asked.push(name);
      const refusal = refusals.get(name);
      return refusal === undefined ? Promise.resolve(value) : Promise.reject(refusal);
    }
    const gatekeeper: Gatekeeper = {
      challenge: (given) => answer(given === undefined ? "défi" : "défi du lien", CHALLENGE),
      enter: () => answer("entrer", undefined),
      create: () => answer("garder", undefined),
      leave: () => answer("sortir", undefined),
    };
    const device: PasskeyDevice = {
      sign: () => answer("signer", SIGNED),
      create: (_, name) => answer(`créer ${name}`, CREATED),
      forget: (_, id) => void asked.push(`oublier ${id}`),
    };
    return { asked, refusals, store: createEntranceStore(gatekeeper, device, { open, code }) };
  }

  it("s'ouvre avec la passkey, et se referme quand on part", async () => {
    const { asked, store } = door();
    expect(store.get()).toEqual({ step: "closed", busy: false, problem: null });
    await store.enter();
    expect(store.get()).toEqual({ step: "open", busy: false, problem: null });
    await store.leave();
    expect(store.get()).toEqual({ step: "left", busy: false, problem: null });
    expect(asked).toEqual(["défi", "signer", "entrer", "sortir"]);
  });

  it("reste fermée quand on renonce, dit pourquoi, et laisse recommencer", async () => {
    const { refusals, store } = door();
    refusals.set("signer", new EntranceError("cancelled"));
    await store.enter();
    expect(store.get()).toEqual({ step: "closed", busy: false, problem: "cancelled" });
    refusals.clear();
    const again = store.enter();
    expect(store.get()).toEqual({ step: "closed", busy: true, problem: null });
    await again;
    expect(store.get().step).toBe("open");
  });

  it("ne tente qu'une entrée à la fois", async () => {
    const { asked, store } = door();
    await Promise.all([store.enter(), store.enter()]);
    expect(asked).toEqual(["défi", "signer", "entrer"]);
  });

  it("fait oublier une passkey qui n'ouvre plus rien, et seulement celle-là", async () => {
    const { asked, refusals, store } = door();
    refusals.set("entrer", new EntranceError("not-accepted"));
    await store.enter();
    refusals.set("entrer", new EntranceError("unknown-passkey"));
    await store.enter();
    expect(store.get()).toMatchObject({ step: "closed", problem: "unknown-passkey" });
    expect(asked.filter((name) => name.startsWith("oublier"))).toEqual(["oublier ma-passkey"]);
  });

  it("crée la passkey avec un lien, même si une session est déjà ouverte", async () => {
    const { asked, refusals, store } = door({ open: true, code: CODE });
    expect(store.get().step).toBe("creating");
    refusals.set("créer Tableau", new EntranceError("cancelled"));
    await store.create("Tableau");
    expect(store.get()).toEqual({ step: "creating", busy: false, problem: "cancelled" });
    refusals.clear();
    asked.length = 0;
    await store.create("Tableau");
    expect(store.get().step).toBe("open");
    expect(asked).toEqual(["défi du lien", "créer Tableau", "garder"]);
  });

  it("ramène à l'entrée quand le lien ne vaut plus rien", async () => {
    const { asked, refusals, store } = door({ code: CODE });
    refusals.set("défi du lien", new EntranceError("link-over"));
    await store.create("Tableau");
    expect(store.get()).toEqual({ step: "closed", busy: false, problem: "link-over" });
    // Aucune passkey n'est créée pour rien.
    expect(asked).toEqual(["défi du lien"]);
  });

  it("se referme quand la session expire, et ne le dit qu'à qui était entré", async () => {
    const { store } = door({ open: true });
    store.expire();
    expect(store.get()).toEqual({ step: "expired", busy: false, problem: null });
    await store.enter();
    await store.leave();
    store.expire();
    expect(store.get().step).toBe("left");
  });

  it("laisse le tableau ouvert si la session n'a pas pu être fermée", async () => {
    const { refusals, store } = door({ open: true });
    refusals.set("sortir", new SourceError({ name: "network" }));
    await store.leave();
    expect(store.get()).toEqual({ step: "open", busy: false, problem: { name: "network" } });
  });
});
