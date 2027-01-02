// Ce que partagent les scripts qui agissent sur le compte Cloudflare (deploy.mjs, passkey.mjs) :
// les configurations de wrangler, le jeton, et le wrangler du projet.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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

/** Lance une commande et rend sa sortie ; échoue avec son message d'erreur. */
export function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", env });
  if (result.error) throw new Refusal(say(`${command} introuvable (${result.error.message})`, `${command} not found (${result.error.message})`));
  if (result.status !== 0) throw new Refusal(say(`${command} ${args[0]} a échoué :\n${result.stderr.trim()}`, `${command} ${args[0]} failed:\n${result.stderr.trim()}`));
  return result.stdout.trim();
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

/**
 * Lit une valeur secrète que GitHub a mise dans l'environnement, et l'en retire : ce que le script
 * lance ensuite ne la reçoit plus, sauf s'il la lui donne. Undefined si elle manque.
 */
export function takeSecret(name) {
  const value = process.env[name];
  delete process.env[name];
  return value || undefined;
}

/**
 * De quoi agir sur le compte. Le jeton ne va qu'à l'environnement de wrangler ; il n'est jamais affiché.
 * wrangler lit aussi le fichier .env du dossier, où une seule ligne suffirait à envoyer ce jeton
 * ailleurs : l'adresse de Cloudflare, posée ici, l'emporte sur lui.
 */
export function cloudflareEnv(accountId, token) {
  return {
    ...process.env,
    CLOUDFLARE_API_TOKEN: token,
    CLOUDFLARE_ACCOUNT_ID: accountId,
    CLOUDFLARE_API_BASE_URL: "https://api.cloudflare.com/client/v4",
    WRANGLER_SEND_METRICS: "false",
  };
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
