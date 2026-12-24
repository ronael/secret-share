/** Ce que la page dit d'une archive reçue : elle en lit la liste, sans rien extraire. */
import { describe, expect, it } from "vitest";
import { zip } from "../../src/client/features/create/zip";
import { insideArchive } from "../../src/client/features/open/risky-archive";

const NOTHING = { found: "nothing" };
const UNREADABLE = { found: "unreadable" };
const risky = (extension: string) => ({ found: "risky", extension });

/** Une archive de ces fichiers, faite par la page de création. */
async function archiveOf(...names: string[]): Promise<Blob> {
  const content = await zip(names.map((name) => new File(["x"], name)));
  return new Blob([await content.slice(0, content.size).arrayBuffer()]);
}

/** Écrite par un autre outil : des dossiers, des champs en plus et des commentaires, qu'une archive peut toujours avoir. */
function listed(name: string, extra = 0, comment = 0): Uint8Array<ArrayBuffer> {
  const bytes = new TextEncoder().encode(name);
  const record = new Uint8Array(46 + bytes.length + extra + comment);
  const view = new DataView(record.buffer);
  view.setUint32(0, 0x02014b50, true);
  view.setUint16(28, bytes.length, true);
  view.setUint16(30, extra, true);
  view.setUint16(32, comment, true);
  record.set(bytes, 46);
  return record;
}

/** `added` : des octets glissés devant la liste sans que l'archive le dise ; `after` : ce qui sépare la liste de la fin. */
function archiveWith(records: Uint8Array<ArrayBuffer>[], { comment = "", added = 0, after = 0 } = {}): Blob {
  const before = new Uint8Array(1000);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint32(12, records.reduce((sum, record) => sum + record.length, 0), true);
  end.setUint32(16, before.length, true);
  end.setUint16(20, comment.length, true);
  return new Blob([new Uint8Array(added), before, ...records, new Uint8Array(after), end.buffer, comment]);
}

describe("archive reçue", () => {
  it("prévient d'un programme rangé parmi d'autres fichiers, et de rien d'autre", async () => {
    expect(await insideArchive("2 fichiers.zip", await archiveOf("facture.pdf", "photo.jpg"))).toEqual(NOTHING);
    expect(await insideArchive("2 fichiers.zip", await archiveOf("facture.pdf", "Facture.PDF.EXE"))).toEqual(risky("exe"));
    expect(await insideArchive("ARCHIVE.ZIP", await archiveOf("facture.exe"))).toEqual(risky("exe"));
  });

  it("lit aussi les archives des autres outils : dossiers, applications de Mac, commentaires", async () => {
    const records = [listed("Vacances/", 32), listed("Vacances/plage.jpg", 36, 12)];
    expect(await insideArchive("a.zip", archiveWith(records, { comment: "Bonnes vacances" }))).toEqual(NOTHING);
    expect(await insideArchive("a.zip", archiveWith([...records, listed("Vacances\\menu.html")], { comment: "Bonnes vacances" }))).toEqual(risky("html"));
    // Une application de Mac est un dossier : aucun des fichiers qu'elle contient n'a l'air risqué.
    expect(await insideArchive("a.zip", archiveWith([listed("Jeu.app/Contents/MacOS/Jeu")]))).toEqual(risky("app"));
    // Entre la liste et la fin, une très grosse archive range de quoi compter plus loin.
    expect(await insideArchive("a.zip", archiveWith(records, { after: 76 }))).toEqual(NOTHING);
  });

  it("trouve la liste même quand des octets ajoutés devant l'archive la décalent : les outils l'ouvrent encore", async () => {
    for (const added of [7, 5000]) {
      expect(await insideArchive("a.zip", archiveWith([listed("facture.exe")], { added })), String(added)).toEqual(risky("exe"));
      expect(await insideArchive("a.zip", archiveWith([listed("facture.pdf")], { added })), String(added)).toEqual(NOTHING);
    }
  });

  it("ne regarde que les archives : un document Word en est une aussi, avec ses images à lui", async () => {
    const holding = archiveWith([listed("word/media/image1.svg")]);
    expect(await insideArchive("lettre.docx", holding)).toEqual(NOTHING);
    expect(await insideArchive("lettre.zip", holding)).toEqual(risky("svg"));
    // Un caractère invisible ne déguise pas l'extension.
    expect(await insideArchive("lettre.z\u200Dip", holding)).toEqual(risky("svg"));
  });

  it("dit qu'il ne voit pas ce que contient une archive d'un autre format", async () => {
    const names = ["a.rar", "a.7z", "A.TAR.GZ", "a.tgz", "a.lzh", "a.arj", "a.cpio", "a.Z", "a.7z.001"];
    for (const name of names) expect(await insideArchive(name, new Blob(["x"])), name).toEqual(UNREADABLE);
  });

  it("le dit aussi d'une archive rangée dans une autre, dont la liste ne montre que le nom", async () => {
    for (const inner of ["factures.7z", "Photos.ZIP", "sauvegarde.tar.gz", "factures.7z.001"]) {
      expect(await insideArchive("a.zip", await archiveOf("lisez-moi.txt", inner)), inner).toEqual(UNREADABLE);
    }
    // Un programme qu'on voit reste ce qu'il y a de plus utile à dire.
    expect(await insideArchive("a.zip", await archiveOf("factures.7z", "facture.exe"))).toEqual(risky("exe"));
  });

  it("dit de même, sans échouer ni figer, d'une archive abîmée ou piégée", async () => {
    expect(await insideArchive("a.zip", new Blob([]))).toEqual(UNREADABLE);
    expect(await insideArchive("a.zip", new Blob([new Uint8Array(200_000)]))).toEqual(UNREADABLE);
    const cut = await archiveOf("a.exe", "b.exe");
    expect(await insideArchive("a.zip", cut.slice(0, cut.size - 30))).toEqual(UNREADABLE);
    // Une fin qui annonce une liste vide, ou plus longue que toute l'archive.
    expect(await insideArchive("a.zip", archiveWith([]))).toEqual(UNREADABLE);
    expect(await insideArchive("a.zip", (await archiveOf("a.exe")).slice(-22))).toEqual(UNREADABLE);
    // Une fiche qui annonce un nom plus long que ce qui reste.
    const liar = listed("a.txt");
    new DataView(liar.buffer).setUint16(28, 0xffff, true);
    expect(await insideArchive("a.zip", archiveWith([liar]))).toEqual(UNREADABLE);
    // Une liste démesurée n'est pas lue, même juste.
    const endless = Array.from({ length: 140 }, () => listed("a.exe", 0xffff));
    expect(await insideArchive("a.zip", archiveWith(endless.slice(0, 2)))).toEqual(risky("exe"));
    expect(await insideArchive("a.zip", archiveWith(endless))).toEqual(UNREADABLE);
  });
});
