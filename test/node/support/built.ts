import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIST = new URL("../../../dist/", import.meta.url);

function place(path: string): URL {
  const url = new URL(path, DIST);
  if (!existsSync(url)) throw new Error(`dist/${path} manque : lancez d'abord « pnpm build » (« pnpm test » le fait).`);
  return url;
}

/** Un fichier de la dernière construction. */
export function built(path: string): Buffer {
  return readFileSync(place(path));
}

/** Les fichiers d'un dossier de la dernière construction, sous-dossiers compris : « assets/fonts/geist.woff2 ». */
export function builtFiles(directory: string): string[] {
  const root = fileURLToPath(place(directory));
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.slice(root.length + 1).replaceAll("\\", "/"))
    .toSorted();
}
