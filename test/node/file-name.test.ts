import { describe, expect, it } from "vitest";
import { splitFileName } from "../../src/client/design-system/file-name";
import { isRiskyFile } from "../../src/client/features/open/risky-file";
import { cleanFileName } from "../../src/crypto";

describe("nom d'un fichier reçu", () => {
  it("garde l'extension à part, même derrière une longue suite d'espaces", () => {
    expect(splitFileName("rapport-final.pdf")).toEqual(["rapport-final", ".pdf"]);
    expect(splitFileName(`rapport.pdf${" ".repeat(200)}.exe`)).toEqual([`rapport.pdf${" ".repeat(200)}`, ".exe"]);
    expect(splitFileName(".bashrc")).toEqual([".bashrc", ""]);
    expect(splitFileName("sans-extension")).toEqual(["sans-extension", ""]);
    // Une phrase n'est pas une extension : jamais coupée, elle déborderait.
    expect(splitFileName("Compte rendu. Suite de la réunion de lundi")).toEqual(["Compte rendu. Suite de la réunion de lundi", ""]);
  });

  it("garde aussi à part les plus longues des extensions dangereuses, que personne ne connaît par cœur", () => {
    const long = "msixbundle appxbundle appinstaller application settingcontent-ms library-ms searchconnector-ms sparseimage applescript mobileconfig flatpakref";
    const hidden = `Facture.pdf${" ".repeat(200)}`;
    for (const extension of long.split(" ")) {
      expect(isRiskyFile(`${hidden}.${extension}`), extension).toBe(true);
      expect(splitFileName(`${hidden}.${extension}`)).toEqual([hidden, `.${extension}`]);
    }
  });

  it("prévient d'un fichier qui agit à l'ouverture, quelle que soit la casse, et de rien d'autre", () => {
    for (const name of ["facture.exe", "Facture.PDF.EXE", "outil.msi", "script.ps1", "lettre.docm", "image.iso", "App.dmg", "maj.command", "wifi.mobileconfig", "facture.html", "facture.svg", "facture.xls"]) {
      expect(isRiskyFile(name), name).toBe(true);
    }
    for (const name of ["facture.pdf", "photos.zip", "exe", "notes.txt", "clé.pem", "archive.tar.gz", "budget.xlsx", "logo.png", ".env", "...", ""]) {
      expect(isRiskyFile(name), name).toBe(false);
    }
  });

  it("retire les points et les espaces de la fin en un seul passage, même d'un nom piégé", () => {
    expect(cleanFileName("facture.exe. ")).toBe("facture.exe");
    expect(isRiskyFile("facture.exe. . .")).toBe(true);
    // Une expression comme /\.+$/ repartirait de chaque point : la page de celui qui reçoit figerait.
    const trap = `${".".repeat(100_000)}x`;
    expect(cleanFileName(trap)).toBe(trap);
    expect(isRiskyFile(trap)).toBe(false);
  });

  it("prévient des mêmes fichiers que Gmail", () => {
    // https://support.google.com/mail/answer/6590, lu le 21 décembre 2026.
    const blocked =
      "ade adp apk appx appxbundle bat cab chm cmd com cpl diagcab diagcfg diagpkg dll dmg ex ex_ exe hta img ins iso isp jar jnlp js jse lib lnk " +
      "mde mjs msc msi msix msixbundle msp mst nsh pif ps1 scr sct shb sys vb vbe vbs vhd vxd wsc wsf wsh xll";
    for (const extension of blocked.split(" ")) expect(isRiskyFile(`fichier.${extension}`), extension).toBe(true);
  });

  it("ne se laisse pas cacher une extension derrière des points, des espaces ou de l'invisible", () => {
    // Firefox et Chrome retirent ces fins de nom en enregistrant : « maj.command. » devient « maj.command ».
    for (const end of [".", "...", " ", "\u00a0", "\u3000", " . .", "\u2003.\u2028"]) {
      expect(isRiskyFile(`maj.command${end}`), JSON.stringify(end)).toBe(true);
      expect(cleanFileName(`maj.command${end}`), JSON.stringify(end)).toBe("maj.command");
    }
    for (const name of ["maj.com\u200dmand", "maj.command\u200c", "maj.com\u00admand", "maj.command\u034f", "maj. command"]) {
      expect(isRiskyFile(name), JSON.stringify(name)).toBe(true);
    }
  });
});
