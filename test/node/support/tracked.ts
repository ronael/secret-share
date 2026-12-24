import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { capture } from "../../../scripts/cloudflare.mjs";

const root = fileURLToPath(new URL("../../..", import.meta.url));

/** Les fichiers du dépôt, y compris ceux qu'on n'a pas encore ajoutés, sans ce qu'une construction ou une installation y pose. */
export function trackedFiles(...patterns: string[]): string[] {
  const { status, stdout, stderr } = capture("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", ...patterns]);
  if (status !== 0) throw new Error(`Ce test lit la liste des fichiers du dépôt : partez d'un clone, pas d'une archive (${stderr}).`);
  return stdout.split("\0").filter((path) => path !== "" && existsSync(join(root, path)));
}
