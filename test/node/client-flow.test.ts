import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/client/core/http";
import type { SendEvents } from "../../src/client/features/create/ports";
import { createCreateStore } from "../../src/client/features/create/store";
import { filesUsage } from "../../src/client/features/create/usage";
import { createSecret } from "../../src/client/features/create/usecases/create-secret";
import { createOpenStore } from "../../src/client/features/open/store";
import { createUnsealer, peekSecret, type UnsealedSecret } from "../../src/client/features/open/usecases/open-secret";
import { parseLinkFragment, type SecretLink } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { newReaderToken } from "../../src/shared/protocol";
import type { SecretState } from "../../src/shared/secret-state";
import { PART_BYTES } from "../../src/shared/layout";
import { hasRoomFor } from "../../src/shared/blob-room";
import { MemorySecretServer } from "./support/memory-server";
import { smallBlobRoom } from "./support/small-blob-room";
import { readZip } from "./support/zip-reader";

/** Ce que la page ajoute d'elle-même à chaque envoi. */
const PAGE = { origin: "https://pli.exemple", archiveName: (count: number) => `${count} fichiers.zip` };

/** Aucun de ces envois ne demande de filigrane : photo-sending.test.ts les couvre. */
const noPhoto = () => Promise.reject(new Error("aucun filigrane demandé"));

function linkOf(url: string): SecretLink {
  const link = parseLinkFragment(new URL(url).hash);
  if (link === null) throw new Error(`lien invalide : ${url}`);
  return link;
}

async function create(server: MemorySecretServer, text: string, passphrase: string | null = null) {
  return createSecret(server, { kind: "text", text }, { ...PAGE, ttlSeconds: 3600, passphrase });
}

/** Une page de plus ouvre ce lien. */
function openLink(server: MemorySecretServer, url: string): Promise<UnsealedSecret> {
  return createUnsealer(server, linkOf(url))(null);
}

function sampleFile(size: number, name = "contrat signé.pdf"): File {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index++) bytes[index] = (index * 31 + 7) & 0xff;
  return new File([bytes], name, { type: "application/pdf" });
}

/** Une empreinte, ou des données chiffrées. */
const encoded = expect.stringMatching(/^[\w-]+$/);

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
    const announce = vi.spyOn(server, "createText");
    const created = await create(server, "identifiant : marie / mot de passe : 8hT!q2");
    // Tout ce qui est parti. Un champ de plus, même « pour aider », dirait au serveur ce qu'il ne doit pas savoir.
    expect(announce.mock.calls).toEqual([[{ tokenHash: encoded, followHash: encoded, ttlSeconds: 3600, ciphertext: encoded }, undefined]]);
    expect(created.link.startsWith(`${PAGE.origin}/#v1.`)).toBe(true);
    expect(created.hasPassphrase).toBe(false);

    // Le serveur a donné l'identifiant ; il n'a reçu ni le texte, ni la clé.
    const { id, master } = linkOf(created.link);
    expect([...server.secrets.keys()]).toEqual([id]);
    const stored = server.secrets.get(id);
    expect(Buffer.from(stored?.ciphertext ?? []).toString("latin1")).not.toContain("marie");
    expect(JSON.stringify(stored)).not.toContain(toBase64Url(master));

    const opened = await openLink(server, created.link);
    expect(opened).toEqual({ kind: "text", text: "identifiant : marie / mot de passe : 8hT!q2", erased: true });
    expect(server.secrets.get(id)?.ciphertext).toHaveLength(0);
    await expect(openLink(server, created.link)).rejects.toMatchObject({ code: "gone", reason: "opened" });
  });

  it("tire une clé neuve pour chaque secret d'une même page, même texte et même phrase de passe compris", async () => {
    const server = new MemorySecretServer();
    const send = async () => toBase64Url(linkOf((await create(server, "coffre : 1234", "cheval agrafe")).link).master);
    // Avec la même clé, le destinataire du premier ouvrirait aussi le second : il ne lui manquerait que l'identifiant.
    const first = await send();
    expect(await send()).not.toBe(first);
  });

  it("demande la bonne phrase de passe et compte les essais", async () => {
    const server = new MemorySecretServer();
    const created = await create(server, "coffre : 1234", "cheval agrafe");
    const link = linkOf(created.link);
    expect(link.hasPassphrase).toBe(true);
    const unseal = createUnsealer(server, link);
    await expect(unseal(null)).rejects.toBeInstanceOf(RangeError);
    await expect(unseal("cheval agrafée")).rejects.toMatchObject({ code: "bad-token", attemptsLeft: 4 });
    expect(await unseal("cheval agrafe")).toEqual({ kind: "text", text: "coffre : 1234", erased: true });
  });

  it("ouvre avec la phrase de passe, quelles que soient les espaces collées autour", async () => {
    const server = new MemorySecretServer();
    const created = await create(server, "coffre : 1234", " cheval agrafe ");
    expect(await createUnsealer(server, linkOf(created.link))("cheval agrafe\u00a0")).toEqual({ kind: "text", text: "coffre : 1234", erased: true });
    // Des espaces seules ne font pas une phrase de passe : le lien n'en demande pas.
    const spaces = await create(server, "sans phrase", "   ");
    expect(spaces.hasPassphrase).toBe(false);
    expect(await openLink(server, spaces.link)).toEqual({ kind: "text", text: "sans phrase", erased: true });
  });

  it("transmet un fichier en plusieurs morceaux et le reconstitue à l'identique", async () => {
    const server = new MemorySecretServer();
    const announce = vi.spyOn(server, "startFile");
    const file = sampleFile(PART_BYTES + 12_345);
    const progress: number[] = [];
    const created = await createSecret(
      server,
      { kind: "files", files: [file] },
      { ...PAGE, ttlSeconds: 3600, passphrase: null, onProgress: (fraction) => progress.push(fraction) },
    );
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBeGreaterThanOrEqual(2);
    // Ni son nom, ni son type : seulement une taille, en blocs entiers.
    expect(announce.mock.calls).toEqual([[{ tokenHash: encoded, followHash: encoded, ttlSeconds: 3600, size: 129 * 65_552, partCount: 2 }, undefined]]);

    const opened = await openLink(server, created.link);
    if (opened.kind !== "file") throw new Error("fichier attendu");
    const result = await opened.download(() => undefined);
    expect(result.header).toEqual({ name: "contrat signé.pdf", type: "application/pdf", size: file.size });
    expect(Buffer.from(await result.blob.arrayBuffer()).equals(Buffer.from(await file.arrayBuffer()))).toBe(true);

    // Tant qu'il n'est pas enregistré, le serveur le garde pour cette page, et pour elle seule.
    expect((await opened.download(() => undefined)).header.name).toBe("contrat signé.pdf");
    await expect(openLink(server, created.link)).rejects.toMatchObject({ code: "gone", reason: "opened" });
    expect(await opened.received()).toBe(true);
    await expect(opened.download(() => undefined)).rejects.toMatchObject({ code: "gone" });
  });

  it("réunit plusieurs fichiers dans une archive, reçue à l'identique", async () => {
    const server = new MemorySecretServer();
    const files = [sampleFile(PART_BYTES + 4321, "bail signé.pdf"), sampleFile(0, "vide.txt"), sampleFile(700, "bail signé.pdf")];
    const created = await createSecret(server, { kind: "files", files }, { ...PAGE, ttlSeconds: 3600, passphrase: null });
    const opened = await openLink(server, created.link);
    if (opened.kind !== "file") throw new Error("fichier attendu");
    const { header, blob } = await opened.download(() => undefined);
    expect(header).toEqual({ name: "3 fichiers.zip", type: "application/zip", size: blob.size });
    expect(created.file).toEqual({ name: "3 fichiers.zip", size: blob.size });
    const received = readZip(new Uint8Array(await blob.arrayBuffer()));
    expect(received.map(({ name }) => name)).toEqual(["bail signé.pdf", "vide.txt", "bail signé (2).pdf"]);
    const sent = await Promise.all(files.map(async (file) => Buffer.from(await file.arrayBuffer())));
    expect(received.every(({ content }, index) => sent[index]?.equals(content))).toBe(true);
  });

  it("cesse de lire les fichiers dès qu'on annule, sans attendre la fin de l'archive", async () => {
    const canceller = new AbortController();
    let reads = 0;
    const read = async (start: number, end: number) => {
      reads += 1;
      canceller.abort();
      return new ArrayBuffer(end - start);
    };
    const big = Object.defineProperty(sampleFile(5_000_000), "slice", { value: (start: number, end: number) => ({ arrayBuffer: () => read(start, end) }) });
    const options = { ...PAGE, ttlSeconds: 3600, passphrase: null, signal: canceller.signal };
    await expect(createSecret(new MemorySecretServer(), { kind: "files", files: [big, sampleFile(10)] }, options)).rejects.toMatchObject({ name: "AbortError" });
    expect(reads).toBe(1);
  });

  it("reprend une ouverture avec le jeton de lecture d'avant le rechargement", async () => {
    const server = new MemorySecretServer();
    const created = await create(server, "repris");
    const link = linkOf(created.link);
    const reader = newReaderToken();
    server.loseNextAnswer = "open";
    await expect(createUnsealer(server, link, { readerToken: reader })(null)).rejects.toMatchObject({ code: "network" });
    // La page rechargée retrouve son jeton : le serveur la reconnaît.
    const received: string[] = [];
    const reloaded = createUnsealer(server, link, { readerToken: reader, onReceived: () => received.push("reçu") });
    expect(await reloaded(null)).toEqual({ kind: "text", text: "repris", erased: true });
    expect(received).toEqual(["reçu"]);
  });
});

describe("écran de création (store)", () => {
  function storeWith(server: MemorySecretServer) {
    return createCreateStore((content, options) => createSecret(server, content, { ...options, ...PAGE }), noPhoto);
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

  it("dit quand l'envoi d'un fichier attend le retour du réseau, puis reprend", async () => {
    const seen: { progress: number | null; waiting: boolean }[] = [];
    let store: ReturnType<typeof storeWith> | null = null;
    const look = () => {
      const phase = store?.get().phase;
      if (phase?.name === "working") seen.push({ progress: phase.progress, waiting: phase.waiting });
    };
    class FlakyServer extends MemorySecretServer {
      override async uploadPart(id: string, partNumber: number, bytes: Uint8Array, _signal?: AbortSignal, events?: SendEvents): Promise<void> {
        events?.onWaiting?.(true);
        look();
        events?.onWaiting?.(false);
        look();
        return super.uploadPart(id, partNumber, bytes);
      }
    }
    store = storeWith(new FlakyServer());
    store.setMode("file");
    store.addFiles([sampleFile(1000)]);
    await store.submit();
    expect(seen).toEqual([
      { progress: 0, waiting: true },
      { progress: 0, waiting: false },
    ]);
    expect(store.get().phase.name).toBe("done");
  });

  it("tire une nouvelle clé quand on renvoie un fichier dont l'envoi avait échoué", async () => {
    const server = new MemorySecretServer();
    const store = storeWith(server);
    store.setMode("file");
    store.addFiles([sampleFile(1000)]);
    vi.spyOn(server, "completeFile").mockRejectedValueOnce(new ApiError("network", 0));
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "network" });
    await store.submit();
    expect(store.get().phase.name).toBe("done");
    // Le serveur a gardé les deux envois. Les nonces d'un fichier ne sont que des numéros : la même clé les ferait
    // resservir. Elle donnerait aussi le même jeton, donc la même empreinte.
    const [failed, sent] = [...server.secrets.values()];
    expect(sent?.tokenHash).not.toBe(failed?.tokenHash);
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
    store.setPassphrase("   ");
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "passphrase-empty" });
    expect(server.secrets.size).toBe(0);
    store.setPassphrase("phrase");
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    store.setPassphraseOn(false);
    expect(store.get().passphrase).toBe("");
    await store.submit();
    const { phase } = store.get();
    expect(phase.name === "done" && phase.result.hasPassphrase).toBe(false);
    expect(server.secrets.size).toBe(1);
  });

  it("propose une phrase de passe qui ouvre le secret, et la tient pour choisie dès qu'on la retouche", async () => {
    const server = new MemorySecretServer();
    const store = storeWith(server);
    store.setText("le secret");
    store.setPassphraseOn(true);
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "passphrase-empty" });
    store.suggestPassphrase();
    expect(store.get()).toMatchObject({ passphraseOn: true, passphraseSuggested: true, phase: { name: "editing", problem: null } });
    expect(store.get().passphrase).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    store.setPassphrase(`${store.get().passphrase}!`);
    expect(store.get().passphraseSuggested).toBe(false);
    store.suggestPassphrase();
    const suggested = store.get().passphrase;
    await store.submit();
    const { phase } = store.get();
    if (phase.name !== "done") throw new Error(`lien non créé : ${phase.name}`);
    expect(store.get()).toMatchObject({ passphrase: "", passphraseSuggested: false });
    const link = linkOf(phase.result.link);
    const open = createOpenStore(createUnsealer(server, link), link.hasPassphrase);
    open.setPassphrase(suggested);
    await open.open();
    expect(open.get().phase).toEqual({ name: "text", text: "le secret", erased: true });
  });

  it("signale un fichier trop lourd dès qu'il est choisi", () => {
    const store = storeWith(new MemorySecretServer());
    store.setMode("file");
    const heavy = { name: "lourd.bin", type: "", size: projectConfig.limits.fileMaxBytes + 1 } as File;
    store.addFiles([heavy]);
    expect(store.get().phase).toEqual({ name: "editing", problem: "file-too-large" });
    store.removeFile(heavy);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });

  /** Un fichier dont seule la taille compte. */
  const weighing = (size: number, name = "a.bin") => ({ name, type: "", size }) as File;

  it("ajoute les fichiers à ceux qui sont là, et n'en retire qu'un à la fois", () => {
    const store = storeWith(new MemorySecretServer());
    const [first, second, third] = [sampleFile(10, "a.pdf"), sampleFile(10, "a.pdf"), sampleFile(10, "b.pdf")];
    store.addFiles([first]);
    store.addFiles([second, third]);
    expect(store.get().files).toEqual([first, second, third]);
    // Deux fichiers du même nom : c'est bien celui-ci qui s'en va, pas l'autre.
    store.removeFile(second);
    expect(store.get().files).toHaveLength(2);
    expect(store.get().files[0]).toBe(first);
    expect(store.get().files[1]).toBe(third);
  });

  it("signale des fichiers trop lourds ensemble dès qu'ils le sont, archive comprise", async () => {
    const server = new MemorySecretServer();
    const store = storeWith(server);
    const half = weighing(projectConfig.limits.fileMaxBytes / 2);
    const other = weighing(projectConfig.limits.fileMaxBytes / 2, "b.bin");
    store.setMode("file");
    store.addFiles([half]);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    // Juste 100 Mo à eux deux : ce sont les quelques octets de l'archive qui ne passent pas.
    store.addFiles([other]);
    expect(filesUsage(store.get().files).bytes).toBeGreaterThan(projectConfig.limits.fileMaxBytes);
    expect(store.get().phase).toEqual({ name: "editing", problem: "files-too-large" });
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "files-too-large" });
    expect(server.secrets.size).toBe(0);
    // Tant que le reste est trop lourd, on le dit encore.
    const light = weighing(10, "c.txt");
    store.addFiles([light]);
    store.removeFile(light);
    expect(store.get().phase).toEqual({ name: "editing", problem: "files-too-large" });
    store.removeFile(other);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });

  it("oublie les fichiers une fois partis", async () => {
    const store = storeWith(new MemorySecretServer());
    store.setMode("file");
    store.addFiles([sampleFile(10, "a.pdf"), sampleFile(10, "b.pdf")]);
    await store.submit();
    expect(store.get()).toMatchObject({ files: [], phase: { name: "done", result: { file: { name: "2 fichiers.zip" } } } });
  });

  it("refuse les fichiers de trop, sans toucher aux premiers", () => {
    const store = storeWith(new MemorySecretServer());
    const most = Array.from({ length: projectConfig.limits.archiveMaxFiles }, () => weighing(1));
    store.addFiles(most);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    store.addFiles([weighing(1)]);
    expect(store.get()).toMatchObject({ phase: { name: "editing", problem: "too-many-files" } });
    expect(store.get().files).toHaveLength(most.length);
  });

  it("dit qu'un dossier ne part pas, en gardant les fichiers choisis", () => {
    const store = storeWith(new MemorySecretServer());
    store.addFiles([sampleFile(10)]);
    store.refuseFolder();
    expect(store.get()).toMatchObject({ phase: { name: "editing", problem: "folder" } });
    expect(store.get().files).toHaveLength(1);
    store.addFiles([sampleFile(10)]);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });

  it("nomme le fichier qui a bougé depuis qu'on l'a choisi, seul ou avec d'autres", async () => {
    const moved = Object.defineProperty(sampleFile(10, "déplacé.pdf"), "slice", {
      value: () => ({ arrayBuffer: () => Promise.reject(new DOMException("introuvable", "NotFoundError")) }),
    });
    for (const files of [[moved], [sampleFile(10), moved]]) {
      const store = storeWith(new MemorySecretServer());
      store.setMode("file");
      store.addFiles(files);
      await store.submit();
      expect(store.get().phase).toEqual({ name: "editing", problem: "file-changed", fileName: "déplacé.pdf" });
      // Rien n'est perdu : il suffit de le retirer.
      expect(store.get().files).toEqual(files);
      store.removeFile(moved);
      expect(store.get().phase).toEqual({ name: "editing", problem: null });
    }
  });

  it("ne rend pas de lien si le serveur donne un identifiant mal formé", async () => {
    const server = new MemorySecretServer();
    server.createText = async () => ({ id: "ailleurs", expiresAt: Date.now() });
    const store = storeWith(server);
    store.setText("à renvoyer");
    await store.submit();
    expect(store.get()).toMatchObject({ text: "à renvoyer", phase: { name: "editing", problem: "server" } });
  });

  it("propose un texte trop long comme fichier, sans perdre ce qui a été écrit", async () => {
    const server = new MemorySecretServer();
    const store = storeWith(server);
    const text = "é".repeat(projectConfig.limits.textMaxBytes);
    // Choisi plus tôt, ce fichier ne se voit plus : il ne doit pas partir avec le texte.
    store.addFiles([sampleFile(10)]);
    store.setText(text);
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "text-too-long" });
    store.sendTextAsFile("secret.txt");
    // Retirer le fichier ramène au texte, intact.
    expect(store.get()).toMatchObject({ mode: "file", text, phase: { name: "editing", problem: null } });
    await store.submit();
    const { phase } = store.get();
    if (phase.name !== "done") throw new Error(`état inattendu : ${phase.name}`);
    const opened = await openLink(server, phase.result.link);
    if (opened.kind !== "file") throw new Error("fichier attendu");
    const file = await opened.download(() => undefined);
    expect(file.header.name).toBe("secret.txt");
    expect(await file.blob.text()).toBe(text);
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
    store.addFiles([sampleFile(3 * PART_BYTES)]);
    const running = store.submit();
    store.cancel();
    await running;
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });
});

describe("écran d'ouverture (store)", () => {
  /** Une page ouverte sur ce lien : chaque appel en est une autre. */
  function openStoreFor(server: MemorySecretServer, url: string, patienceMs?: number) {
    const link = linkOf(url);
    return createOpenStore(createUnsealer(server, link, patienceMs === undefined ? {} : { patienceMs }), link.hasPassphrase);
  }

  it("demande la phrase de passe, signale l'erreur avec les essais restants, puis ouvre", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "texte protégé", "bonne phrase")).link);
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "sealed", problem: "passphrase-required" });
    store.setPassphrase("mauvaise");
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "bad-passphrase", attemptsLeft: 4 });
    store.setPassphrase("bonne phrase");
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "texte protégé", erased: true });
    expect(store.get().passphrase).toBe("");
  });

  it("ne paie qu'une fois une phrase fausse dont la réponse s'est perdue en route", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "texte protégé", "bonne phrase")).link);
    store.setPassphrase("mauvaise");
    server.loseNextAnswer = "open";
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "network", attemptsLeft: null });
    // Le bouton « Réessayer » renvoie la même phrase, avec le même jeton de lecture : c'est la même erreur.
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "bad-passphrase", attemptsLeft: 4 });
  });

  it("demande la phrase de passe plutôt que d'envoyer des espaces seules", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "texte protégé", "bonne phrase")).link);
    store.setPassphrase(" \u00a0 ");
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "sealed", problem: "passphrase-required" });
  });

  it("n'use pas les essais d'un lien que le serveur refuse alors qu'aucune phrase n'était attendue", async () => {
    const server = new MemorySecretServer();
    const created = await create(server, "attend toujours", "phrase oubliée du lien");
    // Le lien a perdu sa marque de phrase de passe, mais son contrôle est juste.
    const link = { ...linkOf(created.link), hasPassphrase: false };
    const store = createOpenStore(createUnsealer(server, link), false);
    await store.open();
    expect(store.get().phase).toEqual({ name: "invalid-link", reason: "refused" });
    // Un autre clic ne repart pas au serveur : il n'y a pas de bouton, et le store refuse.
    await store.open();
    await expect(createUnsealer(server, link)(null)).rejects.toMatchObject({ code: "bad-token", attemptsLeft: projectConfig.limits.openAttempts - 2 });
    // Le secret attend toujours la bonne phrase.
    expect(await createUnsealer(server, linkOf(created.link))("phrase oubliée du lien")).toMatchObject({ kind: "text", text: "attend toujours" });
  });

  it("cache le texte ouvert, puis le remontre tel quel", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "le code : 4721")).link);
    // Rien à cacher tant que rien n'est ouvert.
    store.hideText("away");
    expect(store.get().mask).toBeNull();
    await store.open();
    store.hideText("asked");
    // Quitter ensuite la page ne change pas la raison affichée.
    store.hideText("away");
    expect(store.get().mask).toBe("asked");
    store.showText();
    expect(store.get()).toMatchObject({ mask: null, phase: { name: "text", text: "le code : 4721" } });
    store.hideText("away");
    expect(store.get().mask).toBe("away");
  });

  it("annonce un secret déjà ouvert", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "une fois");
    await openLink(server, link);
    const store = openStoreFor(server, link);
    await store.open();
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });

  it("annonce l'effacement après trop d'essais", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "x", "juste")).link);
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
    const store = openStoreFor(server, link);
    await store.open();
    expect(store.get().phase).toEqual({ name: "corrupt" });
    // Rien n'a été lu : la page ne confirme rien.
    expect(stored.state).toBe("opened");
  });

  it("dit qu'une archive reçue contient un programme", async () => {
    const server = new MemorySecretServer();
    const send = async (...names: string[]) => {
      const files = names.map((name) => sampleFile(100, name));
      const { link } = await createSecret(server, { kind: "files", files }, { ...PAGE, ttlSeconds: 3600, passphrase: null });
      const store = openStoreFor(server, link);
      await store.open();
      return store.get().phase;
    };
    expect(await send("facture.pdf", "facture.exe")).toMatchObject({ name: "file-ready", file: { inside: { found: "risky", extension: "exe" } } });
    expect(await send("facture.pdf", "photo.jpg")).toMatchObject({ name: "file-ready", file: { inside: { found: "nothing" } } });
  });

  it("donne à un fichier reçu, dès que son nom arrive, celui que le disque gardera", async () => {
    // Le navigateur l'arrangerait seul en l'enregistrant : la page aurait jugé et montré un autre nom que le sien.
    const received: [written: string, kept: string][] = [
      ["facture.exe?", "facture.exe_"],
      ["Facture.exe\ud800.pdf", "Facture.exe\ufffd.pdf"],
      [`${"é".repeat(200)}.pdf`, `${"é".repeat(118)}.pdf`],
      ["contrat signé (v2).pdf", "contrat signé (v2).pdf"],
    ];
    for (const [written, kept] of received) {
      const header = { name: written, type: "application/pdf", size: 1 };
      const store = createOpenStore(
        async () => ({
          kind: "file",
          size: 100,
          download: async (onProgress) => {
            onProgress(100, header);
            return { header, blob: new Blob(["x"]), inside: { found: "nothing" } };
          },
          received: async () => true,
        }),
        false,
      );
      const shown = new Set<string>();
      store.subscribe(({ phase }) => {
        if (phase.name === "file-downloading" && phase.header !== null) shown.add(phase.header.name);
        if (phase.name === "file-ready") shown.add(phase.file.header.name);
      });
      await store.open();
      expect(store.get().phase.name).toBe("file-ready");
      expect([...shown], written.slice(0, 20)).toEqual([kept]);
    }
  });

  it("livre quand même une archive dont la liste ne se lit pas : la prévenance ne doit rien faire perdre", async () => {
    const server = new MemorySecretServer();
    const files = [sampleFile(100, "facture.pdf"), sampleFile(100, "photo.jpg")];
    const { link } = await createSecret(server, { kind: "files", files }, { ...PAGE, ttlSeconds: 3600, passphrase: null });
    const store = openStoreFor(server, link);
    // Le fichier se relit jusqu'à son dernier octet : seule la lecture de sa liste échoue.
    const { slice } = Blob.prototype;
    const unreadable = vi.spyOn(Blob.prototype, "slice").mockImplementation(function (this: Blob, start, end) {
      if (start === -1) return slice.call(this, start, end);
      throw new DOMException("illisible", "NotReadableError");
    });
    await store.open();
    unreadable.mockRestore();
    expect(store.get().phase).toMatchObject({ name: "file-ready", file: { inside: { found: "unreadable" } } });
  });

  it("reprend un téléchargement coupé", async () => {
    const server = new MemorySecretServer();
    const { link } = await createSecret(
      server,
      { kind: "files", files: [sampleFile(500_000, "photo.jpg")] },
      { ...PAGE, ttlSeconds: 3600, passphrase: null },
    );
    server.failNextDownload = true;
    const store = openStoreFor(server, link);
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "file-failed" });
    await store.retryDownload();
    const state = await settled(store.get, ["file-downloading"]);
    if (state.phase.name !== "file-ready") throw new Error(`état inattendu : ${state.phase.name}`);
    expect(state.phase.file.header.name).toBe("photo.jpg");
  });

  it("redonne le texte à la même page quand la réponse se perd en route", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "le code : 4721");
    const store = openStoreFor(server, link);
    server.loseNextAnswer = "open";
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "network", attemptsLeft: null });

    // Pour une autre page, il est déjà ouvert ; cela ne coûte rien à la première.
    const other = openStoreFor(server, link);
    await other.open();
    expect(other.get().phase).toEqual({ name: "gone", reason: "opened" });

    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "le code : 4721", erased: true });
  });

  it("reprend un fichier dont l'ouverture s'est perdue en route", async () => {
    const server = new MemorySecretServer();
    const { link } = await createSecret(
      server,
      { kind: "files", files: [sampleFile(200_000, "bail.pdf")] },
      { ...PAGE, ttlSeconds: 3600, passphrase: null },
    );
    const store = openStoreFor(server, link);
    server.loseNextAnswer = "open";
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "sealed", problem: "network" });
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "file-ready", saved: false, erased: false, file: { header: { name: "bail.pdf" } } });
    await store.fileSaved();
    expect(store.get().phase).toMatchObject({ name: "file-ready", saved: true, erased: true });
  });

  it("ne dit le fichier reçu qu'une fois enregistré, et une seule fois", async () => {
    const server = new MemorySecretServer();
    const { link } = await createSecret(
      server,
      { kind: "files", files: [sampleFile(150_000, "devis.pdf")] },
      { ...PAGE, ttlSeconds: 3600, passphrase: null },
    );
    const { id } = linkOf(link);
    const store = openStoreFor(server, link);
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "file-ready", saved: false, erased: false });
    expect(server.secrets.get(id)?.ciphertext.length).toBeGreaterThan(0);
    await Promise.all([store.fileSaved(), store.fileSaved()]);
    expect(store.get().phase).toMatchObject({ name: "file-ready", saved: true, erased: true });
    expect(server.secrets.get(id)?.ciphertext).toHaveLength(0);
  });

  it("dit que le délai est passé, sans laisser croire que quelqu'un d'autre a lu", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "trop tard");
    const store = openStoreFor(server, link);
    server.loseNextAnswer = "open";
    await store.open();
    server.expireOpened(linkOf(link).id);
    await store.open();
    expect(store.get().phase).toEqual({ name: "gone", reason: "unreceived" });
  });

  it("refuse encore une phrase fausse après une coupure, sans perdre le secret", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "gardé", "juste")).link);
    store.setPassphrase("juste");
    server.loseNextAnswer = "open";
    await store.open();
    store.setPassphrase("jsute");
    await store.open();
    // La page qui l'a ouvert a de nouveau cinq essais, et non plus autant qu'elle veut.
    expect(store.get().phase).toEqual({ name: "sealed", problem: "bad-passphrase", attemptsLeft: 4 });
    store.setPassphrase("juste");
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "gardé", erased: true });
  });

  it("ne dit le contenu effacé que si le serveur le confirme, sans attendre indéfiniment", async () => {
    const server = new MemorySecretServer();
    const lost = openStoreFor(server, (await create(server, "un")).link);
    server.loseNextAnswer = "received";
    await lost.open();
    expect(lost.get().phase).toEqual({ name: "text", text: "un", erased: false });

    const silent = openStoreFor(server, (await create(server, "deux")).link, 5);
    server.received = () => new Promise(() => undefined);
    await silent.open();
    expect(silent.get().phase).toEqual({ name: "text", text: "deux", erased: false });
  });

  function checkedStoreFor(server: MemorySecretServer, url: string) {
    const link = linkOf(url);
    return createOpenStore(createUnsealer(server, link), link.hasPassphrase, { peek: () => peekSecret(server, link) });
  }

  /** Une vérification qui ne répond que quand le test le décide. */
  function slowPeek() {
    let answer: ((result: SecretState) => void) | undefined;
    const peek = () =>
      new Promise<SecretState>((resolve) => {
        answer = resolve;
      });
    return { peek, answer: (result: SecretState) => answer?.(result) };
  }

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("dit dès l'arrivée qu'un secret a déjà été ouvert, sans attendre de clic", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "une fois");
    await openLink(server, link);
    const store = checkedStoreFor(server, link);
    expect(store.get().phase).toEqual({ name: "checking" });
    await store.check();
    expect(store.get().phase).toEqual({ name: "gone", reason: "opened" });
  });

  it("rechargée après une ouverture perdue en route, ne crie pas à la fuite et reprend", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "toujours là");
    const secret = linkOf(link);
    const reader = newReaderToken();
    server.loseNextAnswer = "open";
    await expect(createUnsealer(server, secret, { readerToken: reader })(null)).rejects.toMatchObject({ code: "network" });

    const reloaded = createOpenStore(createUnsealer(server, secret, { readerToken: reader }), false, {
      peek: () => peekSecret(server, secret),
      resumed: true,
    });
    await reloaded.check();
    expect(reloaded.get()).toMatchObject({ phase: { name: "sealed", problem: null, attemptsLeft: null }, lostTry: true });
    await reloaded.open();
    expect(reloaded.get().phase).toEqual({ name: "text", text: "toujours là", erased: true });
  });

  it("retient qu'un essai perdu en route a pu ouvrir le secret, même si le suivant est refusé avant d'arriver", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "peut-être ouvert")).link);
    const refused = vi.spyOn(server, "open");
    const outcome = async () => {
      await store.open();
      const { phase, lostTry } = store.get();
      return { problem: phase.name === "sealed" ? phase.problem : phase.name, lostTry };
    };
    // Cloudflare refuse avant que le serveur ne voie rien : le secret attend toujours.
    refused.mockRejectedValueOnce(new ApiError("throttled", 429));
    expect(await outcome()).toEqual({ problem: "throttled", lostTry: false });
    server.loseNextAnswer = "open";
    expect(await outcome()).toEqual({ problem: "network", lostTry: true });
    refused.mockRejectedValueOnce(new ApiError("quota", 429));
    expect(await outcome()).toEqual({ problem: "quota", lostTry: true });
    expect(await outcome()).toEqual({ problem: "text", lostTry: true });
  });

  it("compte aussi comme perdu un essai auquel le serveur a répondu par une panne", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "panne")).link);
    vi.spyOn(server, "open").mockRejectedValueOnce(new ApiError("unavailable", 503));
    await store.open();
    expect(store.get()).toMatchObject({ phase: { name: "sealed", problem: "server" }, lostTry: true });
  });

  it("rechargée, dit aussitôt un secret expiré ou effacé après trop d'essais", async () => {
    for (const reason of ["expired", "attempts"] as const) {
      const store = createOpenStore(async () => ({ kind: "text", text: "x", erased: true }), false, {
        peek: async () => ({ state: "gone", reason }),
        resumed: true,
      });
      await store.check();
      expect(store.get().phase).toEqual({ name: "gone", reason });
    }
  });

  it("présente le pli sans le consommer : sa nature, son échéance, la taille approchée d'un fichier", async () => {
    const server = new MemorySecretServer();
    const { link } = await createSecret(
      server,
      { kind: "files", files: [sampleFile(1_500_000, "plan.pdf")] },
      { ...PAGE, ttlSeconds: 3600, passphrase: null },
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
    expect(store.get().phase).toEqual({ name: "text", text: "malgré tout", erased: true });
  });

  it("n'attend pas une vérification lente, mais tient compte de sa réponse", async () => {
    const slow = slowPeek();
    const store = createOpenStore(async () => ({ kind: "text", text: "x", erased: true }), false, { peek: slow.peek, patienceMs: 5 });
    const checking = store.check();
    expect(store.get().phase).toEqual({ name: "checking" });
    await pause(30);
    expect(store.get().phase).toEqual({ name: "sealed", problem: null, attemptsLeft: null });
    slow.answer({ state: "gone", reason: "expired" });
    await checking;
    expect(store.get().phase).toEqual({ name: "gone", reason: "expired" });
  });

  it("ne prend pas sa propre ouverture, dont la réponse s'est perdue, pour celle d'un autre", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "toujours à moi");
    const slow = slowPeek();
    const store = createOpenStore(createUnsealer(server, linkOf(link)), false, { peek: slow.peek, patienceMs: 5 });
    const checking = store.check();
    await pause(30);
    server.loseNextAnswer = "open";
    await store.open();
    // La vérification, partie avant, répond après : elle a trouvé le secret déjà ouvert.
    slow.answer({ state: "gone", reason: "opened" });
    await checking;
    expect(store.get().phase).toEqual({ name: "sealed", problem: "network", attemptsLeft: null });
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "toujours à moi", erased: true });
  });

  it.each([["", "passphrase-required"], ["jsute", "bad-passphrase"]])("ne s'y trompe pas non plus après la phrase « %s »", async (typed, problem) => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "toujours à moi", "juste");
    const slow = slowPeek();
    const store = createOpenStore(createUnsealer(server, linkOf(link)), true, { peek: slow.peek, patienceMs: 5 });
    const checking = store.check();
    await pause(30);
    store.setPassphrase("juste");
    server.loseNextAnswer = "open";
    await store.open();
    store.setPassphrase(typed);
    await store.open();
    slow.answer({ state: "gone", reason: "opened" });
    await checking;
    expect(store.get().phase).toMatchObject({ name: "sealed", problem });
    store.setPassphrase("juste");
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "toujours à moi", erased: true });
  });

  it("ne laisse pas une réponse tardive défaire une ouverture réussie", async () => {
    const slow = slowPeek();
    const store = createOpenStore(async () => ({ kind: "text", text: "lu", erased: true }), false, { peek: slow.peek, patienceMs: 5 });
    const checking = store.check();
    await pause(30);
    await store.open();
    slow.answer({ state: "gone", reason: "opened" });
    await checking;
    expect(store.get().phase).toEqual({ name: "text", text: "lu", erased: true });
  });

  it("dit qu'un lien ne mène à rien quand le serveur ne connaît pas le secret", async () => {
    const server = new MemorySecretServer();
    const { link } = await create(server, "ailleurs");
    server.secrets.clear();
    const store = checkedStoreFor(server, link);
    await store.check();
    expect(store.get().phase).toEqual({ name: "gone", reason: "unknown" });
  });

  it("dit pourquoi, et n'ouvre rien, quand l'adresse ne le permet pas", async () => {
    // Lien abîmé, d'une version plus récente, ou dont la clé est partie au serveur ; adresse inconnue.
    for (const phase of [
      { name: "invalid-link", reason: "damaged" },
      { name: "invalid-link", reason: "newer" },
      { name: "invalid-link", reason: "exposed" },
      { name: "gone", reason: "unknown" },
    ] as const) {
      const store = createOpenStore(phase, false);
      await store.check();
      await store.open();
      expect(store.get().phase).toEqual(phase);
    }
  });

  it("garde le secret scellé si le service est en panne ou refuse, et ne l'impute pas à la connexion", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "patience")).link);
    const open = vi.spyOn(server, "open");
    for (const [code, problem] of [["unavailable", "server"], ["invalid-request", "server"], ["throttled", "throttled"], ["quota", "quota"], ["blocked", "blocked"]] as const) {
      open.mockRejectedValueOnce(new ApiError(code, 503));
      await store.open();
      expect(store.get().phase, code).toEqual({ name: "sealed", problem, attemptsLeft: null });
    }
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "patience", erased: true });
  });

  it("garde le secret scellé si la connexion manque", async () => {
    const server = new MemorySecretServer();
    const store = openStoreFor(server, (await create(server, "patience")).link);
    server.offline = true;
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "network", attemptsLeft: null });
    server.offline = false;
    await store.open();
    expect(store.get().phase).toEqual({ name: "text", text: "patience", erased: true });
  });
});

describe("fichier trop gros pour la place que le navigateur lui laisse", () => {
  const MIO = 1024 * 1024;
  afterEach(() => void vi.unstubAllGlobals());

  async function sendFile(server: MemorySecretServer, size: number) {
    const { link } = await createSecret(server, { kind: "files", files: [sampleFile(size, "plan.pdf")] }, { ...PAGE, ttlSeconds: 3600, passphrase: null });
    return linkOf(link);
  }

  /** La page telle que main.tsx l'assemble dans un navigateur qui compte cette place. */
  function pageFor(server: MemorySecretServer, link: SecretLink, peek = () => peekSecret(server, link)) {
    return createOpenStore(createUnsealer(server, link), false, { peek, patienceMs: 200, hasRoom: hasRoomFor });
  }

  it("le dit avant d'ouvrir, et le secret attend toujours", async () => {
    const server = new MemorySecretServer();
    const link = await sendFile(server, 20 * MIO);
    const asked = vi.spyOn(server, "open");
    smallBlobRoom(12 * MIO);
    const store = pageFor(server, link);
    await store.check();
    await store.open();
    expect(store.get().phase).toEqual({ name: "sealed", problem: "no-room", attemptsLeft: null });
    expect(asked).not.toHaveBeenCalled();
    // Dans un onglet normal, le même lien s'ouvre.
    vi.unstubAllGlobals();
    const elsewhere = pageFor(server, link);
    await elsewhere.check();
    await elsewhere.open();
    expect(elsewhere.get().phase).toMatchObject({ name: "file-ready", file: { header: { name: "plan.pdf", size: 20 * MIO } } });
  });

  it("rend la place de son essai : un fichier qui tient tout juste arrive entier", async () => {
    const server = new MemorySecretServer();
    const link = await sendFile(server, 20 * MIO);
    smallBlobRoom(24 * MIO);
    const store = pageFor(server, link);
    await store.check();
    await store.open();
    const { phase } = store.get();
    if (phase.name !== "file-ready") throw new Error(`état inattendu : ${phase.name}`);
    vi.unstubAllGlobals();
    expect(Buffer.from(await phase.file.blob.arrayBuffer()).equals(Buffer.from(await sampleFile(20 * MIO).arrayBuffer()))).toBe(true);
  });

  it("attend un instant de savoir ce qu'il ouvre, si on clique avant que le serveur l'ait dit", async () => {
    const server = new MemorySecretServer();
    const link = await sendFile(server, 20 * MIO);
    const asked = vi.spyOn(server, "open");
    smallBlobRoom(12 * MIO);
    let answer = () => {};
    const store = pageFor(server, link, () => new Promise((resolve) => (answer = () => void peekSecret(server, link).then(resolve))));
    const checking = store.check();
    await new Promise((resolve) => setTimeout(resolve, 230));
    const opening = store.open();
    answer();
    await Promise.all([checking, opening]);
    expect(store.get().phase).toEqual({ name: "sealed", problem: "no-room", attemptsLeft: null });
    expect(asked).not.toHaveBeenCalled();
  });

  it("n'est jamais dit prêt sans se relire, et le serveur garde sa copie pour un autre essai", async () => {
    const server = new MemorySecretServer();
    const link = await sendFile(server, 20 * MIO);
    const { grow } = smallBlobRoom(12 * MIO);
    // Le serveur n'a pas pu dire ce qui attendait : on l'apprend une fois le secret ouvert.
    const store = createOpenStore(createUnsealer(server, link), false, { hasRoom: hasRoomFor });
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "file-failed", why: "no-room", header: { name: "plan.pdf" } });
    await store.fileSaved();
    expect(server.secrets.get(link.id)).toMatchObject({ state: "opened" });
    expect(server.secrets.get(link.id)?.ciphertext.length).toBeGreaterThan(0);
    // Un autre onglet se ferme.
    grow(20 * MIO);
    await store.retryDownload();
    expect(store.get().phase).toMatchObject({ name: "file-ready", file: { header: { name: "plan.pdf", size: 20 * MIO } } });
  });

  it("ne dit pas « rien n'a été ouvert » d'un secret que la page a peut-être déjà ouvert", async () => {
    const server = new MemorySecretServer();
    const link = await sendFile(server, 20 * MIO);
    const { grow } = smallBlobRoom(24 * MIO);
    const store = pageFor(server, link);
    await store.check();
    server.loseNextAnswer = "open";
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "sealed", problem: "network" });
    // Ouvert pour cette page seule, il ne marcherait plus ailleurs, même si la place manque maintenant.
    grow(-12 * MIO);
    await store.open();
    expect(store.get().phase).toMatchObject({ name: "file-failed", why: "no-room" });
  });
});

describe("erreurs de l'API", () => {
  it("portent un code stable, pas seulement un message", () => {
    const error = new ApiError("bad-token", 403, 2);
    expect(error.code).toBe("bad-token");
    expect(error.attemptsLeft).toBe(2);
  });
});
