/**
 * Les photos qu'on envoie : ce qu'elles disent sans le montrer, et ce qu'il en reste une fois ces informations
 * retirées. Chaque fichier est monté ici octet par octet, et le résultat attendu écrit en toutes lettres.
 */
import { openAsBlob, rmSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32 } from "../../src/client/features/create/checksum";
import { FileChangedError } from "../../src/client/features/create/read-file";
import { undatedName } from "../../src/client/features/create/photo/undated-name";
import { readPhoto } from "../../src/client/features/create/photo/read-photo";
import { isMarked, turnFor } from "../../src/client/features/create/photo/redraw";
import { adobeAndMeasures, adobeOnly, box, bytes, type Colors, type Density, exif, JPEG, latin1, measuresOnly, profile, segment, sideOnly, SRGB, talkative, u16, u32, u32le } from "./support/photos";

const photo = (content: Uint8Array<ArrayBuffer>, name = "photo.jpg") => new File([content], name, { type: "image/jpeg" });
const contentOf = async (blob: Blob | null) => (blob === null ? null : new Uint8Array(await blob.arrayBuffer()));

async function readOnce(content: Uint8Array<ArrayBuffer>) {
  const found = await readPhoto(photo(content));
  return found === null ? null : { clues: [...found.clues].toSorted(), cleaned: await contentOf(found.cleaned) };
}

/** Ce que la page trouve dans un fichier, et ce qu'il en reste. */
async function read(content: Uint8Array<ArrayBuffer>) {
  const found = await readOnce(content);
  const cleaned = found?.cleaned ?? null;
  // Nettoyée, une photo ne dit plus rien à qui la relit, et ne change plus.
  expect(cleaned === null ? null : await readOnce(cleaned)).toEqual(cleaned === null ? null : { clues: [], cleaned });
  return found;
}

describe("photo : ce qui en est une", () => {
  it("se reconnaît à ses premiers octets, jamais à son nom ni à son type", async () => {
    for (const other of [bytes("%PDF-1.7 "), bytes("GIF89a", 0, 0, 0, 0, 0, 0), bytes("PK", 3, 4, "0123456789"), bytes(u32(24), "ftypisom", u32(0), "isommp42"), bytes("RIFF", u32le(4), "WAVE"), bytes(0x89, "PDF"), bytes(0xff), bytes()]) {
      expect(await readPhoto(photo(other)), String.fromCharCode(...other)).toBeNull();
    }
    // Une vidéo n'est pas une photo parce que ces quatre lettres se lisent plus loin.
    expect(await readPhoto(photo(bytes(box("ftyp", "isom", u32(0), "mp42"), box("free", "mif1"))))).toBeNull();
  });

  it("n'est pas une vidéo faite d'images mises bout à bout : on n'en garderait que la première", async () => {
    const film = bytes(JPEG.PLAIN, JPEG.PLAIN, JPEG.PLAIN);
    for (const [name, type] of [["film.mjpeg", ""], ["Caméra 2.MJPG", ""], ["film", "video/x-motion-jpeg"]] as const) {
      expect(await readPhoto(new File([film], name, { type })), name).toBeNull();
    }
    // Un nom qui finit autrement ne fait pas une vidéo : une photo animée range la sienne derrière l'image.
    for (const name of ["film.mjpeg.jpg", "mjpeg", "mjpg.jpeg"]) expect(await readPhoto(new File([film], name)), name).not.toBeNull();
  });
});

describe("photo : l'image à redessiner", () => {
  it("commence par assez d'octets d'un seul tenant : Firefox n'en lit pas plus pour reconnaître une image", async () => {
    const reading = await readPhoto(photo(talkative()));
    const start = await reading?.image.stream().getReader().read();
    // « RIFF », une longueur, « WEBP » : la plus longue des signatures.
    expect(start?.value?.length).toBeGreaterThanOrEqual(12);
    expect(await contentOf(reading?.image ?? null)).toEqual(JPEG.PLAIN);
  });

  it("ne dit plus son sens : le navigateur la tournerait, puis la page une seconde fois", async () => {
    const reading = await readPhoto(photo(bytes(JPEG.START, segment(0xe1, bytes("Exif", 0, 0, exif({ orientation: 6 }))), JPEG.PLAIN.subarray(JPEG.START.length))));
    expect(reading?.orientation).toBe(6);
    expect(await contentOf(reading?.image ?? null)).toEqual(JPEG.PLAIN);
  });

  it("est le fichier lui-même quand on n'a pas su le lire : le navigateur, qui en voit les notes, la tourne seul", async () => {
    const strange = photo(bytes(JPEG.START, 0xff, "n'importe quoi"));
    const reading = await readPhoto(strange);
    expect(reading?.image).toBe(strange);
    expect(reading?.orientation).toBe(1);
  });

  it("se remet droite, quel que soit le sens où l'appareil l'a rangée", () => {
    // Une image de 4 sur 2, rangée couchée. La norme (Exif 2.32, « Orientation ») dit de quel côté vont sa première
    // ligne et sa première colonne : voici donc où arrivent ses deux coins du haut, à gauche puis à droite.
    const corners = [
      [[0, 0], [4, 0]],
      [[4, 0], [0, 0]],
      [[4, 2], [0, 2]],
      [[0, 2], [4, 2]],
      [[0, 0], [0, 4]],
      [[2, 0], [2, 4]],
      [[2, 4], [2, 0]],
      [[0, 4], [0, 0]],
    ];
    for (const [index, expected] of corners.entries()) {
      const [a, b, c, d, e, f] = turnFor(index + 1, 4, 2);
      const placed = [[0, 0], [4, 0]].map(([x = 0, y = 0]) => [a * x + c * y + e, b * x + d * y + f]);
      expect(placed, `sens ${index + 1}`).toEqual(expected);
    }
  });
});

describe("photo : le filigrane relu", () => {
  /** Quatre points gris, rouge, vert, bleu et opacité chacun ; le texte passe sur les deux premiers. */
  const pixels = (...grays: number[]) => Uint8ClampedArray.from(grays.flatMap((gray) => [gray, gray, gray, 255]));
  const [bare, expected] = [pixels(120, 120, 120, 120), pixels(174, 72, 120, 120)];

  it("est là quand l'image rendue est celle qu'on attendait, au grain du JPEG près", () => {
    expect(isMarked(bare, expected, expected)).toBe(true);
    expect(isMarked(bare, expected, pixels(169, 80, 117, 125))).toBe(true);
  });

  it("manque quand l'image rendue est la photo nue, ou qu'un texte invisible n'y change rien", () => {
    expect(isMarked(bare, expected, bare)).toBe(false);
    expect(isMarked(bare, expected, pixels(124, 116, 123, 118))).toBe(false);
    expect(isMarked(bare, bare, bare)).toBe(false);
  });

  it("ne suffit pas si l'image rendue n'est pas la photo", () => {
    expect(isMarked(bare, expected, pixels(174, 72, 255, 255))).toBe(false);
    for (const blank of [0, 255]) expect(isMarked(bare, expected, pixels(blank, blank, blank, blank)), String(blank)).toBe(false);
  });
});

describe("photo JPEG", () => {
  const { START, TABLES, IMAGE, END, PLAIN } = JPEG;

  it("ne change rien à une photo qui ne dit rien de plus que son image", async () => {
    expect(await read(PLAIN)).toEqual({ clues: [], cleaned: PLAIN });
    // Sans notes, elle est déjà droite.
    expect((await readPhoto(photo(PLAIN)))?.orientation).toBe(1);
  });

  it("perd le lieu, la date et l'appareil, sans qu'un octet de l'image change", async () => {
    const found = await read(bytes(START, segment(0xe1, bytes("Exif", 0, 0, exif())), TABLES, IMAGE, END));
    expect(found).toEqual({ clues: ["date", "device", "other", "place"], cleaned: PLAIN });
  });

  it("dit seulement ce qu'elle contient", async () => {
    const clues = async (parts: Parameters<typeof exif>[0]) => (await read(bytes(START, segment(0xe1, bytes("Exif", 0, 0, exif(parts))), IMAGE, END)))?.clues;
    expect(await clues({ place: false })).toEqual(["date", "device", "other"]);
    expect(await clues({ date: false, device: false })).toEqual(["other", "place"]);
    expect(await clues({ place: false, date: false, device: false })).toEqual(["other"]);
    // Un seul de ces numéros suffit, où que l'appareil le range : dans ses notes, dans celles de la prise de vue, ou près du lieu.
    const directory = (tag: number, value: number, count = 1) => bytes(u16(count), u16(tag), u16(4), u32(1), u32(value), u32(0));
    const said = async (notes: Uint8Array) => (await read(bytes(START, segment(0xe1, bytes("Exif", 0, 0, "MM", 0, 42, u32(8), notes)), IMAGE, END)))?.clues;
    const alone = (tag: number, under?: number) => said(under === undefined ? directory(tag, 1) : bytes(directory(under, 26), directory(tag, 1)));
    for (const [tag, under] of [[0x0132], [0x9003, 0x8769], [0x9004, 0x8769], [0x001d, 0x8825]] as const) expect(await alone(tag, under), String(tag)).toEqual(["date", "other"]);
    for (const [tag, under] of [[0x010f], [0x0110], [0xa431, 0x8769], [0xa434, 0x8769]] as const) expect(await alone(tag, under), String(tag)).toEqual(["device", "other"]);
    for (const tag of [0x0002, 0x0004]) expect(await alone(tag, 0x8825), String(tag)).toEqual(["other", "place"]);
    // Ce que le répertoire ne compte pas n'est pas à lui.
    expect(await said(directory(0x0110, 1, 0))).toEqual(["other"]);
  });

  it("garde le sens de l'image, et lui seul : sans lui, elle arriverait couchée", async () => {
    const side = segment(0xe1, bytes("Exif", 0, 0, sideOnly(6)));
    expect(side).toHaveLength(36);
    const found = await read(bytes(START, segment(0xe1, bytes("Exif", 0, 0, exif({ orientation: 6 }))), TABLES, IMAGE, END));
    expect(found?.cleaned).toEqual(bytes(START, side, TABLES, IMAGE, END));
    // Deux fois des notes : les navigateurs suivent les premières, même quand elles ne disent aucun sens.
    const notes = (orientation: number) => segment(0xe1, bytes("Exif", 0, 0, exif({ orientation })));
    expect((await read(bytes(START, notes(1), notes(6), TABLES, IMAGE, END)))?.cleaned).toEqual(PLAIN);
    expect((await read(bytes(START, notes(6), notes(3), TABLES, IMAGE, END)))?.cleaned).toEqual(bytes(START, side, TABLES, IMAGE, END));
    // De vieux Kodak finissent le nom de ces notes autrement que par un zéro. Chrome les suit : on les écrit alors comme tout le monde.
    for (const last of [1, 0xff]) {
      expect((await read(bytes(START, segment(0xe1, bytes("Exif", 0, last, exif({ orientation: 6 }))), TABLES, IMAGE, END)))?.cleaned).toEqual(bytes(START, side, TABLES, IMAGE, END));
    }
    // Une valeur qui n'existe pas ne se recopie pas : elle ne dit aucun sens.
    for (const orientation of [0, 9, 77]) expect((await read(bytes(START, notes(orientation), TABLES, IMAGE, END)))?.cleaned, String(orientation)).toEqual(PLAIN);
    // Des notes mal commencées ne se lisent pas : elles s'en vont, et ne changent rien au reste.
    const size = segment(0xe0, bytes("JFIF", 0, 1, 1, 1, u16(300), u16(300), 0, 0));
    for (const start of [bytes("Exif", 1, 0, "MM", 0, 42), bytes("Exif", 0, 0, "MM", 0, 43), bytes("Exif", 0, 0, "NN", 0, 42)]) {
      const wrong = segment(0xe1, bytes(start, exif({ orientation: 6 }).subarray(4)));
      expect((await read(bytes(START, size, wrong, TABLES, IMAGE, END)))?.cleaned, String(start)).toEqual(bytes(START, size, TABLES, IMAGE, END));
    }
  });

  it("garde la taille d'impression d'un scan, que macOS n'écrit en entier que dans ces notes", async () => {
    // L'en-tête dit « 300 », mais pas 300 quoi. Sans l'unité, une page A4 s'annonce large de 87 centimètres.
    const scan = (notes: Uint8Array) => bytes(START, segment(0xe0, bytes("JFIF", 0, 1, 1, 0, u16(300), u16(300), 0, 0)), segment(0xe1, bytes("Exif", 0, 0, notes)), TABLES, IMAGE, END);
    const [across, down] = [[300, 1], [300, 1]] as const;
    const found = await read(scan(exif({ orientation: 6, density: [across, down, 2] })));
    expect(found).toEqual({ clues: ["date", "device", "other", "place"], cleaned: scan(measuresOnly(6, 300)) });
    // Une photo qui ne dit rien d'autre ne change pas : il n'y a rien à lui retirer.
    expect(await read(scan(measuresOnly(1, 300)))).toEqual({ clues: [], cleaned: scan(measuresOnly(1, 300)) });
  });

  it("écrit cette taille d'une seule façon, en points par pouce, et seulement quand elle dit quelque chose", async () => {
    const kept = async (notes: Parameters<typeof exif>[0]) => (await read(bytes(START, segment(0xe1, bytes("Exif", 0, 0, exif(notes))), TABLES, IMAGE, END)))?.cleaned;
    const printed = (across: number, down = across) => bytes(START, segment(0xe1, bytes("Exif", 0, 0, measuresOnly(1, across, down))), TABLES, IMAGE, END);
    const sizes: readonly (readonly [Density, Uint8Array])[] = [
      // Photoshop écrit la même en dix-millièmes, un scanner en centimètres, et d'autres sans dire l'unité.
      [[[3_000_000, 10_000], [3_000_000, 10_000], 2], printed(300)],
      [[[11_811, 100], [11_811, 100], 3], printed(300)],
      [[[300, 1], [300, 1]], printed(300)],
      [[[204, 1], [98, 1], 2], printed(204, 98)],
      // 72 : ce que les lecteurs supposent quand rien n'est dit, et ce qu'écrivent les téléphones.
      [[[72, 1], [72, 1], 2], PLAIN],
      [[[2835, 100], [2835, 100], 3], PLAIN],
      // Sans mesure, ou impossibles.
      [[[1, 1], [1, 1], 1], PLAIN],
      [[[300, 0], [300, 1], 2], PLAIN],
      [[[0, 1], [300, 1], 2], PLAIN],
      [[[300, 1], [90_000, 1], 2], PLAIN],
    ];
    for (const [density, expected] of sizes) expect(await kept({ density }), String(density)).toEqual(expected);
    // Ou illisibles : rangées au-delà de la fin, ou écrites autrement que par une fraction. La largeur est la troisième entrée.
    for (const [distance, value] of [[8, 1], [3, 4]] as const) {
      const wrong = exif({ density: [[300, 1], [300, 1], 2] });
      wrong[8 + 2 + 2 * 12 + distance] = value;
      expect((await read(bytes(START, segment(0xe1, bytes("Exif", 0, 0, wrong)), TABLES, IMAGE, END)))?.cleaned, String(distance)).toEqual(PLAIN);
    }
    // Avec un temps de pose, c'est un appareil photo : ce nombre ne mesure rien, mais trahit sa marque.
    expect(await kept({ density: [[350, 1], [350, 1], 2], shot: true })).toEqual(PLAIN);
    // L'en-tête le répète souvent. Il y devient celui des téléphones, que l'en-tête soit devant ces notes ou derrière.
    const header = (density: number) => segment(0xe0, bytes("JFIF", 0, 1, 1, 1, u16(density), u16(density), 0, 0));
    const notes = segment(0xe1, bytes("Exif", 0, 0, exif({ shot: true })));
    for (const first of [[header(350), notes], [notes, header(350)]]) {
      expect((await read(bytes(START, ...first, TABLES, IMAGE, END)))?.cleaned).toEqual(bytes(START, header(72), TABLES, IMAGE, END));
    }
  });

  it("garde ses couleurs « Adobe RGB », que bien des appareils n'annoncent que dans ces notes", async () => {
    const noted = (notes: Uint8Array) => bytes(START, segment(0xe1, bytes("Exif", 0, 0, notes)), TABLES, IMAGE, END);
    const kept = async (notes: Parameters<typeof exif>[0]) => (await read(noted(exif({ shot: true, ...notes }))))?.cleaned;
    // Sans elles, Photoshop et darktable la montreraient plus terne qu'elle n'est.
    expect(await kept({ colors: [0xffff, "R03"] })).toEqual(noted(adobeOnly(1)));
    expect(await kept({ colors: [0xffff, "R03"], orientation: 6 })).toEqual(noted(adobeOnly(6)));
    expect(await kept({ colors: [0xffff, "R03"], orientation: 6, shot: false, density: [[300, 1], [300, 1], 2] })).toEqual(noted(adobeAndMeasures(6, 300)));
    // Quelques-uns l'écrivent hors de la norme : le nombre suffit alors.
    expect(await kept({ colors: [2, "R98"] })).toEqual(noted(adobeOnly(1)));
    // Déjà réduite à cela, elle ne change pas.
    expect(await read(noted(adobeOnly(6)))).toEqual({ clues: [], cleaned: noted(adobeOnly(6)) });
    // Les couleurs ordinaires n'ont pas besoin d'être dites, et « non calibré » seul ne dit rien.
    const usual: readonly Colors[] = [[1, "R98"], [1, "R03"], [0xffff, "R98"]];
    for (const colors of usual) expect(await kept({ colors }), String(colors)).toEqual(PLAIN);
  });

  it("ne garde que ce qui dessine l'image : tout morceau inconnu s'en va", async () => {
    const colors = segment(0xe2, bytes("ICC_PROFILE", 0, 1, 1, SRGB));
    const adobe = segment(0xee, bytes("Adobe", 0, 100, 0, 0, 0, 0, 1));
    const found = await read(
      bytes(
        START,
        segment(0xe0, bytes("JFIF", 0, 1, 2, 1, 0, 72, 0, 72, 2, 1, "vignet")),
        segment(0xe0, "JFXX vignette"),
        segment(0xe1, bytes("http://ns.adobe.com/xap/1.0/", 0, '<x exif:GPSLatitude="48,51.5N" tiff:Model="Neuf" photoshop:DateCreated="2026-12-24"/>')),
        colors,
        segment(0xe2, bytes("MPF", 0, "seconde image")),
        segment(0xe7, "inconnu"),
        segment(0xeb, "JP c2pa"),
        segment(0xed, "Photoshop 3.0 auteur"),
        adobe,
        segment(0xfe, "commentaire"),
        TABLES,
        IMAGE,
        segment(0xdc, bytes(u16(480), "Camille")),
        END,
      ),
    );
    expect(found?.clues).toEqual(["date", "device", "other", "place"]);
    // La vignette de l'en-tête montre parfois l'image d'avant le recadrage : il n'en reste que la mesure. Derrière l'image, son nombre de lignes, et rien de plus.
    expect(found?.cleaned).toEqual(bytes(START, segment(0xe0, bytes("JFIF", 0, 1, 2, 1, 0, 72, 0, 72, 0, 0)), colors, adobe, TABLES, IMAGE, segment(0xdc, bytes(u16(480))), END));
    // Ce qui porte le nom d'un morceau utile sans en être un s'en va aussi.
    for (const [marker, content] of [[0xc8, "Camille"], [0xf0, "Camille"], [0xe0, "JFIF"], [0xee, "Camille, 2026"], [0xee, "Adobe 2026"], [0xfe, ""]] as const) {
      expect(await read(bytes(START, segment(marker, content), TABLES, IMAGE, END)), `${marker} ${content}`).toEqual({ clues: ["other"], cleaned: PLAIN });
    }
    // Les tables et les mesures les plus rares restent.
    for (const marker of [0xc1, 0xcf, 0xdb, 0xdd, 0xdf]) {
      const rare = bytes(START, segment(marker, "rare"), TABLES, IMAGE, END);
      expect(await read(rare), String(marker)).toEqual({ clues: [], cleaned: rare });
    }
  });

  it("perd ce qui suit la fin de l'image : la vidéo d'une photo animée, qu'elle annonce, ou ce qu'un recadrage a laissé", async () => {
    expect(await read(bytes(PLAIN, "le bas de la photo"))).toEqual({ clues: ["other"], cleaned: PLAIN });
    for (const before of [0, 262_142, 600_000]) {
      const found = await read(bytes(PLAIN, new Uint8Array(before), u32(24), "ftypmp42 trois secondes de film"));
      expect(found, String(before)).toEqual({ clues: ["other", "video"], cleaned: PLAIN });
    }
    // Les mêmes lettres, par hasard au milieu de l'image, n'annoncent aucun film.
    const chance = bytes(START, TABLES, segment(0xda, "balayage"), "ftyp", END);
    expect(await read(chance)).toEqual({ clues: [], cleaned: chance });
  });

  it("garde les couleurs d'un écran, sans son nom, son numéro de série ni ses dates", async () => {
    const part = (order: number, count: number, content: Uint8Array) => segment(0xe2, bytes("ICC_PROFILE", 0, order, count, content));
    const [said, silent] = [profile(), profile({ clear: "ICC Profile" })];
    expect(await read(bytes(START, part(1, 1, said), TABLES, IMAGE, END))).toEqual({ clues: ["other"], cleaned: bytes(START, part(1, 1, silent), TABLES, IMAGE, END) });
    // Trop long pour un seul morceau, il est coupé n'importe où, parfois au milieu d'un nom.
    const cut = (content: Uint8Array) => bytes(part(1, 3, content.subarray(0, 50)), part(2, 3, content.subarray(50, 215)), part(3, 3, content.subarray(215)));
    expect((await read(bytes(START, cut(said), TABLES, IMAGE, END)))?.cleaned).toEqual(bytes(START, cut(silent), TABLES, IMAGE, END));
    // Chaque morceau dit son rang : rangés dans le désordre, ils font le même profil.
    const mixed = (content: Uint8Array) => bytes(part(2, 3, content.subarray(50, 215)), part(3, 3, content.subarray(215)), part(1, 3, content.subarray(0, 50)));
    expect((await read(bytes(START, mixed(said), TABLES, IMAGE, END)))?.cleaned).toEqual(bytes(START, mixed(silent), TABLES, IMAGE, END));
    // Celui que tout le monde partage ne dit rien de personne. Sous le même nom, un autre dit le jour où il a été fait.
    const shared = bytes(START, part(1, 1, SRGB), TABLES, IMAGE, END);
    expect(await read(shared)).toEqual({ clues: [], cleaned: shared });
    expect(await read(bytes(START, part(1, 1, profile({ name: "sRGB", device: false })), TABLES, IMAGE, END))).toEqual({
      clues: ["other"],
      cleaned: bytes(START, part(1, 1, profile({ name: "sRGB", device: false, clear: "sRGB" })), TABLES, IMAGE, END),
    });
  });

  it("se lit comme la lisent les navigateurs, quand des octets traînent entre deux morceaux", async () => {
    for (const stray of [bytes(7), bytes("reste"), bytes(0xff, 0, 9), bytes(0xff, 0xff, 0xff)]) {
      expect(await read(bytes(START, TABLES, stray, IMAGE, END)), String(stray)).toEqual({ clues: ["other"], cleaned: PLAIN });
    }
  });

  it("suit une image écrite en plusieurs passages", async () => {
    const twice = bytes(START, TABLES, IMAGE, segment(0xc4, "codes"), IMAGE, END);
    expect(await read(twice)).toEqual({ clues: [], cleaned: twice });
  });

  it("ne dit pas propre une photo sans sa marque de fin : ce qui est collé derrière passerait pour l'image", async () => {
    const endless = bytes(START, TABLES, IMAGE);
    for (const behind of [bytes(), bytes("48.8566 N, 2.3522 E, le 24 décembre"), bytes(0xff)]) expect(await read(bytes(endless, behind)), String(behind)).toEqual({ clues: [], cleaned: null });
  });

  it("trouve la fin d'une grande image, où que tombent ses octets", async () => {
    // Lue par fenêtres : une marque peut être à cheval sur deux.
    for (const length of [262_143, 262_144, 262_145, 600_000]) {
      const scan = bytes(segment(0xda, "balayage"), new Uint8Array(length).fill(7));
      const found = await read(bytes(START, scan, END, "reste"));
      expect(found?.clues, String(length)).toEqual(["other"]);
      expect(found?.cleaned?.length, String(length)).toBe(2 + scan.length + 2);
    }
  });

  it("ne prétend pas avoir nettoyé une photo qu'elle n'a pas su lire", async () => {
    // Un morceau compte les deux octets de sa longueur : elle ne peut pas être plus petite.
    const tiny = bytes(START, 0xff, 0xe1, u16(1), TABLES, IMAGE, END);
    for (const broken of [bytes(START, 0xff, "n'importe quoi"), bytes(START, END, "rien avant la fin"), bytes(START, 0xff, 0xe1, u16(9000), "coupé"), tiny]) {
      expect(await read(broken)).toEqual({ clues: [], cleaned: null });
    }
  });
});

describe("photo PNG", () => {
  const chunk = (type: string, content: Uint8Array | string = "") => {
    const body = bytes(type, content);
    return bytes(u32(content.length), body, u32(crc32(body)));
  };
  const START = bytes(0x89, "PNG", 13, 10, 26, 10);
  const HEAD = chunk("IHDR", "0123456789012");
  const IMAGE = bytes(chunk("IDAT", "pixels"), chunk("IDAT", "suite"));
  /** Un profil de couleurs y a un nom, puis il est compressé. */
  const colors = (name: string, content: Uint8Array) => chunk("iCCP", bytes(name, 0, 0, Uint8Array.from(deflateSync(content))));
  const SHARED = colors("ICC Profile", SRGB);
  const PLAIN = bytes(START, HEAD, SHARED, IMAGE, chunk("IEND"));

  it("ne garde que ce qui dessine l'image, ni texte, ni date, ni ce qui suit la fin", async () => {
    expect(await read(PLAIN)).toEqual({ clues: [], cleaned: PLAIN });
    const found = await read(
      bytes(START, HEAD, SHARED, chunk("eXIf", exif()), chunk("tEXt", bytes("Author", 0, "Camille")), chunk("sPLT", bytes("Palette de Camille", 0, 8)), chunk("tIME", "1234567"), IMAGE, chunk("caBX", "origine"), chunk("IEND"), "le bas de la capture, avant recadrage"),
    );
    expect(found).toEqual({ clues: ["date", "device", "other", "place"], cleaned: PLAIN });
  });

  it("garde le sens de l'image, dans un morceau neuf", async () => {
    const found = await read(bytes(START, HEAD, chunk("eXIf", exif({ orientation: 8 })), IMAGE, chunk("IEND")));
    expect(found?.cleaned).toEqual(bytes(START, HEAD, chunk("eXIf", sideOnly(8)), IMAGE, chunk("IEND")));
    const scan = await read(bytes(START, HEAD, chunk("eXIf", exif({ density: [[300, 1], [300, 1], 2] })), IMAGE, chunk("IEND")));
    expect(scan?.cleaned).toEqual(bytes(START, HEAD, chunk("eXIf", measuresOnly(1, 300)), IMAGE, chunk("IEND")));
  });

  it("garde la taille d'impression d'un scan, mais pas celle d'un appareil photo, qui trahirait sa marque", async () => {
    const image = (...more: Uint8Array[]) => bytes(START, HEAD, ...more, IMAGE, chunk("IEND"));
    const size = chunk("pHYs", bytes(u32(13_780), u32(13_780), 1));
    expect((await read(image(size, chunk("eXIf", exif()))))?.cleaned).toEqual(image(size));
    const camera = chunk("eXIf", exif({ shot: true, orientation: 6 }));
    for (const first of [[size, camera], [camera, size]]) expect((await read(image(...first)))?.cleaned).toEqual(image(chunk("eXIf", sideOnly(6))));
  });

  it("coupe un morceau plus long qu'il ne peut l'être : les lecteurs sautent ce qui dépasse, et n'en disent rien", async () => {
    const image = (type: string, content: Uint8Array) => bytes(START, HEAD, chunk(type, content), IMAGE, chunk("IEND"));
    const sizes = { PLTE: 768, tRNS: 256, cHRM: 32, gAMA: 4, sBIT: 4, sRGB: 1, cICP: 4, mDCV: 24, cLLI: 8, bKGD: 6, hIST: 512, pHYs: 9, acTL: 8, fcTL: 26 };
    for (const [type, size] of Object.entries(sizes)) {
      const full = new Uint8Array(size).fill(7);
      expect(await read(image(type, full)), type).toEqual({ clues: [], cleaned: image(type, full) });
      expect(await read(image(type, bytes(full, "Camille"))), type).toEqual({ clues: ["other"], cleaned: image(type, full) });
    }
    // Le premier et le dernier, que toute image porte.
    expect((await read(bytes(START, chunk("IHDR", "0123456789012Camille"), IMAGE, chunk("IEND", "Camille"))))?.cleaned).toEqual(bytes(START, HEAD, IMAGE, chunk("IEND")));
  });

  it("garde les couleurs d'un écran, sans son nom ni son numéro de série", async () => {
    const found = await read(bytes(START, HEAD, colors("Bureau de Camille", profile()), IMAGE, chunk("IEND")));
    expect(found?.clues).toEqual(["other"]);
    const [before, after] = [START.length + HEAD.length, IMAGE.length + 12];
    const kept = found?.cleaned?.subarray(before, -after) ?? bytes();
    const named = "ICC Profile\0\0";
    expect(new TextDecoder("latin1").decode(kept.subarray(4, 8 + named.length))).toBe(`iCCP${named}`);
    const content = kept.subarray(8, -4);
    expect(Uint8Array.from(inflateSync(content.subarray(named.length)))).toEqual(profile({ clear: "ICC Profile" }));
    // La longueur et la somme de contrôle sont celles du nouveau contenu ; le reste n'a pas bougé.
    expect(kept).toEqual(chunk("iCCP", content));
    expect(found?.cleaned).toEqual(bytes(START, HEAD, kept, IMAGE, chunk("IEND")));
  });

  it("ne garde du profil qu'un nom neutre, même s'il n'y avait rien d'autre à en retirer", async () => {
    const image = (name: string) => bytes(START, HEAD, colors(name, SRGB), IMAGE, chunk("IEND"));
    expect(await read(image("Bureau de Camille"))).toEqual({ clues: ["other"], cleaned: image("ICC Profile") });
    // Ceux qu'écrivent d'eux-mêmes Chrome, macOS, Photoshop ou la bibliothèque PNG.
    for (const name of ["_", "icc", "ICCProfile", "ICC profile", "Photoshop ICC profile", "kCGColorSpaceDisplayP3", "sRGB IEC61966-2.1"]) {
      expect(await read(image(name)), name).toEqual({ clues: [], cleaned: image(name) });
    }
  });

  it("ne change pas les couleurs en silence : un profil qu'on ne sait pas relire, et la photo n'est pas dite propre", async () => {
    const packed = Uint8Array.from(deflateSync(SRGB));
    const broken = {
      "un profil abîmé": bytes("Bureau de Camille", 0, 0, "abîmé"),
      "un profil sans nom": bytes("abîmé"),
      // Des lecteurs suivent ce profil sans regarder ce qui le suit.
      "un profil et des octets derrière lui": bytes("icc", 0, 0, packed, "reste"),
      "un profil démesuré": bytes("icc", 0, 0, Uint8Array.from(deflateSync(bytes(SRGB, new Uint8Array(4 * 1024 * 1024))))),
    };
    for (const [what, content] of Object.entries(broken)) expect(await read(bytes(START, HEAD, chunk("iCCP", content), IMAGE, chunk("IEND"))), what).toEqual({ clues: [], cleaned: null });
  });

  it("lit aussi ce qu'écrit une application de retouche", async () => {
    const found = await read(bytes(START, HEAD, chunk("iTXt", bytes("XML:com.adobe.xmp", 0, 0, 0, 0, 0, '<x xmp:CreateDate="2026-12-24"/>')), IMAGE, chunk("IEND")));
    expect(found?.clues).toEqual(["date", "other"]);
  });

  it("ne prétend pas avoir nettoyé une image coupée", async () => {
    for (const cut of [bytes(START, HEAD, IMAGE.subarray(0, 12)), PLAIN.slice(0, -1)]) expect(await read(cut), String(cut.length)).toEqual({ clues: [], cleaned: null });
  });

  it("ne retire pas un morceau qu'elle ne connaît pas, s'il se dit indispensable à l'image", async () => {
    // Une majuscule d'abord : sans lui, l'image ne se lit plus. Xcode en met un devant celles d'une application iPhone.
    for (const type of ["CgBI", "XxXx"]) expect(await read(bytes(START, chunk(type, "0123"), HEAD, IMAGE, chunk("IEND"))), type).toEqual({ clues: [], cleaned: null });
    expect(await read(bytes(START, HEAD, chunk("xxXx", "0123"), IMAGE, chunk("IEND")))).toEqual({ clues: ["other"], cleaned: bytes(START, HEAD, IMAGE, chunk("IEND")) });
  });
});

describe("photo WebP", () => {
  const chunk = (type: string, content: Uint8Array) => bytes(type, u32le(content.length), content, content.length % 2 === 1 ? 0 : []);
  const file = (...chunks: Uint8Array[]) => bytes("RIFF", u32le(4 + chunks.reduce((sum, { length }) => sum + length, 0)), "WEBP", ...chunks);
  /** L'en-tête dit ce que contient le fichier : 0x08 des informations, 0x04 un texte d'application, 0x20 des couleurs. */
  const head = (flags: number) => chunk("VP8X", bytes(flags, 0, 0, 0, 1, 2, 3, 4, 5, 6));
  const COLORS = chunk("ICCP", SRGB);
  const IMAGE = chunk("VP8 ", bytes("image"));

  it("perd ses informations, et l'en-tête ne les annonce plus", async () => {
    const found = await read(bytes(file(head(0x2c), COLORS, IMAGE, chunk("EXIF", exif()), chunk("XMP ", bytes("<x/>")), chunk("C2PA", bytes("origine"))), "reste"));
    expect(found).toEqual({ clues: ["date", "device", "other", "place"], cleaned: file(head(0x20), COLORS, IMAGE) });
  });

  it("ne change rien à une image simple, et garde le sens d'une autre", async () => {
    expect(await read(file(IMAGE))).toEqual({ clues: [], cleaned: file(IMAGE) });
    const found = await read(file(head(0x08), IMAGE, chunk("EXIF", bytes("Exif", 0, 0, exif({ orientation: 3 })))));
    expect(found?.cleaned).toEqual(file(head(0x08), IMAGE, chunk("EXIF", sideOnly(3))));
    // Sa taille d'impression n'est écrite nulle part ailleurs : l'en-tête annonce encore ces notes.
    const scan = await read(file(head(0x0c), IMAGE, chunk("EXIF", exif({ density: [[300, 1], [300, 1], 2] }))));
    expect(scan?.cleaned).toEqual(file(head(0x08), IMAGE, chunk("EXIF", measuresOnly(1, 300))));
  });
});

describe("photo WebP : ce qui se cache dans ses morceaux", () => {
  const chunk = (type: string, content: Uint8Array) => bytes(type, u32le(content.length), content, content.length % 2 === 1 ? 0 : []);
  const file = (...chunks: Uint8Array[]) => bytes("RIFF", u32le(4 + bytes(...chunks).length), "WEBP", ...chunks);
  const IMAGE = chunk("VP8 ", bytes("image"));

  it("garde les couleurs d'un écran, sans son nom ni son numéro de série", async () => {
    const found = await read(file(chunk("ICCP", profile()), IMAGE));
    expect(found).toEqual({ clues: ["other"], cleaned: file(chunk("ICCP", profile({ clear: "ICC Profile" })), IMAGE) });
  });

  it("ne garde de chaque image d'une suite que ce qui la dessine", async () => {
    const frame = (...parts: Uint8Array[]) => chunk("ANMF", bytes("place et durée..", ...parts));
    const [alpha, start] = [chunk("ALPH", bytes("voile")), chunk("ANIM", bytes("fond!!"))];
    const found = await read(file(start, frame(alpha, IMAGE, chunk("EXIF", exif()), chunk("XMP ", bytes("Camille"))), frame(IMAGE)));
    expect(found).toEqual({ clues: ["date", "device", "other", "place"], cleaned: file(start, frame(alpha, IMAGE), frame(IMAGE)) });
    expect(await read(file(start, frame(alpha, IMAGE), frame(IMAGE)))).toMatchObject({ clues: [] });
  });

  it("ne garde de l'en-tête étendu que ses dix octets", async () => {
    const said = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6];
    const found = await read(file(chunk("VP8X", bytes(said, "Camille")), IMAGE));
    expect(found).toEqual({ clues: ["other"], cleaned: file(chunk("VP8X", bytes(said)), IMAGE) });
  });

  it("ne garde du fond d'une suite d'images que ses six octets, et rien s'il est rangé dans l'une d'elles", async () => {
    const frame = (...parts: Uint8Array[]) => chunk("ANMF", bytes("place et durée..", ...parts));
    const found = await read(file(chunk("ANIM", bytes("fond!!", "Camille")), frame(chunk("ANIM", bytes("Camille")), IMAGE)));
    expect(found).toEqual({ clues: ["other"], cleaned: file(chunk("ANIM", bytes("fond!!")), frame(IMAGE)) });
  });

  it("se lit comme la lisent les navigateurs, quand elle annonce un octet de trop", async () => {
    // Le dernier octet, qui ne sert qu'à tomber juste, est compté sans être écrit.
    const short = file(IMAGE).subarray(0, -1);
    expect((await read(Uint8Array.from(short)))?.cleaned).toEqual(bytes("RIFF", u32le(4 + IMAGE.length - 1), "WEBP", IMAGE.subarray(0, -1)));
    expect(await read(Uint8Array.from(short.subarray(0, -1)))).toEqual({ clues: [], cleaned: null });
  });
});

describe("photo HEIC ou AVIF", () => {
  const item = (id: number, type: string, name = "", content = "") => box("infe", 2, 0, 0, 0, u16(id), u16(0), type, name, 0, content);
  const FTYP = box("ftyp", "heic", u32(0), "mif1heic");

  /** Ce que lit un répertoire, puis le nom de l'application qui l'a écrit. */
  const handler = (name: string | Uint8Array) => box("hdlr", u32(0), u32(0), "pict", new Uint8Array(12), name);

  /**
   * Une image et ce que l'appareil y a joint, à la suite, dans le répertoire (`inside`) ou dans une boîte à eux (`behind`) ;
   * le répertoire dit où commence chacun. `first` : dans la toute première forme de cette liste d'adresses, sans mode.
   */
  function heic({ inside = false, behind = false, middle = [] as Uint8Array[], last = [] as Uint8Array[], colors = [] as Uint8Array[], size = [4, 3] as readonly [number, number], ties = [] as Uint8Array[], source = [] as Uint8Array[], notes = exif(), left = sideOnly(1), first = false } = {}, clear = false) {
    const image = bytes("les pixels de l'image");
    const details = bytes(u32(0), notes);
    const text = bytes('<x tiff:Model="Neuf" xmp:CreatorTool="Retouche"/>');
    const contents = [image, details, text];
    // Des notes vides, mais bien formées, à la place de celles de l'appareil ; des zéros à la place du reste.
    const cleared = [image, bytes(u32(0), left, new Uint8Array(details.length - 4 - left.length)), new Uint8Array(text.length)];
    const kept = clear ? cleared : contents;
    const more = (words: string) => (clear ? "\0".repeat(words.length) : words);
    /** 1 : l'adresse compte depuis « idat », dans ce répertoire. */
    const mode = (index: number) => u16(inside && index > 0 ? 1 : 0);
    const names = [item(1, "hvc1", clear ? "       " : "Camille", more("suite")), item(2, "Exif"), item(3, "mime", "", `application/rdf+xml\0${more("reste")}`)];
    const directory = (offsets: number[]) =>
      box(
        "meta",
        u32(0),
        handler(clear ? new Uint8Array(9) : "Retouche\0"),
        ...source,
        box("pitm", u32(0), u16(1)),
        box("iinf", u32(0), u16(names.length), ...names),
        box("iprp", box("ipco", ...colors, box("ispe", u32(0), u32(size[0]), u32(size[1])), box("udes", u32(0), clear ? new Uint8Array(9) : "légende\0\0"), box("free", clear ? new Uint8Array(5) : "reste")), ...ties),
        // Des adresses et des longueurs sur quatre octets.
        box("iloc", first ? 0 : 1, 0, 0, 0, 0x44, 0x00, u16(contents.length), ...contents.map((content, index) => bytes(u16(index + 1), first ? [] : mode(index), u16(0), u16(1), u32(offsets[index] ?? 0), u32(content.length)))),
        ...(inside ? [box("idat", ...kept.slice(1))] : []),
      );
    const data = FTYP.length + directory([0, 0, 0]).length + bytes(...middle).length + 8;
    const second = data + image.length + (behind ? 8 : 0);
    const offsets = inside ? [data, 0, details.length] : [data, second, second + details.length];
    const stored = behind ? [box("mdat", image), box("mdat", ...kept.slice(1))] : [box("mdat", ...(inside ? [image] : kept))];
    return bytes(FTYP, directory(offsets), ...middle, ...stored, ...last);
  }

  it("voit ses informations effacées sur place, sans que l'image bouge", async () => {
    // Rangées derrière l'image, elles gardent leur place aussi : des lecteurs refusent un fichier qui n'a plus ce qu'il annonce.
    for (const where of [{}, { inside: true }, { behind: true }, { first: true }]) {
      const found = await read(heic(where));
      expect(found?.clues, JSON.stringify(where)).toEqual(["date", "device", "other", "place"]);
      expect(found?.cleaned, JSON.stringify(where)).toEqual(heic(where, true));
    }
    // Quand les notes de l'appareil se taisent, le texte d'une application parle encore.
    expect((await read(heic({ notes: exif({ place: false, date: false, device: false }) })))?.clues).toEqual(["device", "other"]);
    // Des notes qui ne disent que le sens de l'image ont tout juste la place des nôtres.
    expect((await read(heic({ notes: sideOnly(6) })))?.cleaned).toEqual(heic({ notes: sideOnly(6) }, true));
  });

  /**
   * La même photo, dans les formes les plus larges de la norme : des numéros sur quatre octets, des longueurs et des
   * adresses sur huit, comptées depuis un point commun. Son répertoire est derrière elle, et son image en deux morceaux,
   * rangés à l'envers, avec les notes entre les deux.
   */
  function large(clear = false) {
    const long = (type: string, ...content: Parameters<typeof bytes>) => {
      const body = bytes(...content);
      return bytes(u32(1), type, u32(0), u32(body.length + 16), body);
    };
    const u64 = (value: number) => [...u32(0), ...u32(value)];
    const start = box("ftyp", "mp42", u32(0), "isomheic");
    const [top, bottom, notes] = [bytes("le haut de l'image"), bytes("puis le bas"), bytes(u32(6), "Exif", 0, 0, exif())];
    const named = (id: number, type: string) => box("infe", 3, 0, 0, 0, u32(id), u16(0), type, clear ? "       " : "Camille", 0);
    /** Un morceau : son rang, à quelle distance du début des données il commence, et sa longueur. */
    const extent = (rank: number, distance: number, { length }: Uint8Array) => bytes(u32(rank), u64(distance), u64(length));
    const place = (id: number, ...extents: Uint8Array[]) => bytes(u32(id), u16(0), u16(0), u64(start.length + 16), u16(extents.length), ...extents);
    return bytes(
      start,
      long("mdat", bottom, clear ? bytes(u32(0), sideOnly(1), new Uint8Array(notes.length - 30)) : notes, top),
      long(
        "meta",
        u32(0),
        handler(clear ? new Uint8Array(9) : "Retouche\0"),
        box("pitm", 1, 0, 0, 0, u32(1)),
        box("iinf", 1, 0, 0, 0, u32(2), named(1, "hvc1"), named(2, "Exif")),
        box("iloc", 2, 0, 0, 0, 0x88, 0x84, u32(2), place(1, extent(1, bottom.length + notes.length, top), extent(2, 0, bottom)), place(2, extent(1, bottom.length, notes))),
        long("iprp", box("ipco", box("ispe", u32(0), u32(4), u32(3))), box("ipma", 1, 0, 0, 1, u32(1), u32(1), 1, u16(0x8001))),
      ),
    );
  }

  it("se lit aussi dans les formes les plus larges, que presque personne n'écrit", async () => {
    expect(await read(large())).toEqual({ clues: ["date", "device", "other", "place"], cleaned: large(true) });
  });

  it("suit un répertoire rangé loin derrière l'image, mais n'en lit pas un démesuré", async () => {
    const zeros = new Uint8Array(9 * 1024 * 1024);
    const whole = large();
    const startOf = (type: string) => new TextDecoder("latin1").decode(whole).indexOf(type) - 4;
    /** Le même fichier, où cette boîte s'annonce plus longue de tous ces zéros. */
    const longer = (type: string) => {
      const file = whole.slice();
      const view = new DataView(file.buffer, startOf(type) + 12);
      view.setUint32(0, view.getUint32(0) + zeros.length);
      return file;
    };
    const [far, directory] = [longer("mdat"), startOf("meta")];
    expect((await readPhoto(new File([far.slice(0, directory), zeros, far.slice(directory)], "loin.heic")))?.cleaned?.size).toBe(whole.length + zeros.length);
    const free = bytes(u32(zeros.length), "free");
    expect(await readPhoto(new File([longer("meta"), free, zeros.slice(free.length)], "long.heic"))).toMatchObject({ cleaned: null, hidesPart: false });
  });

  it("garde sa taille d'impression, à la place des notes", async () => {
    for (const inside of [false, true]) {
      const scan = { inside, notes: exif({ density: [[300, 1], [300, 1], 2] }), left: measuresOnly(1, 300) };
      expect((await read(heic(scan)))?.cleaned, String(inside)).toEqual(heic(scan, true));
    }
    // Le sens de l'image, lui, y est une propriété : celui des notes ne sert à aucun lecteur.
    const turned = { notes: exif({ orientation: 6, density: [[600, 1], [600, 1], 2] }), left: measuresOnly(1, 600) };
    expect((await read(heic(turned)))?.cleaned).toEqual(heic(turned, true));
    expect((await readPhoto(photo(heic(turned))))?.orientation).toBe(1);
  });

  it("perd aussi la vidéo d'une photo animée, et ce que la page ne connaît pas", async () => {
    const moving = await read(heic({ last: [box("mpvd", "trois secondes de film")] }));
    expect(moving).toEqual({ clues: ["date", "device", "other", "place", "video"], cleaned: heic({}, true) });
    // Au milieu du fichier, la place reste, vide : tout ce qui suit garde son adresse.
    for (const length of [7, 300_000]) {
      const found = await read(heic({ middle: [box("uuid", new Uint8Array(length).fill(7))] }));
      expect(found?.cleaned, String(length)).toEqual(heic({ middle: [box("free", new Uint8Array(length))] }, true));
    }
  });

  it("garde les couleurs d'un écran, sans son nom ni son numéro de série", async () => {
    for (const kind of ["prof", "rICC"]) {
      const found = await read(heic({ colors: [box("colr", kind, profile())] }));
      expect(found?.cleaned, kind).toEqual(heic({ colors: [box("colr", kind, profile({ clear: "ICC Profile" }))] }, true));
    }
    // Des couleurs données par trois nombres, sans profil.
    expect((await read(heic({ colors: [box("colr", "nclx", "abcdefg")] })))?.cleaned).toEqual(heic({ colors: [box("colr", "nclx", "abcdefg")] }, true));
  });

  it("ne garde pas l'identifiant d'une propriété de fabricant, qui dirait lequel", async () => {
    const found = await read(heic({ colors: [box("uuid", "0123456789abcdef", "réglages de Camille")] }));
    expect(found?.cleaned).toEqual(heic({ colors: [box("uuid", new Uint8Array(16 + 19))] }, true));
  });

  it("n'est pas dite propre quand un recadrage n'a fait que cacher le reste de l'image", async () => {
    /** Une image, la part qu'il faut en montrer, et le lien entre les deux, dans les trois formes qu'il peut prendre. */
    const framed = (size: readonly [number, number], width: number, height: number, tie = 0) => ({
      size,
      colors: [box("clap", ...[width, 1, height, 1, 0, 1, 0, 1].map(u32))],
      ties: [[box("ipma", u32(0), u32(1), u16(1), 2, 0x81, 2)], [box("ipma", 0, 0, 0, 1, u32(1), u16(1), 2, u16(0x8001), u16(2))], [box("ipma", 1, 0, 0, 0, u32(1), u32(1), 2, 0x81, 2)]][tie] ?? [],
    });
    const hidden = { cleaned: null, hidesPart: true };
    for (const tie of [0, 1, 2]) expect(await readPhoto(photo(heic(framed([96, 64], 48, 32, tie)))), String(tie)).toMatchObject(hidden);
    for (const [width, height] of [[4000, 2984], [3984, 3000]] as const) expect(await readPhoto(photo(heic(framed([4000, 3000], width, height))))).toMatchObject(hidden);
    // Étroite, elle peut l'être en hauteur aussi.
    for (const [size, width, height] of [[[64, 104], 33, 80], [[104, 64], 80, 33], [[65, 104], 33, 104]] as const) expect(await readPhoto(photo(heic(framed(size, width, height)))), String(size)).toMatchObject(hidden);
    // Un encodeur, lui, ne cache que l'arrondi de ses blocs ; et libheif, comme macOS, complète à 64 points un côté plus petit.
    for (const [size, width, height] of [[[1002, 778], 1001, 777], [[4000, 3000], 4000, 2985], [[64, 64], 33, 33], [[64, 104], 33, 100], [[104, 64], 100, 33]] as const) {
      expect((await read(heic(framed(size, width, height))))?.cleaned, String(size)).toEqual(heic(framed(size, width, height), true));
    }
  });

  it("perd ce qu'on glisserait entre les descriptions, ou à la place d'une adresse", async () => {
    const note = await read(heic({ ties: [box("note", "Camille")] }));
    expect(note?.cleaned).toEqual(heic({ ties: [box("free", new Uint8Array(7))] }, true));
    // « Les données sont dans ce fichier » : tous l'écrivent ainsi, et c'est la seule adresse qui reste.
    const here = box("dinf", box("dref", u32(0), u32(1), box("url ", u32(1))));
    expect((await read(heic({ source: [here] })))?.cleaned).toEqual(heic({ source: [here] }, true));
    const elsewhere = box("dinf", box("dref", u32(0), u32(1), box("url ", u32(0), "file:///Users/camille\0")));
    expect((await read(heic({ source: [elsewhere] })))?.cleaned).toEqual(heic({ source: [box("free", new Uint8Array(elsewhere.length - 8))] }, true));
  });

  it("se lit comme la lisent les navigateurs, quand quelques zéros la suivent", async () => {
    for (const length of [1, 7, 8, 40]) expect((await read(heic({ last: [new Uint8Array(length)] })))?.cleaned, String(length)).toEqual(heic({}, true));
  });

  it("ne prétend pas avoir nettoyé un format qu'elle ne sait pas suivre", async () => {
    const strange = (from: string, to: string) => {
      const file = heic();
      file.set(latin1(to), new TextDecoder("latin1").decode(file).indexOf(from));
      return file;
    };
    /** Un seul octet change, à cette distance du nom de la boîte. */
    const altered = (name: string, distance: number, value: number) => {
      const file = heic();
      file[new TextDecoder("latin1").decode(file).indexOf(name) + distance] = value;
      return file;
    };
    const broken = {
      "une suite d'images": bytes(FTYP, box("moov", "une suite d'images")),
      "une image et une suite d'images": heic({ last: [box("moov", "une suite d'images")] }),
      "deux fois la même boîte : on ne sait pas laquelle suivre": heic({ source: [box("pitm", u32(0), u16(1))] }),
      // Ce qui la suit dans sa liste ne se verrait plus, et partirait tel quel.
      "une propriété plus longue que sa liste": altered("ispe", -1, 250),
      "une propriété plus courte que son en-tête": altered("ispe", -1, 4),
      "une note à la place de l'image à montrer": altered("pitm", 9, 2),
      "une image hors des données": altered("iloc", 22, 0),
      "une image sans longueur": altered("iloc", 27, 0),
      "une boîte plus longue que le fichier": bytes(FTYP, u32(900), "meta"),
      "un fichier coupé": bytes(heic().subarray(0, 400)),
      "une image d'un genre inconnu": strange("hvc1", "zzz1"),
      // Un JPEG entier, avec tout ce qu'il peut dire.
      "une image rangée en JPEG": strange("hvc1", "jpeg"),
      "une note d'un genre inconnu": strange("Exif", "zzzz"),
      "une propriété inconnue": strange("ispe", "zzzz"),
      "un élément chiffré": altered("infe", 11, 1),
      "une image rangée dans un autre élément": altered("iloc", 15, 2),
      "une image rangée dans un autre fichier": altered("iloc", 17, 1),
    };
    for (const [what, content] of Object.entries(broken)) expect(await read(content), what).toEqual({ clues: [], cleaned: null });
  });
});

/** Chaque nom, et ce qu'il devient. Repassé, il ne bouge plus : la liste montre celui que l'autre recevra. */
const renamed = (names: readonly (readonly [string, string])[], times = 1) =>
  names.map(([name]) => [name, times === 1 ? undatedName(name) : undatedName(undatedName(name))]);

describe("photo : le reste", () => {
  it("n'est lue qu'une fois, et dit quel fichier a bougé", async () => {
    const file = photo(bytes(0xff, 0xd8, 0xff, 0xd9));
    expect(readPhoto(file)).toBe(readPhoto(file));
    const moved = Object.defineProperty(photo(bytes(0xff, 0xd8), "déplacée.jpg"), "slice", {
      value: () => ({ arrayBuffer: () => Promise.reject(new DOMException("introuvable", "NotFoundError")) }),
    });
    await expect(readPhoto(moved)).rejects.toThrow(FileChangedError);
  });

  it("dit qu'elle a bougé, et non qu'on n'a pas su la nettoyer, même si c'est au dernier moment", async ({ onTestFinished }) => {
    const path = join(await mkdtemp(join(tmpdir(), "photo-")), "photo.jpg");
    onTestFinished(() => rm(dirname(path), { recursive: true }));
    await writeFile(path, talkative());
    const whole = await openAsBlob(path);
    // Lue en entier, puis réunie sans ses notes : c'est alors seulement qu'on en demande les deux premiers octets, seuls.
    const slice = (start: number, end: number) => {
      if (end === 2) rmSync(path);
      return whole.slice(start, end);
    };
    await expect(readPhoto(Object.defineProperty(photo(talkative()), "slice", { value: slice }))).rejects.toThrow(FileChangedError);
  });

  it("ne mêle pas deux contenus si elle est réenregistrée à l'instant où la page commence à la lire", async () => {
    // Firefox lit sans rien dire ce qui a pris la place du fichier. L'ancien contenu n'avait rien à cacher, le nouveau, si.
    const after = talkative();
    const before = bytes(JPEG.PLAIN, new Uint8Array(after.length - JPEG.PLAIN.length));
    let reads = 0;
    const slice = (start: number, end: number) => new Blob([(reads++ === 0 ? before : after).slice(start, end)]);
    const reading = await readPhoto(Object.defineProperty(photo(before), "slice", { value: slice }));
    expect(await contentOf(reading?.cleaned ?? null)).toEqual(JPEG.PLAIN);
  });

  it("perd la date que son nom répète", () => {
    const names = [
      ["IMG_20261224_184207.jpg", "IMG.jpg"],
      ["PXL_20261224_174207123.jpg", "PXL.jpg"],
      ["20261224_184207.jpg", "photo.jpg"],
      ["IMG-20261224-WA0012.jpg", "IMG-WA0012.jpg"],
      ["WhatsApp Image 2026-12-24 at 18.42.07.jpeg", "WhatsApp Image.jpeg"],
      ["Capture d’écran 2026-12-24 à 18.42.07.png", "Capture d’écran.png"],
      ["photo_2026-12-24_18-42-07.jpg", "photo.jpg"],
      ["Screenshot_20261224-184207_Chrome.png", "Screenshot_Chrome.png"],
      ["Screenshot 2026-12-24 at 6.42.07\u202fPM.png", "Screenshot.png"],
      ["FB_IMG_1798134127345.jpg", "FB_IMG.jpg"],
      ["1798134127345.png", "photo.png"],
      ["1262304000000.png", "photo.png"],
      // Oppo, Realme, OnePlus ; un drone ; WeChat ; sans les secondes ; par une application de scan ; par Photo Booth.
      ["IMG20261224184207.jpg", "IMG.jpg"],
      ["DJI_20261224184207_0001_D.JPG", "DJI_0001_D.JPG"],
      ["微信图片_20261224184207.jpg", "微信图片.jpg"],
      ["DSC_0001_BURST20261224184207123_COVER.jpg", "DSC_0001_BURST_COVER.jpg"],
      ["IMG_20261224_1842.jpg", "IMG.jpg"],
      ["CamScanner 12-24-2026 18.42.jpg", "CamScanner.jpg"],
      ["Photo le 24-12-2026 à 18.42.jpg", "Photo le.jpg"],
      ["Photo on 12-24-26 at 6.42 PM.jpg", "Photo on.jpg"],
      ["photo_5@24-12-2026_18-42-07.jpg", "photo_5.jpg"],
      ["Picsart_26-12-24_18-42-07-123.jpg", "Picsart.jpg"],
      ["Photo 24-12-2026 18 42 07.jpg", "Photo.jpg"],
      // Avec le fuseau horaire, qui dit à peu près où l'on était.
      ["2026-12-24T18_42_07Z.jpg", "photo.jpg"],
      ["scan 2026-12-24T18-42-07.123+01_00.png", "scan.png"],
      ["photo 2026-12-24T18:42:07-05:00 recto.jpg", "photo recto.jpg"],
      ["IMG_20261224_184207+0100.jpg", "IMG.jpg"],
      ["IMG_20261224_184207-0002.jpg", "IMG-0002.jpg"],
      // Une capture, selon l'ordinateur et sa langue.
      ["Screenshot 2026-12-24 184207.png", "Screenshot.png"],
      ["Screenshot from 2026-12-24 18-42-07.png", "Screenshot from.png"],
      ["Screenshot 2026-12-24 at 18-42-07 Accueil.png", "Screenshot Accueil.png"],
      ["screencapture-exemple-fr-2026-12-24-18_42_07.png", "screencapture-exemple-fr.png"],
      ["Skärmavbild 2026-12-24 kl. 18.42.07.png", "Skärmavbild.png"],
      ["Captura de ecrã 2026-12-24, às 18.42.07.png", "Captura de ecrã.png"],
      ["Captura de pantalla 2026-12-24 a la(s) 18.42.07.png", "Captura de pantalla.png"],
      ["Captura de pantalla 2026-12-24 a las 6.42.07 p. m..png", "Captura de pantalla.png"],
      ["Schermata 2026-12-24 alle ore 18.42.07.png", "Schermata.png"],
      ["Näyttökuva 2026-12-24 kello 18.42.07.png", "Näyttökuva.png"],
      ["Képernyőfotó 2026-12-24 - 18.42.07.png", "Képernyőfotó.png"],
      ["Στιγμιότυπο 2026-12-24, 6.42.07 μ.μ..png", "Στιγμιότυπο.png"],
      ["スクリーンショット 2026-12-24 午後6.42.07.png", "スクリーンショット.png"],
      ["截屏2026-12-24 下午6.42.07.png", "截屏.png"],
      ["스크린샷 2026-12-24 오후 6.42.07.png", "스크린샷.png"],
      ["ภาพถ่ายหน้าจอ 2569-12-24 เวลา 18.42.07.png", "ภาพถ่ายหน้าจอ.png"],
      ["צילום מסך 2026-12-24 ב-18.42.07.png", "צילום מסך.png"],
      ["لقطة الشاشة 2026-12-24 في 6.42.07 م.png", "لقطة الشاشة.png"],
      // Plusieurs dates ; ou pas d'extension.
      ["IMG_20261224_184207_IMG_20261225_101112.jpg", "IMG_IMG.jpg"],
      ["dji_fly_20261224_184207_0123_1798134127345_photo.jpg", "dji_fly_0123_photo.jpg"],
      ["2026-12-24 permis IMG_20261224_184207.jpg", "2026-12-24 permis IMG.jpg"],
      ["WhatsApp Image 2026-12-24 at 18.42.07", "WhatsApp Image"],
      ["photo.20261224_184207", "photo"],
    ] as const;
    expect(renamed(names)).toEqual(names);
    expect(renamed(names, 2)).toEqual(names);
  });

  it("la perd aussi quand une application l'écrit à sa façon", () => {
    const names = [
      // Dropbox sur un téléphone, selon le pays ; Flameshot, sans les secondes ; grim ; VLC ; ChatGPT.
      ["Photo Dec 26 2024, 4 44 56 PM.jpg", "Photo.jpg"],
      ["Photo 24-12-2026, 18 42 07.jpg", "Photo.jpg"],
      ["2026-12-24_18-42.png", "photo.png"],
      ["2026-12-24_18_42.png", "photo.png"],
      ["2026-12-24 18-42.jpg", "photo.jpg"],
      ["IMG_20261224_18-42.jpg", "IMG.jpg"],
      ["20261224_18h42m07s_grim.png", "grim.png"],
      ["vlcsnap-2026-12-24-18h42m07s123.png", "vlcsnap.png"],
      ["ChatGPT Image Dec 24, 2026, 06_42_07 PM.png", "ChatGPT Image.png"],
      ["ChatGPT Image 2026年12月24日 18_42_07.png", "ChatGPT Image.png"],
      // WeChat, sur Android ; une caméra de voiture.
      ["mmexport1798134127345.jpg", "mmexport.jpg"],
      ["2026_1224_184207_0001.JPG", "0001.JPG"],
      // Des scanners : les centièmes derrière les secondes, un numéro collé devant ou derrière, un nom de page.
      ["img20261224_18420712.jpg", "img.jpg"],
      ["doc00012320261224184207.jpg", "doc000123.jpg"],
      ["doc20261224184207000123.jpg", "doc000123.jpg"],
      ["CamScanner 12-24-2026 18.42_1.jpg", "CamScanner_1.jpg"],
      ["CamScanner 12-24-2026 18.42 recto.jpg", "CamScanner recto.jpg"],
      ["Scan 24 Dec 26 18·42·07.jpg", "Scan.jpg"],
      ["Scan Dec 24, 2026 6·42·07 PM.jpg", "Scan.jpg"],
      // Ce qu'un logiciel ajoute derrière : une page, une copie, un doublon.
      ["CamScanner 12-24-2026 18.42_page-0001.jpg", "CamScanner_page-0001.jpg"],
      ["CamScanner 12-24-2026 18.42_1 (1).jpg", "CamScanner_1 (1).jpg"],
      ["CamScanner 12-24-2026 18.42 - Copie.jpg", "CamScanner - Copie.jpg"],
      ["CamScanner 12-24-2026 18.42 copy 2.jpg", "CamScanner copy 2.jpg"],
      ["Scan 24.12.2026, 18.42 - Kopie (2).jpg", "Scan - Kopie (2).jpg"],
      // Samsung Notes, une capture d'Edge, qui ne complète pas ses nombres, et l'ancien Picsart, qui oubliait l'année.
      ["Notes_261224_184207.jpg", "Notes.jpg"],
      ["Web capture_24-12-2026_18427_www.exemple.fr.jpeg", "Web capture_www.exemple.fr.jpeg"],
      ["PicsArt_12-24-06.42.07.jpg", "PicsArt.jpg"],
      ["2026_12_24 18_42 Office Lens.jpg", "Office Lens.jpg"],
      ["2-12-25, 913 AM Microsoft Lens.jpg", "Microsoft Lens.jpg"],
      ["Scannable Document on Dec 24, 2026 at 6_42_07 PM.png", "Scannable Document on.png"],
      // Le mois en lettres.
      ["24 décembre 2026 18h42.jpg", "photo.jpg"],
      ["Scan 24 déc. 2026 à 18.42.jpg", "Scan.jpg"],
      ["Dec 24, 2026 at 6.42.07 PM.jpg", "photo.jpg"],
      ["Foto 24 de diciembre de 2026 18.42.07.jpg", "Foto.jpg"],
      ["scan 2026-Dec-24 18-42-07.png", "scan.png"],
      ["cam_24Dec2026_184207.jpg", "cam.jpg"],
      ["carte Thu Dec 24 2026 18_42_07 GMT+0100 (heure normale d’Europe centrale).png", "carte Thu.png"],
      // Un site a remplacé les espaces.
      ["Screen_Shot_2026-12-24_at_6.42.07_PM.png", "Screen_Shot.png"],
      ["Screen-Shot-2026-12-24-at-6.42.07-PM.png", "Screen-Shot.png"],
      ["WhatsApp+Image+2026-12-24+at+18.42.07.jpeg", "WhatsApp+Image.jpeg"],
      ["WhatsApp%20Image%202026-12-24%20at%2018.42.07.jpeg", "WhatsApp Image.jpeg"],
      ["Capture%20d%E2%80%99%C3%A9cran%202026-12-24%20%C3%A0%2018.42.07.png", "Capture d’écran.png"],
      ["capture_d_ecran_2026-12-24_a___18.42.07.png", "capture_d_ecran.png"],
      // Photo Booth et les captures, dans d'autres langues ; l'arabe a parfois ses chiffres, et des marques qui ne se voient pas.
      ["Capture d’écran, le 2026-12-24 à 18 h 42 min 07 s.png", "Capture d’écran, le.png"],
      ["Photo le 2026-01-05 à 09 h 42.jpg", "Photo le.jpg"],
      ["Photo le 24-12-2026 a\u0300 18.42.jpg", "Photo le.jpg"],
      ["Fotografia, 24-12-26 - 18.42.jpg", "Fotografia.jpg"],
      ["Foto el 24-12-26 a las 9.42.jpg", "Foto el.jpg"],
      ["Fotó – 2026. 12. 24. 18.42.jpg", "Fotó.jpg"],
      ["Fotó – 2026. 01. 05. 9.42.jpg", "Fotó.jpg"],
      ["Fotka z 5. 1. 2026 o 9.42.jpg", "Fotka z.jpg"],
      ["Fotografija 24. 12. 2026. u 18.42.jpg", "Fotografija.jpg"],
      ["Снимок экрана — 2026-12-24 в 18.42.07.png", "Снимок экрана.png"],
      ["사진 26. 12. 24. 오후 6.42.jpg", "사진.jpg"],
      ["사진 26. 1. 5. 오전 9.42.jpg", "사진.jpg"],
      ["Foto pada 5-01-26, 9.42 PG.jpg", "Foto pada.jpg"],
      ["照片2026-1-5 上午9.42.jpg", "照片.jpg"],
      ["2026-1-5 09.42拍摄的照片.jpg", "拍摄的照片.jpg"],
      ["写真（2026-12-24 18.42）.jpg", "写真.jpg"],
      ["写真（2026-01-05 9.42）.jpg", "写真.jpg"],
      ["写真（2026-01-05 9.42） #2.jpg", "写真 #2.jpg"],
      ["Фото 24.12.2026, 18.42 #2.jpg", "Фото #2.jpg"],
      ["Fotó – 2026. 01. 05. 9.42 #2.jpg", "Fotó #2.jpg"],
      ["4-es 2026. 01. 05. napon 9.42 időpontban.jpg", "4-es időpontban.jpg"],
      ["Φωτογραφία στις 24-12-26, 6.42 μμ.jpg", "Φωτογραφία στις.jpg"],
      ["24-12-26 को शाम 6.42 पर तस्वीरें.jpg", "पर तस्वीरें.jpg"],
      ["صورة بتاريخ 24\u200f-12\u200f-2026 في 6.42 م.jpg", "صورة بتاريخ.jpg"],
      ["\u200fلقطة الشاشة ٢٠٢٦-١٢-٢٤ في ٦.٤٢.٠٧ م.png", "لقطة الشاشة.png"],
      ["IMG_۲۰۲۶۱۲۲۴_۱۸۴۲۰۷.jpg", "IMG.jpg"],
      // Entre parenthèses, elle les emporte.
      ["permis (2026-12-24 18.42.07).jpg", "permis.jpg"],
    ] as const;
    expect(renamed(names)).toEqual(names);
    expect(renamed(names, 2)).toEqual(names);
  });

  it("garde un nom que quelqu'un a écrit : une date seule, un prix, un numéro", () => {
    const written = [
      // Une date seule se voit, et elle sert peut-être.
      "2026-12-24 permis recto.jpg",
      "24-12-2026 permis.jpg",
      "24 décembre 2026 permis.jpg",
      "Adobe Scan 24 déc. 2026.jpg",
      "permis 2026-12-24 (2).jpg",
      "20261224 page 2.jpg",
      "loyer 2026-12.png",
      // Un numéro et un mot, devant elle ou derrière, n'en font pas une autre avec ses propres chiffres.
      "permis 1 recto 2026-12-24.jpg",
      "3 factures 2026_12_24.jpg",
      "iPhone 15 Pro 2026-12-24.jpg",
      "Lot 12 2026-12-24.jpg",
      "Lot 12 2026-12-24-01.jpg",
      "facture 12 mars 2026-12-24.jpg",
      "2026-12-24 avenant 2026-01-05.jpg",
      "24-12-2026 page 2 12-24.jpg",
      "24-12-2026 ticket 2 12.50.jpg",
      "2026 ticket 2 12.50.jpg",
      "loyer 12-2026 12.50.jpg",
      // Derrière elle, un prix ou une quantité n'est pas une heure.
      "loyer 2026-12-24 1200.jpg",
      "Loyer 2026-12-24 8.45.jpg",
      "2026-12-24 12.50 restaurant.jpg",
      "Ticket 2026-12-24 12.50 EUR.jpg",
      "Ticket 2026-12-24 12.50 copropriété.jpg",
      "Ticket 2026-12-24 12.50€.jpg",
      "Ticket 2026-12-24 EUR 12.50.jpg",
      "Ticket 2026-12-24 total 12.50.jpg",
      "Ticket 24 décembre 2026 12.50 EUR.jpg",
      "facture_20261224_1250.00.jpg",
      "plan 2026-12-24 v1.50.png",
      "lot 2026-12-24 45-23.jpg",
      // Deux dates, d'un jour à l'autre.
      "congés 24-12-2026_02-01-2027.jpg",
      "congés 24-12-2026 02-01-2027.jpg",
      "congés 2026-12-24_2027-01-02.jpg",
      "congés 24.12.2026-02.01.2027.jpg",
      "congés 2026-12-24-2027-01-02.jpg",
      "relevé 20260101-20261231.jpg",
      "relevé 01.01.2026 20261231.jpg",
      "bail 2026-12-24 24.12.26.jpg",
      // Un numéro n'est pas une date.
      "commande 1234567890123.jpg",
      "colis 1700123456789.jpg",
      // Avant 2010, ou plus tard qu'aujourd'hui, ces chiffres n'ont pas pu dater une photo.
      "1262303999999.jpg",
      "9999999999999.jpg",
      "1700123456789 colis.jpg",
      "dossier 20269999.jpg",
      "facture 00012345678.png",
      "06-12-34-12-45.jpg",
      "06.12.34.12.45.jpg",
      "2026-12-24 06 12 34 56 78.jpg",
      "2026-12-24 tel 06.12.34.56.78.jpg",
      "2026-12-24 0612345678.jpg",
      "plan 1.50 x 2.30.jpg",
      "scan 300dpi.jpg",
      "IMG_4521.HEIC",
      "permis.jpg",
      // Rien à en retirer : il ne change pas d'une lettre, même si un site l'a codé.
      "permis%20recto.jpg",
      "permis ٤٢.jpg",
    ];
    expect(written.map(undatedName)).toEqual(written);
  });
});
