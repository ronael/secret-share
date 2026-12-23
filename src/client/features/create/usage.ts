/** Ce qui partira, comparé à ce que prend le service. */
import { textByteLength } from "../../../crypto";
import { projectConfig } from "../../../project/config/index";
import { zipSize } from "./zip";

export interface Usage {
  bytes: number;
  limit: number;
}

/** La taille du texte, une fois encodé. */
export function textUsage(text: string): Usage {
  return { bytes: textByteLength(text), limit: projectConfig.limits.textMaxBytes };
}

/** La taille du fichier, ou de l'archive qui les réunit. */
export function filesUsage(files: readonly File[]): Usage {
  const [file] = files;
  return { bytes: files.length > 1 ? zipSize(files) : (file?.size ?? 0), limit: projectConfig.limits.fileMaxBytes };
}

/** Des fichiers trop lourds pour partir : celui-ci seul, ou tous ensemble. */
export function tooHeavy(files: readonly File[]): "file-too-large" | "files-too-large" | null {
  const { bytes, limit } = filesUsage(files);
  if (bytes <= limit) return null;
  return files.length > 1 ? "files-too-large" : "file-too-large";
}
