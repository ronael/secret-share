import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/client/core/http";
import { createCreateStore } from "../../src/client/features/create/store";
import { createSecret } from "../../src/client/features/create/usecases/create-secret";
import { createOpenStore } from "../../src/client/features/open/store";
import { unsealSecret } from "../../src/client/features/open/usecases/open-secret";
import { parseLinkFragment, type SecretLink } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { PART_BYTES } from "../../src/shared/layout";
import { MemorySecretServer } from "./support/memory-server";

const ORIGIN = "https://pli.exemple";

function linkOf(url: string): SecretLink {
  const link = parseLinkFragment(new URL(url).hash);
  if (link === null) throw new Error(`lien invalide : ${url}`);
  return link;
}

async function create(server: MemorySecretServer, text: string, passphrase: string | null = null) {
  return createSecret(server, { kind: "text", text }, { origin: ORIGIN, ttlSeconds: 3600, passphrase });
}

function sampleFile(size: number, name = "contrat signé.pdf"): File {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index++) bytes[index] = (index * 31 + 7) & 0xff;
  return new File([bytes], name, { type: "application/pdf" });
}

/** Attend que le store sorte des états de travail. */
async function settled<S extends { phase: { name: string } }>(get: () => S, busy: string[]): Promise<S> {
  for (let tries = 0; tries < 500 && busy.includes(get().phase.name); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return get();
}

describe("créer puis ouvrir (cas d'usage)", () => {
  it("transmet un texte une seule fois, la clé restant dans le lien", async () => {
    const server = new MemorySecretServer();
    const created = await create(server, "identifiant : marie / mot de passe : 8hT!q2");
    expect(created.link.startsWith(`${ORIGIN}/#v1.`)).toBe(true);
    expect(created.hasPassphrase).toBe(false);

    // Le serveur n'a reçu ni le texte, ni la clé.
    const [stored] = [...server.secrets.values()];
    expect(Buffer.from(stored?.ciphertext ?? []).toString("latin1")).not.toContain("marie");
    expect(JSON.stringify([...server.secrets.keys()])).not.toContain(new URL(created.link).hash.slice(4, 20));

    const opened = await unsealSecret(server, linkOf(created.link), null);
    expect(opened).toEqual({ kind: "text", text: "identifiant : marie / mot de passe : 8hT!q2" });
    await expect(unsealSecret(server, linkOf(created.link), null)).rejects.toMatchObject({ code: "gone" });
  });

  it("demande la bonne phrase de passe et compte les essais", async () => {
    const server = new MemorySecretServer();
    const created = await create(server, "coffre : 1234", "cheval agrafe");
    const link = linkOf(created.link);
    expect(link.hasPassphrase).toBe(true);
    await expect(unsealSecret(server, link, null)).rejects.toBeInstanceOf(RangeError);
    await expect(unsealSecret(server, link, "cheval agrafée")).rejects.toMatchObject({ code: "bad-token", attemptsLeft: 4 });
    expect(await unsealSecret(server, link, "cheval agrafe")).toEqual({ kind: "text", text: "coffre : 1234" });
  });

  it("transmet un fichier en plusieurs morceaux et le reconstitue à l'identique", async () => {
    const server = new MemorySecretServer();
    const file = sampleFile(PART_BYTES + 12_345);
    const progress: number[] = [];
    const created = await createSecret(
      server,
      { kind: "file", file },
      { origin: ORIGIN, ttlSeconds: 3600, passphrase: null, onProgress: (fraction) => progress.push(fraction) },
    );
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBeGreaterThanOrEqual(2);

    const opened = await unsealSecret(server, linkOf(created.link), null);
    if (opened.kind !== "file") throw new Error("fichier attendu");
    const result = await opened.download(() => undefined);
    expect(result.header).toEqual({ name: "contrat signé.pdf", type: "application/pdf", size: file.size });
    expect(Buffer.from(await result.blob.arrayBuffer()).equals(Buffer.from(await file.arrayBuffer()))).toBe(true);
  });
});

describe("écran de création (store)", () => {
  function storeWith(server: MemorySecretServer) {
    return createCreateStore((content, options) => createSecret(server, content, { ...options, origin: ORIGIN }));
  }

  it("signale un contenu vide ou trop long sans rien envoyer", async () => {
    const server = new MemorySecretServer();
    const store = storeWith(server);
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "empty" });
    store.setText("x".repeat(projectConfig.limits.textMaxBytes + 1));
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "text-too-long" });
    store.setMode("file");
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "empty" });
    expect(server.secrets.size).toBe(0);
  });

  it("oublie le contenu et la phrase de passe une fois le lien créé", async () => {
    const store = storeWith(new MemorySecretServer());
    store.setText("le secret");
    store.setPassphrase("phrase");
    await store.submit();
    const state = store.get();
    expect(state.phase.name).toBe("done");
    expect(state.text).toBe("");
    expect(state.passphrase).toBe("");
    store.startOver();
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });

  it("dit quand la connexion manque, en gardant ce qui a été saisi", async () => {
    const server = new MemorySecretServer();
    server.offline = true;
    const store = storeWith(server);
    store.setText("à renvoyer");
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "network" });
    expect(store.get().text).toBe("à renvoyer");
  });

  it("annule un envoi de fichier en cours sans afficher d'erreur", async () => {
    const server = new MemorySecretServer();
    const store = storeWith(server);
    store.setMode("file");
    store.setFile(sampleFile(3 * PART_BYTES));
    const running = store.submit();
    store.cancel();
    await running;
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });
});

describe("écran d'ouverture (store)", () => {
  async function openStoreFor(server: MemorySecretServer, url: string) {
    const link = linkOf(url);
    return createOpenStore((passphrase) => unsealSecret(server, link, passphrase), link.hasPassphrase);
  }

  it("demande la phrase de passe, signale l'erreur avec les essais restants, puis ouvre", async () => {
    const server = new MemorySecretServer();
    const store = await openStoreFor(server, (await create(server, "texte protégé", "bonne phrase")).link);
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "sealed", problem: "passphrase-required" });
    store.setPassphrase("mauvaise");
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "bad-passphrase", attemptsLeft: 4 });
    store.setPassphrase("bonne phrase");
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "texte protégé" });
    expect(store.get().passphrase).toBe("");
  });

  it("annonce un secret déjà ouvert", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "une fois");
    await unsealSecret(server, linkOf(link), null);
    const store = await openStoreFor(server, link);
    await store.open();
    expect(store.get().phase).toEqual({ name: "gone", reason: "already-opened" });
  });

  it("annonce l'effacement après trop d'essais", async () => {
    const server = new MemorySecretServer();
    const store = await openStoreFor(server, (await create(server, "x", "juste")).link);
    for (let attempt = 0; attempt < projectConfig.limits.openAttempts; attempt++) {
      store.setPassphrase(`faux ${attempt}`);
      await store.open();
    }
    expect(store.get().phase).toEqual({ name: "gone", reason: "too-many-attempts" });
  });

  it("refuse un contenu modifié sur le serveur", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "intact");
    const [stored] = [...server.secrets.values()];
    if (stored === undefined) throw new Error("rien de stocké");
    stored.ciphertext[20] = (stored.ciphertext[20] ?? 0) ^ 1;
    const store = await openStoreFor(server, link);
    await store.open();
    expect(store.get().phase).toEqual({ name: "corrupt" });
  });

  it("reprend un téléchargement coupé", async () => {
    const server = new MemorySecretServer();
    const { link } = await createSecret(
      server,
      { kind: "file", file: sampleFile(500_000, "photo.jpg") },
      { origin: ORIGIN, ttlSeconds: 3600, passphrase: null },
    );
    server.failNextDownload = true;
    const store = await openStoreFor(server, link);
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "file-failed" });
    await store.retryDownload();
    const state = await settled(store.get, ["file-downloading"]);
    if (state.phase.name !== "file-ready") throw new Error(`état inattendu : ${state.phase.name}`);
    expect(state.phase.file.header.name).toBe("photo.jpg");
  });

  it("refuse d'ouvrir avec un lien invalide", () => {
    const store = createOpenStore(null, false);
    expect(store.get().phase).toEqual({ name: "invalid-link" });
  });

  it("garde le secret scellé si la connexion manque", async () => {
    const server = new MemorySecretServer();
    const store = await openStoreFor(server, (await create(server, "patience")).link);
    server.offline = true;
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "network", attemptsLeft: null });
    server.offline = false;
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "patience" });
  });
});

describe("erreurs de l'API", () => {
  it("portent un code stable, pas seulement un message", () => {
    const error = new ApiError("bad-token", 403, 2);
    expect(error.code).toBe("bad-token");
    expect(error.attemptsLeft).toBe(2);
  });
});
