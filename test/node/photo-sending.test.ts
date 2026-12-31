/**
 * Une photo, du choix à la réception : ce que la page en dit, ce qui part vraiment, et ce qui l'empêche de
 * partir. Le contenu reçu est relu de l'autre côté du lien, pas dans l'état de l'écran.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCreateStore } from "../../src/client/features/create/store";
import { crc32 } from "../../src/client/features/create/checksum";
import { whatPhotosTell } from "../../src/client/features/create/photo/leaving";
import { FileChangedError } from "../../src/client/features/create/read-file";
import { createSecret } from "../../src/client/features/create/usecases/create-secret";
import type { StampPhoto } from "../../src/client/features/create/usecases/prepare-files";
import { createUnsealer } from "../../src/client/features/open/usecases/open-secret";
import { parseLinkFragment } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { LateBlob, LateFile, savedLater } from "./support/late-files";
import { MemorySecretServer } from "./support/memory-server";
import { bytes, exif, JPEG, onlyHidden, segment, talkative } from "./support/photos";
import { readZip } from "./support/zip-reader";

const PAGE = { origin: "https://pli.exemple", archiveName: (count: number) => `${count} fichiers.zip` };

const file = (content: Uint8Array<ArrayBuffer>, name: string, type = "image/jpeg") => new File([content], name, { type });
const holiday = () => file(talkative(), "IMG_20261224_184207.jpg");
const contract = () => file(bytes("%PDF-1.7 contrat"), "contrat 20261224_184207.pdf", "application/pdf");
/** Commence comme une photo, et ne se laisse pas lire. */
const strange = () => file(bytes(JPEG.START, 0xff, "n'importe quoi"), "étrange.jpg");
/** Recadrée, mais la partie coupée est toujours dans le fichier. */
const cropped = () => file(onlyHidden(), "carte.avif", "image/avif");

/** Une photo redessinée, avec ce qu'un navigateur y ajoute parfois de lui-même. */
const REDRAWN = bytes(JPEG.START, segment(0xda, "photo et son filigrane"), 9, JPEG.END);
const redrawn = () => new Blob([bytes(JPEG.START, segment(0xe1, bytes("Exif", 0, 0, "notes du navigateur")), REDRAWN.subarray(2))]);

function pageWith(stampPhoto: StampPhoto = () => Promise.reject(new Error("aucun filigrane demandé"))) {
  const server = new MemorySecretServer();
  const store = createCreateStore((content, options) => createSecret(server, content, { ...options, ...PAGE }), stampPhoto);
  store.setMode("file");
  /** Choisit des fichiers, et attend que la page ait lu les photos. */
  const choose = async (...files: File[]) => {
    store.addFiles(files);
    await vi.waitFor(() => expect(files.every((one) => store.get().photos.has(one))).toBe(true));
  };
  /** Envoie, puis ouvre le lien : ce que reçoit l'autre. */
  const received = async () => {
    await store.submit();
    const { phase } = store.get();
    if (phase.name !== "done") throw new Error(`lien non créé : ${JSON.stringify(phase)}`);
    const link = parseLinkFragment(new URL(phase.result.link).hash);
    if (link === null) throw new Error("lien illisible");
    const opened = await createUnsealer(server, link)(null);
    if (opened.kind !== "file") throw new Error("un fichier était attendu");
    const { header, blob } = await opened.download(() => undefined);
    return { name: header.name, type: header.type, content: new Uint8Array(await blob.arrayBuffer()) };
  };
  return { server, store, choose, received };
}

/** Un fichier qu'on réenregistre après l'avoir choisi. Firefox ne le dit pas : il lit ce qui a pris sa place, coupé à l'ancienne longueur. */
function rewritable(content: Uint8Array<ArrayBuffer>, name: string) {
  let now = content;
  const read = vi.fn<(start: number, end: number) => Blob>((start, end) => new Blob([now.slice(start, end)]));
  return { chosen: Object.defineProperty(file(content, name), "slice", { value: read }), read, save: (next: Uint8Array<ArrayBuffer>) => (now = next) };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("photo envoyée : ce qu'elle dit sans le montrer", () => {
  it("part sans rien de tout cela, jusque dans son nom", async () => {
    const { choose, received } = pageWith();
    await choose(holiday());
    expect(await received()).toEqual({ name: "IMG.jpg", type: "image/jpeg", content: JPEG.PLAIN });
  });

  it("part nettoyée même envoyée aussitôt choisie, sans que la page ait eu le temps de la lire", async () => {
    const { store, received } = pageWith();
    store.addFiles([holiday()]);
    expect(store.get().photos.size).toBe(0);
    expect(await received()).toMatchObject({ name: "IMG.jpg", content: JPEG.PLAIN });
  });

  it("part telle quelle si la personne le veut", async () => {
    const { store, choose, received } = pageWith();
    await choose(holiday());
    store.setPhotosCleaned(false);
    expect(await received()).toEqual({ name: "IMG_20261224_184207.jpg", type: "image/jpeg", content: talkative() });
  });

  it("ne touche pas aux autres fichiers de l'envoi", async () => {
    const { choose, received } = pageWith();
    await choose(holiday(), contract(), holiday());
    const { name, content } = await received();
    expect(name).toBe("3 fichiers.zip");
    expect(readZip(content).map((one) => [one.name, new Uint8Array(one.content)])).toEqual([
      ["IMG.jpg", JPEG.PLAIN],
      ["contrat 20261224_184207.pdf", bytes("%PDF-1.7 contrat")],
      ["IMG (2).jpg", JPEG.PLAIN],
    ]);
  });

  it("dit ce que disent les photos choisies, leur nom compris, et combien sont concernées", async () => {
    const { store, choose } = pageWith();
    const tell = () => {
      const { photos, telling, others, clues } = whatPhotosTell(store.get().files, store.get().photos);
      return { photos, telling, others, clues: [...clues].toSorted() };
    };
    const [silent, dated] = [file(JPEG.PLAIN, "permis.jpg"), file(JPEG.PLAIN, "IMG-20261224-WA0012.jpg")];
    await choose(silent, contract());
    expect(tell()).toEqual({ photos: 1, telling: 0, others: 1, clues: [] });
    await choose(dated);
    expect(tell()).toEqual({ photos: 2, telling: 1, others: 1, clues: ["date"] });
    await choose(holiday());
    expect(tell()).toEqual({ photos: 3, telling: 2, others: 1, clues: ["date", "device", "other", "place"] });
    store.removeFile(silent);
    expect(store.get().photos.has(silent)).toBe(false);
    expect(tell()).toMatchObject({ photos: 2, telling: 2 });
    // Illisible, elle en dit peut-être plus qu'elle ne montre : elle compte, sans que la page sache quoi en dire.
    const { store: other, choose: chooseThere } = pageWith();
    await chooseThere(strange());
    expect(whatPhotosTell(other.get().files, other.get().photos)).toEqual({ photos: 1, telling: 1, others: 0, clues: new Set() });
  });

  it("ne passe pas pour un autre fichier, qui partirait tel quel, tant que la page ne l'a pas lue", async () => {
    const { store, choose } = pageWith();
    const count = () => {
      const { photos, others } = whatPhotosTell(store.get().files, store.get().photos);
      return { photos, others };
    };
    await choose(file(JPEG.PLAIN, "permis.jpg"));
    store.addFiles([holiday(), contract(), holiday()]);
    expect(count()).toEqual({ photos: 1, others: 0 });
    await vi.waitFor(() => expect(count()).toEqual({ photos: 3, others: 1 }));
    // Déplacé depuis qu'on l'a choisi, un fichier ne partira pas : la page n'en dit rien ici.
    const moved = Object.defineProperty(contract(), "slice", {
      value: () => ({ arrayBuffer: () => Promise.reject(new DOMException("A requested file or directory could not be found", "NotFoundError")) }),
    });
    store.addFiles([moved]);
    await choose(contract());
    expect(count()).toEqual({ photos: 3, others: 2 });
  });

  it("ne part pas quand on n'a pas su la nettoyer, et la page le dit dès qu'elle est choisie", async () => {
    const { server, store, choose, received } = pageWith();
    const odd = strange();
    await choose(holiday(), odd);
    const refused = { name: "editing", problem: "photo-not-cleaned", fileName: "étrange.jpg" };
    expect(store.get().phase).toEqual(refused);
    await store.submit();
    expect(store.get().phase).toEqual(refused);
    // Un autre problème ne reste pas caché derrière : le retirer suffit.
    store.removeFile(odd);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    await choose(odd);
    expect(store.get().phase).toEqual(refused);
    expect(server.secrets.size).toBe(0);
    store.setPhotosCleaned(false);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    expect((await received()).name).toBe("2 fichiers.zip");
  });

  it("ne part pas non plus quand on l'envoie avant que la page l'ait lue", async () => {
    const { server, store } = pageWith();
    store.addFiles([strange()]);
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "photo-not-cleaned", fileName: "étrange.jpg" });
    expect(server.secrets.size).toBe(0);
  });

  it("ne part pas quand son recadrage n'a fait que cacher une partie de l'image, et la page dit pourquoi", async () => {
    const { server, store, choose, received } = pageWith();
    const card = cropped();
    const refused = { name: "editing", problem: "photo-hides-part", fileName: "carte.avif" };
    await choose(holiday(), card);
    expect(store.get().phase).toEqual(refused);
    // Envoyée aussitôt choisie, sans que la page ait eu le temps de la lire.
    const early = pageWith();
    early.store.addFiles([cropped()]);
    await early.store.submit();
    expect(early.store.get().phase).toEqual(refused);
    expect([server.secrets.size, early.server.secrets.size]).toEqual([0, 0]);
    // La personne peut encore vouloir le fichier entier ; sinon, le retirer suffit.
    store.setPhotosCleaned(false);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    store.setPhotosCleaned(true);
    store.removeFile(card);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    expect((await received()).name).toBe("IMG.jpg");
  });

  it("ne part pas si elle a changé depuis qu'on l'a choisie, même quand le navigateur n'en dit rien", async () => {
    for (const watermark of [null, "Copie"]) {
      const { server, store, choose } = pageWith(async () => redrawn());
      const { chosen, save } = rewritable(JPEG.PLAIN, "permis.jpg");
      await choose(chosen);
      store.setWatermarkOn(watermark !== null);
      store.setWatermark(watermark ?? "");
      // Recadrée entre-temps, par exemple : l'application y a remis le lieu et la date.
      save(talkative());
      await store.submit();
      expect(store.get().phase).toEqual({ name: "editing", problem: "file-changed", fileName: "permis.jpg" });
      expect(server.secrets.size).toBe(0);
    }
  });

  it("ne part pas non plus si elle change une fois l'envoi commencé, seule ou avec d'autres", async () => {
    for (const [content, name, others] of [[JPEG.PLAIN, "permis.jpg", []], [JPEG.PLAIN, "permis.jpg", [contract()]], [bytes("%PDF-1.7 devis"), "devis.pdf", []]] as const) {
      const { server, store, choose } = pageWith();
      const { chosen, save } = rewritable(content, name);
      await choose(chosen, ...others);
      const start = server.startFile.bind(server);
      vi.spyOn(server, "startFile").mockImplementation((request) => {
        save(talkative());
        return start(request);
      });
      const completed = vi.spyOn(server, "completeFile");
      await store.submit();
      expect(store.get().phase).toEqual({ name: "editing", problem: "file-changed", fileName: name });
      expect(completed).not.toHaveBeenCalled();
    }
  });

  it("n'emporte jamais ce qu'on y a remis, à quelque moment qu'elle soit réenregistrée, et un document non plus", async () => {
    vi.stubGlobal("Blob", LateBlob);
    vi.stubGlobal("File", LateFile);
    // La page n'en garde que le début en mémoire. Le reste, assez long ici, se relit dans le fichier jusqu'au dernier moment.
    const image = bytes(JPEG.IMAGE, new Uint8Array(600).fill(5), JPEG.END);
    const notes = segment(0xe1, bytes("Exif", 0, 0, exif()));
    const photo = bytes(JPEG.START, notes, JPEG.TABLES, image);
    // Les notes de l'appareil y sont rangées à la fin : ce que la page irait y relire tomberait en plein dedans.
    const moved = bytes(JPEG.START, JPEG.TABLES, image, notes);
    const plain = bytes(JPEG.START, JPEG.TABLES, image);
    const marked = (drawn: Uint8Array) => bytes(JPEG.START, segment(0xda, `filigrane sur ${crc32(drawn)}`), JPEG.END);
    // La première lecture ne fait que reconnaître un fichier. Changé juste après (`early`), il est lu depuis son début tel qu'il est alors.
    const cases = [
      { what: "nettoyée", before: photo, after: moved, sent: plain, early: plain },
      { what: "nettoyée, avec un document", before: photo, after: moved, sent: plain, early: plain, others: [contract()] },
      { what: "avec un filigrane", before: photo, after: moved, sent: marked(plain), early: marked(plain), watermark: "Copie" },
      { what: "telle quelle", before: photo, after: moved, sent: photo, early: moved, cleaned: false },
      { what: "un document", before: bytes("%PDF-1.7 devis"), after: bytes("%PDF-1.7 DEVIS relu"), sent: bytes("%PDF-1.7 devis"), early: bytes("%PDF-1.7 DEVIS") },
    ];
    for (const { what, before, after, sent, early, others = [], watermark = "", cleaned = true } of cases) {
      /** L'envoie, réenregistré juste après cette lecture-là : ce qui en arrive, et combien de fois il a été lu. */
      const saved = async (moment: number) => {
        const { chosen, reads } = savedLater(before, after, moment, "permis.jpg");
        const { server, store, choose, received } = pageWith(async (reading) => new Blob([marked(new Uint8Array(await reading.image.arrayBuffer()))]));
        const completed = vi.spyOn(server, "completeFile");
        await choose(chosen, ...others);
        store.setPhotosCleaned(cleaned);
        store.setWatermarkOn(watermark !== "");
        store.setWatermark(watermark);
        const got = await received().catch(() => null);
        const content = got !== null && others.length > 0 ? new Uint8Array(readZip(got.content)[0]?.content ?? []) : got?.content;
        return { reads: reads(), arrived: content && Uint8Array.from(content), created: completed.mock.calls.length, phase: store.get().phase };
      };
      const { reads } = await saved(Infinity);
      // Choisi, prêt à partir, envoyé : il est encore lu trois fois au moins, et refusé s'il change avant la dernière.
      expect(reads, what).toBeGreaterThan(3);
      expect(await saved(1), what).toMatchObject({ arrived: early, created: 1 });
      for (let moment = 2; moment < reads; moment++) {
        const refused = { arrived: undefined, created: 0, phase: { name: "editing", problem: "file-changed", fileName: "permis.jpg" } };
        expect(await saved(moment), `${what}, changé après ${moment} lectures`).toMatchObject(refused);
      }
      expect(await saved(reads), what).toMatchObject({ arrived: sent, created: 1 });
    }
  });

  it("ne part pas non plus si elle change pendant qu'on y pose le filigrane", async () => {
    // Le navigateur dessine alors une autre photo, ou n'y arrive plus.
    for (const drawn of [async () => redrawn(), () => Promise.reject(new Error("image illisible"))]) {
      const { chosen, save } = rewritable(JPEG.PLAIN, "permis.jpg");
      const { server, store, choose } = pageWith(() => {
        save(talkative());
        return drawn();
      });
      await choose(chosen);
      store.setWatermarkOn(true);
      store.setWatermark("Copie");
      await store.submit();
      expect(store.get().phase).toEqual({ name: "editing", problem: "file-changed", fileName: "permis.jpg" });
      expect(server.secrets.size).toBe(0);
    }
  });

  it("ne part pas telle quelle non plus, même si la personne a choisi de tout y laisser", async () => {
    const { server, store, choose } = pageWith();
    const { chosen, save } = rewritable(JPEG.PLAIN, "IMG_20261224_184207.jpg");
    await choose(chosen);
    store.setPhotosCleaned(false);
    save(talkative());
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "file-changed", fileName: "IMG_20261224_184207.jpg" });
    expect(server.secrets.size).toBe(0);
  });

  it("n'est pas seule dans ce cas : réenregistré depuis qu'on l'a choisi, un document partirait coupé à son ancienne longueur", async () => {
    const chosenDocument = async () => {
      const page = pageWith();
      const { chosen, read, save } = rewritable(bytes("%PDF-1.7 devis"), "devis.pdf");
      await page.choose(chosen);
      // La page lit son début, pour savoir si c'est une photo, puis le document entier, pour savoir s'il change.
      await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
      return { ...page, save };
    };
    const { server, store, save } = await chosenDocument();
    save(bytes("%PDF-1.7 DEVIS relu, et plus long"));
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "file-changed", fileName: "devis.pdf" });
    expect(server.secrets.size).toBe(0);
    // Si l'on n'a fait qu'écrire à la suite, comme dans un journal, ce qu'on avait choisi est toujours là : c'est cela qui part.
    const growing = await chosenDocument();
    growing.save(bytes("%PDF-1.7 devis, puis une ligne de plus"));
    expect((await growing.received()).content).toEqual(bytes("%PDF-1.7 devis"));
  });

  it("est nommée comme dans la liste quand elle change pendant l'envoi", async () => {
    // Une fois prêtes, plusieurs photos portent le même nom : la liste les numérote, et le message aussi.
    const store = createCreateStore(async (content) => {
      throw content.kind === "files" ? new FileChangedError(content.files[1] as File) : new Error("des fichiers étaient attendus");
    }, () => Promise.reject(new Error("aucun filigrane demandé")));
    store.setMode("file");
    store.addFiles([holiday(), holiday(), contract()]);
    await vi.waitFor(() => expect(store.get().photos.size).toBe(3));
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "file-changed", fileName: "IMG (2).jpg" });
  });

  it("se nettoie de nouveau d'elle-même quand on remplace celle qu'on voulait envoyer telle quelle", async () => {
    const { store, choose, received } = pageWith();
    const [first, second] = [holiday(), holiday()];
    await choose(first, second);
    store.setPhotosCleaned(false);
    // Tant qu'il en reste une, le choix tient ; il ne vaut pas pour la suivante.
    store.removeFile(first);
    expect(store.get().photosCleaned).toBe(false);
    store.removeFile(second);
    expect(store.get().photosCleaned).toBe(true);
    await choose(holiday());
    expect(await received()).toMatchObject({ name: "IMG.jpg", content: JPEG.PLAIN });
    store.startOver();
    await choose(first);
    store.setPhotosCleaned(false);
    store.sendTextAsFile("secret.txt");
    expect(store.get().photosCleaned).toBe(true);
  });

  it("se nettoie aussi de nouveau quand la dernière qui disait quelque chose s'en va, et l'option avec elle", async () => {
    const { store, choose, received } = pageWith();
    const [dated, silent] = [holiday(), file(JPEG.PLAIN, "permis.jpg")];
    await choose(dated, silent, contract());
    store.setPhotosCleaned(false);
    // Tant qu'il reste une photo qui dit quelque chose, l'option se voit, et le choix tient.
    store.removeFile(silent);
    expect(store.get().photosCleaned).toBe(false);
    await choose(silent);
    store.removeFile(dated);
    expect(store.get().photosCleaned).toBe(true);
    await choose(holiday());
    expect(readZip((await received()).content).map((one) => one.name)).toEqual(["contrat 20261224_184207.pdf", "permis.jpg", "IMG.jpg"]);
  });

  it("ne laisse rien à la page quand on la retire pendant qu'elle la lit", async () => {
    const { store, choose } = pageWith();
    const removed = holiday();
    store.addFiles([removed]);
    store.removeFile(removed);
    // Choisie ensuite, celle-ci finit d'être lue après l'autre.
    await choose(holiday());
    expect(store.get().photos.has(removed)).toBe(false);
  });

  it("n'est pas lue avec un lot que la page refuse", async () => {
    const { store, choose } = pageWith();
    const { archiveMaxFiles } = projectConfig.limits;
    const read = vi.fn<(start: number, end: number) => Blob>(() => new Blob([JPEG.PLAIN]));
    const batch = Array.from({ length: archiveMaxFiles + 1 }, () => Object.defineProperty(holiday(), "slice", { value: read }));
    store.addFiles(batch);
    expect(store.get()).toMatchObject({ files: [], phase: { name: "editing", problem: "too-many-files" } });
    await choose(holiday());
    expect(read).not.toHaveBeenCalled();
  });

  it("n'est lue, dans un lot trop lourd, que si cela peut encore servir", async () => {
    // Des centaines de photos choisies d'un coup pèsent des gigaoctets, pour un envoi qui n'en prend que cent mégaoctets.
    const heavy = Object.defineProperty(new File([new Uint8Array(256 * 1024)], "film.bin"), "size", { value: projectConfig.limits.fileMaxBytes - 10 });
    const { store, received } = pageWith();
    const last = holiday();
    const read = vi.spyOn(last, "slice");
    store.addFiles([heavy, file(JPEG.PLAIN, "recto.jpg"), file(JPEG.PLAIN, "verso.jpg"), last]);
    await vi.waitFor(() => expect(store.get().photos.size).toBeGreaterThan(0));
    // Le film et le recto, même sans rien de trop, dépassent déjà : le reste n'y changerait rien.
    expect([...store.get().photos.keys()].map(({ name }) => name)).toEqual(["film.bin", "recto.jpg"]);
    expect(read).not.toHaveBeenCalled();
    expect(store.get().phase).toEqual({ name: "editing", problem: "files-too-large" });
    // Dès que la place revient, la page lit celles qui restent.
    store.removeFile(heavy);
    await vi.waitFor(() => expect(store.get().photos.size).toBe(3));
    expect(whatPhotosTell(store.get().files, store.get().photos)).toMatchObject({ photos: 3, telling: 1, others: 0 });
    expect(readZip((await received()).content).map((one) => one.name)).toEqual(["recto.jpg", "verso.jpg", "IMG.jpg"]);
    // Choisis en deux fois, ils pèsent autant.
    const { store: other, choose } = pageWith();
    await choose(heavy);
    other.addFiles([file(JPEG.PLAIN, "recto.jpg"), file(JPEG.PLAIN, "verso.jpg")]);
    await vi.waitFor(() => expect(other.get().photos.size).toBeGreaterThan(1));
    expect([...other.get().photos.keys()].map(({ name }) => name)).toEqual(["film.bin", "recto.jpg"]);
  });

  it("ne fait pas relire depuis son début un gros document quand on la retire de la liste", async () => {
    const { store, choose } = pageWith();
    // Son début se lit tout de suite ; tout entier, il prend du temps.
    let reads = 0;
    const slice = (start: number, end: number) => (reads++ === 0 ? new Blob([new Uint8Array(end - start)]) : { arrayBuffer: () => new Promise(() => {}) });
    const heavy = Object.defineProperty(new File([new Uint8Array(1024)], "plans.pdf"), "slice", { value: slice });
    const photos = [holiday(), holiday(), holiday()];
    await choose(heavy, ...photos);
    await vi.waitFor(() => expect(reads).toBe(2));
    for (const one of photos) store.removeFile(one);
    // Une photo choisie ensuite est lue, elle : la page n'a pas cessé de lire.
    await choose(holiday());
    expect(reads).toBe(2);
  });

  it("se lit encore si c'est la vidéo des photos animées qui pèse trop : elle ne partira pas", async () => {
    // La vidéo suit l'image, dans le même fichier.
    const animated = (name: string) =>
      Object.defineProperties(file(JPEG.PLAIN, name), {
        size: { value: 0.6 * projectConfig.limits.fileMaxBytes },
        slice: {
          value: (start: number, end: number) => {
            const part = new Uint8Array(end - start);
            part.set(JPEG.PLAIN.subarray(start, end));
            return new Blob([part]);
          },
        },
      });
    const { store, choose } = pageWith();
    await choose(animated("recto.jpg"), animated("verso.jpg"), holiday());
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    expect(whatPhotosTell(store.get().files, store.get().photos)).toMatchObject({ photos: 3, telling: 3 });
  });

  it("n'efface pas un autre message en finissant de lire les photos", async () => {
    const { store, choose } = pageWith();
    const chosen = choose(holiday());
    store.refuseFolder();
    await chosen;
    expect(store.get().phase).toEqual({ name: "editing", problem: "folder" });
    // Passé au texte entre-temps, on n'y lit pas ce qui ne va pas avec une photo.
    const { store: other, choose: chooseThere } = pageWith();
    const strangeOne = chooseThere(strange());
    other.setMode("text");
    await strangeOne;
    expect(other.get().phase).toEqual({ name: "editing", problem: null });
  });
});

describe("photo envoyée : le filigrane", () => {
  it("part redessinée, avec le texte demandé, sans les notes de l'appareil ni celles du navigateur", async () => {
    const stamp = vi.fn<StampPhoto>(async () => redrawn());
    const { store, choose, received } = pageWith(stamp);
    await choose(holiday(), contract());
    store.setWatermarkOn(true);
    store.setWatermark("  Copie pour l'agence  ");
    const { content } = await received();
    expect(readZip(content).map((one) => [one.name, new Uint8Array(one.content)])).toEqual([
      ["IMG.jpg", REDRAWN],
      ["contrat 20261224_184207.pdf", bytes("%PDF-1.7 contrat")],
    ]);
    expect(stamp.mock.calls.map(([, text]) => text)).toEqual(["Copie pour l'agence"]);
  });

  it("devient un JPEG, nom et type compris", async () => {
    const { store, choose, received } = pageWith(async () => redrawn());
    await choose(file(talkative(), "permis recto.HEIC", "image/jpeg"));
    store.setWatermarkOn(true);
    store.setWatermark("Copie");
    expect(await received()).toEqual({ name: "permis recto.jpg", type: "image/jpeg", content: REDRAWN });
  });

  it("convient aussi à une photo qu'on ne savait pas nettoyer, puisqu'elle est redessinée", async () => {
    const { store, choose, received } = pageWith(async () => redrawn());
    await choose(strange());
    store.setWatermarkOn(true);
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    store.setWatermark("Copie");
    expect((await received()).content).toEqual(REDRAWN);
  });

  it("ne se pose pas sur une photo dont le recadrage n'a fait que cacher une partie : Chrome la redessine parfois entière", async () => {
    const stamp = vi.fn<StampPhoto>(async () => redrawn());
    const refused = { name: "editing", problem: "photo-hides-part", fileName: "carte.jpg" };
    const { server, store, choose } = pageWith(stamp);
    await choose(cropped());
    store.setWatermarkOn(true);
    store.setWatermark("Copie");
    expect(store.get().phase).toEqual(refused);
    await store.submit();
    expect(store.get().phase).toEqual(refused);
    // Ni même quand la page n'a pas encore eu le temps de la lire, ou que l'option des photos est coupée.
    const early = pageWith(stamp);
    early.store.setPhotosCleaned(false);
    early.store.setWatermarkOn(true);
    early.store.setWatermark("Copie");
    early.store.addFiles([cropped()]);
    await early.store.submit();
    expect(early.store.get().phase).toMatchObject({ name: "editing", problem: "photo-hides-part" });
    expect(stamp).not.toHaveBeenCalled();
    expect([server.secrets.size, early.server.secrets.size]).toEqual([0, 0]);
  });

  it("est sur toutes les photos, ou rien ne part", async () => {
    for (const failure of [() => Promise.reject(new Error("dessin illisible")), async () => new Blob([bytes("pas une photo")]), async () => new Blob([bytes(JPEG.START, 0xff, "abîmée")])]) {
      const stamp = vi.fn<StampPhoto>(failure);
      stamp.mockImplementationOnce(async () => redrawn());
      const { server, store, choose } = pageWith(stamp);
      await choose(holiday(), file(talkative(), "verso.jpg"));
      store.setWatermarkOn(true);
      store.setWatermark("Copie");
      const started = vi.spyOn(server, "startFile");
      await store.submit();
      expect(store.get().phase).toEqual({ name: "editing", problem: "photo-not-stamped", fileName: "verso.jpg" });
      expect(started).not.toHaveBeenCalled();
    }
  });

  it("nomme la photo en cause comme la liste la montre, même quand plusieurs ont perdu leur date", async () => {
    const stamp = vi.fn<StampPhoto>(() => Promise.reject(new Error("dessin illisible")));
    stamp.mockImplementationOnce(async () => redrawn());
    const { store, choose } = pageWith(stamp);
    await choose(holiday(), holiday());
    store.setWatermarkOn(true);
    store.setWatermark("Copie");
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "photo-not-stamped", fileName: "IMG (2).jpg" });
  });

  it("demande son texte avant d'envoyer, et ne le demande plus s'il ne reste aucune photo", async () => {
    const { server, store, choose } = pageWith(async () => redrawn());
    const picture = holiday();
    await choose(picture, contract());
    store.setWatermarkOn(true);
    store.setWatermark("   ");
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "watermark-empty" });
    expect(server.secrets.size).toBe(0);
    store.setWatermark("Copie");
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    store.setWatermark("");
    store.removeFile(picture);
    await store.submit();
    expect(store.get().phase.name).toBe("done");
  });

  it("demande son texte même quand la page n'a pas encore lu la photo", async () => {
    const stamp = vi.fn<StampPhoto>(async () => redrawn());
    const { server, store } = pageWith(stamp);
    store.setWatermarkOn(true);
    store.addFiles([holiday()]);
    await store.submit();
    expect(store.get().phase).toEqual({ name: "editing", problem: "watermark-empty" });
    expect(stamp).not.toHaveBeenCalled();
    expect(server.secrets.size).toBe(0);
  });

  it("n'accuse plus un texte qu'on vient de changer", async () => {
    const { store, choose } = pageWith(() => Promise.reject(new Error("texte invisible")));
    await choose(holiday());
    store.setWatermarkOn(true);
    store.setWatermark("\u200b\u200b");
    await store.submit();
    expect(store.get().phase).toMatchObject({ problem: "photo-not-stamped" });
    store.setWatermark("Copie");
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
  });

  it("dit quand les photos, une fois redessinées, deviennent trop lourdes", async () => {
    // Tient tout juste avec la photo d'avant ; plus avec celle d'après, quel que soit leur ordre.
    const heavy = Object.defineProperties(new File([], "film.bin"), {
      size: { value: projectConfig.limits.fileMaxBytes - 3000 },
      slice: { value: (start: number, end: number) => new Blob([new Uint8Array(end - start)]) },
    });
    for (const files of [[heavy, holiday()], [holiday(), heavy]]) {
      const { server, store, choose } = pageWith(async () => new Blob([bytes(JPEG.START, segment(0xda, new Uint8Array(5000)), JPEG.END)]));
      await choose(...files);
      expect(store.get().phase).toEqual({ name: "editing", problem: null });
      store.setWatermarkOn(true);
      store.setWatermark("Copie");
      await store.submit();
      expect(store.get().phase).toEqual({ name: "editing", problem: "stamped-too-large" });
      expect(server.secrets.size).toBe(0);
    }
  });

  it("s'arrête quand on annule pendant qu'il se dessine, et rien ne part", async () => {
    const stamp = vi.fn<StampPhoto>((_, __, signal) => new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(signal.reason as Error))));
    const { server, store, choose } = pageWith(stamp);
    await choose(holiday());
    store.setWatermarkOn(true);
    store.setWatermark("Copie");
    const sending = store.submit();
    // La durée d'un dessin ne se devine pas : aucun pourcentage.
    expect(store.get().phase).toEqual({ name: "working", progress: null, waiting: false });
    await vi.waitFor(() => expect(stamp).toHaveBeenCalledOnce());
    store.cancel();
    await sending;
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    // Annulé plus tôt encore, pendant qu'on relit la photo : il ne commence même pas.
    const again = store.submit();
    store.cancel();
    await again;
    expect(store.get().phase).toEqual({ name: "editing", problem: null });
    expect(stamp).toHaveBeenCalledOnce();
    expect(server.secrets.size).toBe(0);
  });

  it("s'oublie une fois le lien créé, comme la photo", async () => {
    const { store, choose } = pageWith(async () => redrawn());
    await choose(holiday());
    store.setWatermarkOn(true);
    store.setWatermark("Copie pour Camille");
    await store.submit();
    expect(store.get()).toMatchObject({ files: [], watermark: "", phase: { name: "done" } });
    expect(store.get().photos.size).toBe(0);
    store.startOver();
    expect(store.get()).toMatchObject({ photosCleaned: true, watermarkOn: false, watermark: "" });
  });
});
