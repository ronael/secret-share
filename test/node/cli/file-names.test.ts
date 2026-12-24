import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { numbered, plainFileName, safeFileName } from "../../../src/cli/file-names";

describe("nom d'un fichier reçu", () => {
  it.each([
    "../../etc/passwd",
    "..",
    ".",
    "...",
    "/etc/passwd",
    "C:\\Windows\\system.ini",
    "..\\..\\démarrage.bat",
    "dossier/",
    "",
    " ",
  ])("ne mène jamais hors du dossier : %j", (received) => {
    const name = safeFileName(received);
    expect(name).not.toBe("");
    expect(name).not.toMatch(/[/\\:]/);
    expect(basename(name)).toBe(name);
    expect(join("reçus", name)).toBe(`reçus/${name}`);
  });

  it("garde tel quel un nom ordinaire", () => {
    for (const name of ["contrat signé (v2).pdf", "Rapport d'été.tar.gz", "photo", "日本語.txt"]) expect(safeFileName(name)).toBe(name);
  });

  it("ne laisse pas un fichier se cacher, se faire obéir d'un programme ou passer pour une option", () => {
    expect(safeFileName(".zshrc")).toBe("zshrc");
    expect(safeFileName(" .envrc")).toBe("envrc");
    expect(safeFileName("\u200D.zshrc")).toBe("zshrc");
    expect(safeFileName("\u2060-\uFEFF.\u00AD.envrc")).toBe("envrc");
    expect(safeFileName("--output=x")).toBe("output=x");
    // vim, less et more prennent « +… » pour une commande à exécuter.
    expect(safeFileName("+!id")).toBe("!id");
    expect(safeFileName("-+.zshrc")).toBe("zshrc");
    expect(safeFileName("NUL.txt")).toBe("_NUL.txt");
    expect(safeFileName("console.txt")).toBe("console.txt");
  });

  it("n'en laisse aucun que Windows prendrait pour un appareil : le secret y partirait sans retour", () => {
    for (const name of ["nul", "NUL .txt", "COM1.txt", "COM¹.txt", "lpt² .log", "CONIN$", "conout$.txt"]) expect(safeFileName(name)).toBe(`_${name}`);
    for (const name of ["COM10.txt", "NUL A.txt", "contrat.pdf"]) expect(safeFileName(name)).toBe(name);
  });

  it("le raccourcit pour qu'un disque l'accepte, sans perdre l'extension", () => {
    const long = safeFileName(`${"é".repeat(255)}.tar.gz`);
    expect(new TextEncoder().encode(numbered(long, 100)).length).toBeLessThanOrEqual(255);
    expect(long).toMatch(/^é+\.tar\.gz$/);
    expect(new TextEncoder().encode(safeFileName(`a.${"b".repeat(400)}`)).length).toBeLessThanOrEqual(255);
  });

  it("ne laisse pas la coupe donner au fichier un type que son nom d'origine n'avait pas", () => {
    // C'est d'après le nom d'origine que l'outil prévient d'un fichier dangereux, ou regarde dans une archive.
    for (const type of [".command", ".zip"]) expect(safeFileName(`${"a".repeat(240 - type.length)}${type}${"x".repeat(130)}`)).not.toContain(".");
  });

  it("se remplace par un nom que tout disque accepte, qui garde une extension ordinaire", () => {
    expect(plainFileName("plage \u0378.jpg")).toBe("secret.jpg");
    for (const name of ["photo", "a.\u0378", `a.${"b".repeat(400)}`]) expect(plainFileName(name)).toBe("secret");
  });

  it("se numérote quand la place est prise", () => {
    expect(numbered("rapport.pdf", 0)).toBe("rapport.pdf");
    expect(numbered("rapport.pdf", 1)).toBe("rapport (1).pdf");
    expect(numbered("archive.tar.gz", 2)).toBe("archive (2).tar.gz");
    expect(numbered("photo", 3)).toBe("photo (3)");
  });
});
