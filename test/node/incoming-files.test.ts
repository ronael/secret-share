/** Ce qu'on lâche ou colle sur la page : des fichiers, un dossier, ou du texte qui n'est pas pour elle. */
import { describe, expect, it } from "vitest";
import { filesFrom, pastedFilesFrom } from "../../src/client/features/create/incoming-files";

const named = (name: string) => new File(["x"], name);

/** Ce que donne le navigateur. Un dossier y passe pour un fichier : seule son entrée le trahit. */
function transfer(content: { files?: File[]; folders?: File[]; text?: string }): DataTransfer {
  const { files = [], folders = [], text = "" } = content;
  const item = (file: File, isDirectory: boolean) => ({ kind: "file", getAsFile: () => file, webkitGetAsEntry: () => ({ isDirectory }) });
  const items = [
    ...files.map((file) => item(file, false)),
    ...folders.map((file) => item(file, true)),
    ...(text === "" ? [] : [{ kind: "string", getAsFile: () => null, webkitGetAsEntry: () => null }]),
  ];
  return { items, files: [...files, ...folders], getData: (type: string) => (type === "text/plain" ? text : "") } as unknown as DataTransfer;
}

describe("fichiers lâchés ou collés", () => {
  it("prend tous les fichiers lâchés, et met les dossiers à part", () => {
    const files = [named("a.pdf"), named("b.pdf")];
    expect(filesFrom(transfer({ files }))).toEqual({ files, folder: false });
    expect(filesFrom(transfer({ files, folders: [named("Vacances")] }))).toEqual({ files, folder: true });
    expect(filesFrom(transfer({ text: "du texte" }))).toBeNull();
  });

  it("colle une capture d'écran, et les fichiers copiés dans le Finder, qui y joint leurs noms", () => {
    const capture = [named("image.png")];
    expect(pastedFilesFrom(transfer({ files: capture }))?.files).toEqual(capture);
    // Le nom du fichier porte son « é » en deux caractères, le texte en un seul ; un nom perd parfois son extension.
    const copied = [named("re\u0301sume\u0301.pdf"), named("b.docx")];
    expect(pastedFilesFrom(transfer({ files: copied, text: "r\u00e9sum\u00e9.pdf\rb" }))?.files).toEqual(copied);
    expect(pastedFilesFrom(transfer({ folders: [named("Vacances")], text: "Vacances" }))?.folder).toBe(true);
  });

  it("colle une image dans un navigateur qui ne sait pas reconnaître un dossier (Firefox pour Android avant 141)", () => {
    const image = named("image.png");
    const data = { items: [{ kind: "file", getAsFile: () => image }], files: [image], getData: () => "" } as unknown as DataTransfer;
    expect(pastedFilesFrom(data)).toEqual({ files: [image], folder: false });
  });

  it("laisse coller le texte quand l'application a joint une image de ce qu'on copiait", () => {
    const cells = transfer({ files: [named("image.png")], text: "Loyer\t812\nCharges\t74" });
    expect(pastedFilesFrom(cells)).toBeNull();
    expect(pastedFilesFrom(transfer({ text: "le code : 4721" }))).toBeNull();
  });
});
