/** Ce que la page dit d'une archive reçue : elle en lit la liste, sans rien extraire. */
import { describe, expect, it } from "vitest";
import { zip } from "../../src/client/features/create/zip";
import { riskyExtensionInside } from "../../src/client/features/open/risky-archive";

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

function archiveWith(records: Uint8Array<ArrayBuffer>[], comment = ""): Blob {
  const before = new Uint8Array(1000);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint32(12, records.reduce((sum, record) => sum + record.length, 0), true);
  end.setUint32(16, before.length, true);
  end.setUint16(20, comment.length, true);
  return new Blob([before, ...records, end.buffer, comment]);
}

describe("archive reçue", () => {
  it("prévient d'un programme rangé parmi d'autres fichiers, et de rien d'autre", async () => {
    expect(await riskyExtensionInside("2 fichiers.zip", await archiveOf("facture.pdf", "photo.jpg"))).toBeNull();
    expect(await riskyExtensionInside("2 fichiers.zip", await archiveOf("facture.pdf", "Facture.PDF.EXE"))).toBe("exe");
    expect(await riskyExtensionInside("ARCHIVE.ZIP", await archiveOf("facture.exe"))).toBe("exe");
  });

  it("lit aussi les archives des autres outils : dossiers, applications de Mac, commentaires", async () => {
    const page = archiveWith([listed("Vacances/", 32), listed("Vacances/plage.jpg", 36, 12), listed("Vacances\\menu.html")], "Bonnes vacances");
    expect(await riskyExtensionInside("a.zip", page)).toBe("html");
    // Une application de Mac est un dossier : aucun des fichiers qu'elle contient n'a l'air risqué.
    expect(await riskyExtensionInside("a.zip", archiveWith([listed("Jeu.app/Contents/MacOS/Jeu")]))).toBe("app");
  });

  it("ne regarde que les archives ZIP : un document Word en est une aussi, avec ses images à lui", async () => {
    const holding = archiveWith([listed("word/media/image1.svg")]);
    expect(await riskyExtensionInside("lettre.docx", holding)).toBeNull();
    expect(await riskyExtensionInside("lettre.zip", holding)).toBe("svg");
  });

  it("ne dit rien, sans échouer ni figer, d'une archive abîmée ou piégée", async () => {
    expect(await riskyExtensionInside("a.zip", new Blob([]))).toBeNull();
    expect(await riskyExtensionInside("a.zip", new Blob([new Uint8Array(200_000)]))).toBeNull();
    const cut = await archiveOf("a.exe", "b.exe");
    expect(await riskyExtensionInside("a.zip", cut.slice(0, cut.size - 30))).toBeNull();
    // Une fiche qui annonce un nom plus long que ce qui reste.
    const liar = listed("a.txt");
    new DataView(liar.buffer).setUint16(28, 0xffff, true);
    expect(await riskyExtensionInside("a.zip", archiveWith([liar]))).toBeNull();
    // Une liste démesurée n'est pas lue, même juste.
    const endless = Array.from({ length: 140 }, () => listed("a.exe", 0xffff));
    expect(await riskyExtensionInside("a.zip", archiveWith(endless.slice(0, 2)))).toBe("exe");
    expect(await riskyExtensionInside("a.zip", archiveWith(endless))).toBeNull();
  });
});
