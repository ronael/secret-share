import { splitFileName } from "../../design-system/file-name";

/** Ce qu'on a lâché ou collé sur la page. */
export interface IncomingFiles {
  readonly files: readonly File[];
  /** Il y avait un dossier : le navigateur le donne comme un fichier, mais n'arrive pas à le lire. */
  readonly folder: boolean;
}

/** Null : ni fichier ni dossier, ce n'est pas pour nous. */
export function filesFrom(data: DataTransfer): IncomingFiles | null {
  const files: File[] = [];
  let folder = false;
  for (const item of data.items) {
    const file = item.kind === "file" ? item.getAsFile() : null;
    if (file === null) continue;
    // Firefox pour Android ne l'a que depuis 2025 (version 141) : sans elle, aucun dossier n'arrive non plus.
    if (item.webkitGetAsEntry?.()?.isDirectory === true) folder = true;
    else files.push(file);
  }
  return files.length > 0 || folder ? { files, folder } : null;
}

/**
 * Les fichiers du presse-papiers. Si l'application y a aussi mis un texte, comme un tableur dont
 * on copie des cellules, c'est lui qu'on voulait coller ; sauf si ce texte n'est que le nom des
 * fichiers, que le Finder ajoute à ceux qu'on copie, parfois sans leur extension.
 */
export function pastedFilesFrom(data: DataTransfer): IncomingFiles | null {
  const names = new Set(Array.from(data.files, (file) => file.name.normalize()).flatMap((name) => [name, splitFileName(name)[0]]));
  const lines = data.getData("text/plain").normalize().split(/[\r\n]+/);
  return lines.every((line) => line === "" || names.has(line)) ? filesFrom(data) : null;
}
