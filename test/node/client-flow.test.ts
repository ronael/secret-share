import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/client/core/http";
import { createCreateStore } from "../../src/client/features/create/store";
import { createSecret } from "../../src/client/features/create/usecases/create-secret";
import { createOpenStore } from "../../src/client/features/open/store";
import { type PeekResult, peekSecret, unsealSecret } from "../../src/client/features/open/usecases/open-secret";
import { parseLinkFragment, type SecretLink } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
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

    // Le serveur a donné l'identifiant ; il n'a reçu ni le texte, ni la clé.
    const { id, master } = linkOf(created.link);
    expect([...server.secrets.keys()]).toEqual([id]);
    const stored = server.secrets.get(id);
    expect(Buffer.from(stored?.ciphertext ?? []).toString("latin1")).not.toContain("marie");
    expect(JSON.stringify(stored)).not.toContain(toBase64Url(master));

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
    store.setPassphraseOn(true);
    store.setPassphrase("phrase");
    await store.submit();
    const state = store.get();
    expect(state.phase.name).toBe("done");
    expect(state.phase.name === "done" && state.phase.result.hasPassphrase).toBe(true);
    expect(state.text).toBe("");
    expect(state.passphrase).toBe("");
    store.startOver();
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });

  it("demande la phrase de passe annoncée, et l'oublie si on y renonce", async () => {
    const server = new MemorySecretServer();
    const store = storeWith(server);
    store.setText("le secret");
    store.setPassphraseOn(true);
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "passphrase-empty" });
    store.setPassphrase("phrase");
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    store.setPassphraseOn(false);
    expect(store.get().passphrase).toBe("");
    await store.submit();
    const { phase } = store.get();
    expect(phase.name === "done" && phase.result.hasPassphrase).toBe(false);
    expect(server.secrets.size).toBe(1);
  });

  it("signale un fichier trop lourd dès qu'il est choisi", () => {
    const store = storeWith(new MemorySecretServer());
    store.setMode("file");
    const heavy = { name: "lourd.bin", type: "", size: projectConfig.limits.fileMaxBytes + 1 } as File;
    store.setFile(heavy);
    expect(store.get().phase).toEqual({ name: "editing", problem: "file-too-large" });
    store.setFile(null);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });

  it("ne rend pas de lien si le serveur donne un identifiant mal formé", async () => {
    const server = new MemorySecretServer();
    server.createText = async () => ({ id: "ailleurs", expiresAt: Date.now() });
    const store = storeWith(server);
    store.setText("à renvoyer");
    await store.submit();
    expect(store.get()).toMatchObject({ text: "à renvoyer", phase: { name: "editing", problem: "server" } });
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
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });

  it("annonce l'effacement après trop d'essais", async () => {
    const server = new MemorySecretServer();
    const store = await openStoreFor(server, (await create(server, "x", "juste")).link);
    for (let attempt = 0; attempt < projectConfig.limits.openAttempts; attempt++) {
      store.setPassphrase(`faux ${attempt}`);
      await store.open();
    }
    expect(store.get().phase).toEqual({ name: "gone", reason: "attempts" });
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

  function checkedStoreFor(server: MemorySecretServer, url: string) {
    const link = linkOf(url);
    return createOpenStore((passphrase) => unsealSecret(server, link, passphrase), link.hasPassphrase, () => peekSecret(server, link));
  }

  /** Une vérification qui ne répond que quand le test le décide. */
  function slowPeek() {
    let answer: (result: PeekResult) => void = () => undefined;
    const peek = () =>
      new Promise<PeekResult>((resolve) => {
        answer = resolve;
      });
    return { peek, answer: (result: PeekResult) => answer(result) };
  }

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("dit dès l'arrivée qu'un secret a déjà été ouvert, sans attendre de clic", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "une fois");
    await unsealSecret(server, linkOf(link), null);
    const store = checkedStoreFor(server, link);
    expect(store.get().phase).toEqual({ name: "checking" });
    await store.check();
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });

  it("présente le pli sans le consommer : sa nature, son échéance, la taille approchée d'un fichier", async () => {
    const server = new MemorySecretServer();
    const { link } = await createSecret(
      server,
      { kind: "file", file: sampleFile(1_500_000, "plan.pdf") },
      { origin: ORIGIN, ttlSeconds: 3600, passphrase: null },
    );
    const store = checkedStoreFor(server, link);
    await store.check();
    const { phase, info } = store.get();
    expect(phase).toEqual({ name: "sealed", problem: null, attemptsLeft: null });
    if (info?.kind !== "file") throw new Error("fichier attendu");
    expect(Math.abs(info.approxBytes - 1_500_000)).toBeLessThan(64 * 1024);
    expect(info.expiresAt).toBeGreaterThan(Date.now());

    await store.open();
    const state = await settled(store.get, ["opening", "file-downloading"]);
    expect(state.phase.name).toBe("file-ready");
  });

  it("laisse ouvrir quand la vérification échoue", async () => {
    const server = new MemorySecretServer();
    const store = checkedStoreFor(server, (await create(server, "malgré tout")).link);
    server.offline = true;
    await store.check();
    expect(store.get()).toMatchObject({ phase: { name: "sealed", problem: null }, info: null });
    server.offline = false;
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "malgré tout" });
  });

  it("n'attend pas une vérification lente, mais tient compte de sa réponse", async () => {
    const slow = slowPeek();
    const store = createOpenStore(async () => ({ kind: "text", text: "x" }), false, slow.peek, 5);
    const checking = store.check();
    expect(store.get().phase).toEqual({ name: "checking" });
    await pause(30);
    expect(store.get().phase).toEqual({ name: "sealed", problem: null, attemptsLeft: null });
    slow.answer({ state: "gone", reason: "expired" });
    await checking;
    expect(store.get().phase).toEqual({ name: "gone", reason: "expired" });
  });

  it("ne laisse pas une réponse tardive défaire une ouverture réussie", async () => {
    const slow = slowPeek();
    const store = createOpenStore(async () => ({ kind: "text", text: "lu" }), false, slow.peek, 5);
    const checking = store.check();
    await pause(30);
    await store.open();
    slow.answer({ state: "gone", reason: "opened" });
    await checking;
    expect(store.get().phase).toEqual({ name: "text", text: "lu" });
  });

  it("dit qu'un lien ne mène à rien quand le serveur ne connaît pas le secret", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "ailleurs");
    server.secrets.clear();
    const store = checkedStoreFor(server, link);
    await store.check();
    expect(store.get().phase).toEqual({ name: "gone", reason: "unknown" });
  });

  it("refuse d'ouvrir avec un lien invalide", () => {
    const store = createOpenStore(null, false);
    expect(store.get().phase).toEqual({ name: "invalid-link", newer: false });
  });

  it("dit qu'un lien d'un format plus récent vient d'une autre version", () => {
    expect(createOpenStore("newer", false).get().phase).toEqual({ name: "invalid-link", newer: true });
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
