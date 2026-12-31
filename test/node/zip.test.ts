/** L'archive qui réunit plusieurs fichiers : écrite octet par octet, elle doit s'ouvrir partout, ou ne pas partir. */
import { crc32 as zlibCrc32 } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { archiveEntries } from "../../src/client/features/create/archive-entries";
import { crc32 } from "../../src/client/features/create/checksum";
import { FileChangedError } from "../../src/client/features/create/read-file";
import { zip, zipSize } from "../../src/client/features/create/zip";
import type { FileContent } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { readZip } from "./support/zip-reader";

const MIB = 1024 * 1024;
const MODIFIED = new Date(2026, 6, 14, 18, 32, 46);

function bytesOf(length: number, seed = 1): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length }, (_, index) => (index * 31 + seed) & 0xff);
}

function fileOf(name: string, content: Uint8Array<ArrayBuffer> | string = "x", lastModified = MODIFIED.getTime()): File {
  return new File([content], name, { lastModified });
}

/** Lit l'archive comme le chiffreur : par tranches, dans l'ordre, une seule fois. */
async function readAll(content: FileContent, slice = 5 * MIB): Promise<Uint8Array> {
  const out = new Uint8Array(content.size);
  for (let start = 0; start < content.size; start += slice) {
    out.set(new Uint8Array(await content.slice(start, Math.min(start + slice, content.size)).arrayBuffer()), start);
  }
  return out;
}

const namesOf = (...names: string[]) => archiveEntries(names.map((name) => fileOf(name))).map((entry) => entry.name);

/** Un fichier que `read` lit à sa place : `turn` compte les lectures. */
function fileReadBy(name: string, size: number, read: (start: number, end: number, turn: number) => Uint8Array<ArrayBuffer>): File {
  const file = fileOf(name, new Uint8Array(size));
  let turn = 0;
  const slice = (start = 0, end = size) => {
    turn += 1;
    const now = turn;
    return { arrayBuffer: async () => read(start, end, now).buffer };
  };
  return Object.defineProperty(file, "slice", { value: slice });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("archive ZIP", () => {
  it("calcule la même somme de contrôle que zlib, d'un coup ou par morceaux", () => {
    const bytes = bytesOf(300_000);
    expect(crc32(new Uint8Array(0))).toBe(0);
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(bytes)).toBe(zlibCrc32(bytes));
    expect(crc32(bytes.subarray(70_001), crc32(bytes.subarray(0, 70_001)))).toBe(zlibCrc32(bytes));
    // Elle avance de quatre octets en quatre octets : aucun ne se perd, où que tombent le début et la fin.
    for (let start = 0; start < 9; start++) {
      for (let end = start; end < 20; end++) expect(crc32(bytes.subarray(start, end), 0xdeadbeef)).toBe(zlibCrc32(bytes.subarray(start, end), 0xdeadbeef));
    }
  });

  it("range chaque fichier tel quel, avec son nom et sa somme", async () => {
    const files = [fileOf("contrat signé 📄.pdf", bytesOf(70_000)), fileOf("vide.txt", ""), fileOf("photo.jpg", bytesOf(3 * MIB + 7, 9))];
    const archive = readZip(await readAll(await zip(files)));
    expect(archive.map(({ name }) => name)).toEqual(["contrat signé 📄.pdf", "vide.txt", "photo.jpg"]);
    const originals = await Promise.all(files.map(async (file) => Buffer.from(await file.arrayBuffer())));
    expect(archive.every(({ content }, index) => originals[index]?.equals(content))).toBe(true);
  });

  it("s'écrit toujours ainsi : un champ faux, et un outil la refuse, ou perd les accents des noms", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 24, 18, 42) });
    // Format 2.0, nom en UTF-8, rien de compressé, à minuit, le 24 décembre 2026 ; la somme, les deux tailles, la longueur du nom, aucun champ en plus.
    const [common, name] = ["1400 0008 0000 0000 985d 4001ecda 03000000 03000000 0600 0000", "c3a92e747874"];
    const front = `504b0304 ${common} ${name} 6f7569`;
    // Dans le répertoire : écrite sous Unix, un fichier que son propriétaire peut modifier et les autres lire, au début de l'archive.
    const listed = `504b0102 1403 ${common} 0000 0000 0000 0000a481 00000000 ${name}`;
    const end = "504b0506 0000 0000 0100 0100 34000000 27000000 0000";
    const archive = Buffer.from(await readAll(await zip([fileOf("é.txt", "oui")])));
    expect(archive.toString("hex")).toBe(`${front}${listed}${end}`.replaceAll(" ", ""));
  });

  it("donne les mêmes octets, quelle que soit la taille des tranches lues", async () => {
    const files = [fileOf("a.txt", bytesOf(500)), fileOf("b.txt", bytesOf(41, 5))];
    const whole = await readAll(await zip(files));
    for (const slice of [1, 7, 64, 333]) expect(await readAll(await zip(files), slice)).toEqual(whole);
  });

  it("connaît sa taille d'avance, sans rien lire", async () => {
    const unread = fileReadBy("été 🌞.bin", 12_345, () => {
      throw new Error("lu trop tôt");
    });
    const files = [unread, unread, fileOf("vide.txt", "")];
    const same = files.map((file) => fileOf(file.name, new Uint8Array(file.size)));
    expect(zipSize(files)).toBe((await zip(same)).size);
    expect(zipSize(files)).toBe((await readAll(await zip(same))).length);
  });

  it("ne lit jamais plus d'un mégaoctet à la fois pour calculer une somme", async () => {
    const asked: number[] = [];
    await zip([
      fileReadBy("gros.bin", 5 * MIB + 3, (start, end) => {
        asked.push(end - start);
        return new Uint8Array(end - start);
      }),
    ]);
    expect(asked).toEqual([MIB, MIB, MIB, MIB, MIB, 3]);
  });

  it("ne date les fichiers que du jour de l'envoi, en UTC : ni leur propre date, ni l'heure, ni le fuseau", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Là où l'on envoie, c'est déjà le lendemain, ou encore la veille.
    for (const [zone, sentAt, day] of [["Pacific/Auckland", "2026-07-14T23:30:05Z", 15], ["America/Los_Angeles", "2026-07-14T00:30:05Z", 13]] as const) {
      vi.stubEnv("TZ", zone);
      vi.setSystemTime(sentAt);
      expect(new Date().getDate(), zone).toBe(day);
      const archive = readZip(await readAll(await zip([fileOf("a.txt"), fileOf("b.txt", "x", 0), fileOf("c.txt", "x", Date.now())])));
      expect(archive.map(({ modified }) => modified), zone).toEqual(Array.from({ length: 3 }, () => new Date(2026, 6, 14, 0, 0, 0)));
    }
  });

  it("échoue en nommant le fichier qui a changé entre les deux lectures", async () => {
    const changing = fileReadBy("en cours.xlsx", 2000, (start, end, turn) => new Uint8Array(end - start).fill(turn));
    const archive = await zip([fileOf("a.txt"), changing]);
    await expect(readAll(archive)).rejects.toMatchObject({ name: "FileChangedError", fileName: "en cours.xlsx" });
  });

  it("échoue en nommant le fichier raccourci, déplacé ou effacé depuis qu'on l'a choisi", async () => {
    const shorter = fileReadBy("raccourci.txt", 2000, () => new Uint8Array(1500));
    await expect(zip([shorter])).rejects.toMatchObject({ fileName: "raccourci.txt" });
    const missing = fileReadBy("effacé.txt", 2000, () => {
      throw new DOMException("A requested file or directory could not be found", "NotFoundError");
    });
    await expect(zip([missing])).rejects.toBeInstanceOf(FileChangedError);
    // Une autre panne n'est pas la faute du fichier : elle garde son nom.
    const broken = fileReadBy("ok.txt", 2000, () => {
      throw new RangeError("mémoire");
    });
    await expect(zip([broken])).rejects.toBeInstanceOf(RangeError);
  });

  it("s'arrête entre deux lectures quand on annule", async () => {
    const canceller = new AbortController();
    let reads = 0;
    const file = fileReadBy("gros.bin", 10 * MIB, (start, end) => {
      reads += 1;
      if (reads === 3) canceller.abort();
      return new Uint8Array(end - start);
    });
    await expect(zip([file], canceller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(reads).toBe(3);
  });
});

describe("noms dans l'archive", () => {
  it("numérote les fichiers du même nom, sans toucher aux autres", () => {
    expect(namesOf("rapport.pdf", "rapport.pdf", "notes", "rapport.pdf", "notes")).toEqual([
      "rapport.pdf",
      "rapport (2).pdf",
      "notes",
      "rapport (3).pdf",
      "notes (2)",
    ]);
    // Un nom déjà pris par un autre n'est pas donné une seconde fois.
    expect(namesOf("a.txt", "a (2).txt", "a.txt")).toEqual(["a.txt", "a (2).txt", "a (3).txt"]);
  });

  it("tient pour identiques les noms qu'un Mac ou Windows confondrait", () => {
    expect(namesOf("Rapport.PDF", "rapport.pdf")).toEqual(["Rapport.PDF", "rapport (2).pdf"]);
    // Le même « é », en un seul caractère ou en deux : le second, tel que le Mac l'écrit.
    expect(namesOf("caf\u00e9.txt", "cafe\u0301.txt")).toEqual(["caf\u00e9.txt", "caf\u00e9 (2).txt"]);
  });

  it("ne laisse aucun nom sortir du dossier où l'on extrait", () => {
    const names = namesOf("../../.ssh/authorized_keys", "..\\..\\demarrage.bat", "/etc/hosts", "C:\\a.txt", "..", ".", "", " ", "a/../b.txt");
    for (const name of names) {
      expect(name).not.toMatch(/[/\\:]/);
      expect(name).not.toMatch(/^[.\s]*$/);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it("retire ce qui cacherait la vraie extension, et ce que Windows refuse", () => {
    expect(namesOf("facture\u202egpj.exe", 'a<b>"c"|d?.txt', "tab\u0000ulation.txt")).toEqual(["facturegpj.exe", "a_b__c__d_.txt", "tabulation.txt"]);
  });

  it("reste rapide avec le plus grand nombre de fichiers permis, tous du même nom", () => {
    const files = Array.from({ length: projectConfig.limits.archiveMaxFiles }, () => fileOf("image.png"));
    const names = archiveEntries(files).map((entry) => entry.name);
    expect(new Set(names).size).toBe(files.length);
    expect(names.at(-1)).toBe(`image (${files.length}).png`);
  });
});
