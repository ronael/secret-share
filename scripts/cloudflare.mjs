// Ce que partagent les scripts qui agissent sur le compte Cloudflare (deploy.mjs, passkey.mjs) :
// les configurations de wrangler, le jeton du trousseau, et le wrangler du projet.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deployConfig } from "../src/project/config/index.ts";
import { say } from "./language.mjs";

export const root = fileURLToPath(new URL("..", import.meta.url));

export const SITE_FILE = "wrangler.jsonc";
export const DASHBOARD_FILE = "wrangler.dashboard.jsonc";

/** Le script s'arrête là, et son message dit pourquoi. */
export class Refusal extends Error {}

/** Lance une commande et rend son code et ses deux sorties, sans échouer. */
export function capture(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", env });
  return { status: result.error ? -1 : result.status, stdout: (result.stdout ?? "").trim(), stderr: (result.stderr ?? "").trim() };
}

/** Une configuration de wrangler sans ses commentaires de ligne (aucune de ses chaînes ne contient « // »). */
export async function readWranglerConfig(file) {
  const source = await readFile(join(root, file), "utf8");
  const json = source
    .split("\n")
    .map((line) => (line.trimStart().startsWith("//") ? "" : line))
    .join("\n");
  return JSON.parse(json);
}

/** De quoi agir sur le compte. Le jeton ne quitte le trousseau que pour l'environnement de wrangler ; il n'est jamais affiché. */
export function cloudflareEnv(accountId) {
  // Par son chemin complet : un faux « security » placé plus tôt dans le PATH recevrait le jeton.
  // macOS le livre là, dans un dossier que seul le système peut modifier.
  const token = capture("/usr/bin/security", ["find-generic-password", "-s", deployConfig.keychainService, "-w"]);
  if (token.status !== 0 || token.stdout === "") {
    throw new Refusal(
      say(
        `jeton Cloudflare absent du trousseau (service « ${deployConfig.keychainService} »)`,
        `no Cloudflare token in the keychain (service "${deployConfig.keychainService}")`,
      ),
    );
  }
  return { ...process.env, CLOUDFLARE_API_TOKEN: token.stdout, CLOUDFLARE_ACCOUNT_ID: accountId, WRANGLER_SEND_METRICS: "false" };
}

const wrangler = join(root, "node_modules", ".bin", "wrangler");

/** Lance le wrangler du projet, dont la sortie s'affiche ; `input` : ce qu'il lit. Vrai s'il a réussi. */
export function wranglerSucceeds(args, env, input) {
  return spawnSync(wrangler, args, { cwd: root, env, input, stdio: [input === undefined ? "inherit" : "pipe", "inherit", "inherit"] }).status === 0;
}

/** Lance le wrangler du projet et rend ce qu'il répond ; null s'il a échoué, et il dit pourquoi à l'écran. */
export function askWrangler(args, env) {
  const { status, stdout } = spawnSync(wrangler, args, { cwd: root, encoding: "utf8", env, stdio: ["ignore", "pipe", "inherit"] });
  return status === 0 ? stdout : null;
}
