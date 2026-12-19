import { describe, expect, it } from "vitest";
import { splitFileName } from "../../src/client/design-system/file-name";
import { isProgram } from "../../src/client/features/open/program";

describe("nom d'un fichier reçu", () => {
  it("garde l'extension à part, même derrière une longue suite d'espaces", () => {
    expect(splitFileName("rapport-final.pdf")).toEqual(["rapport-final", ".pdf"]);
    expect(splitFileName(`rapport.pdf${" ".repeat(200)}.exe`)).toEqual([`rapport.pdf${" ".repeat(200)}`, ".exe"]);
    expect(splitFileName(".bashrc")).toEqual([".bashrc", ""]);
    expect(splitFileName("sans-extension")).toEqual(["sans-extension", ""]);
  });

  it("reconnaît un programme, quelle que soit la casse, et rien d'autre", () => {
    for (const name of ["facture.exe", "Facture.PDF.EXE", "outil.msi", "script.ps1", "lettre.docm", "image.iso", "App.dmg"]) {
      expect(isProgram(name), name).toBe(true);
    }
    for (const name of ["facture.pdf", "photos.zip", "exe", "notes.txt", "clé.pem", "archive.tar.gz"]) {
      expect(isProgram(name), name).toBe(false);
    }
  });
});
