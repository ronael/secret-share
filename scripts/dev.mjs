// Développement local : construit le site, le reconstruit à chaque modification
// et lance le Worker sur http://localhost:8787 (création ouverte, voir .dev.vars).
//
// Avec `--dashboard` (`pnpm dev:dashboard`), le tableau de bord privé aussi, relié au site, sur
// http://localhost:8788, et le même rempli de données inventées sur http://localhost:8788/example.
// Sa porte demande une passkey : le script donne le lien qui en crée une d'essai, sur ce poste.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { say } from "./language.mjs";
import { newPasskeyLink, SETTING } from "./passkey.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const wrangler = join(dirname(require.resolve("wrangler/package.json")), "bin/wrangler.js");

function run(args, env = process.env) {
  return spawn(process.execPath, args, { cwd: root, stdio: "inherit", env });
}

const SITE_PORT = "8787";
const DASHBOARD_PORT = "8788";

/** Un Worker local, qui se sait en local : sans la dernière option, il se croirait à son vrai domaine. */
function serve(config, port, extraArgs = []) {
  const args = [wrangler, "dev", "--config", config, "--ip", "127.0.0.1", "--port", port, "--infer-origin-from-routes=false", ...extraArgs];
  return run(args, { ...process.env, WRANGLER_SEND_METRICS: "false" });
}

const withDashboard = process.argv.includes("--dashboard");
const first = run(["scripts/build.mjs"]);
const code = await new Promise((resolve) => first.on("exit", resolve));
if (code !== 0) process.exit(code ?? 1);

const children = [];
let stopping = false;
function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGINT");
  setTimeout(() => process.exit(exitCode), 500);
}
/** Garde un programme ouvert : si l'un s'arrête, tout s'arrête. */
function keep(child) {
  children.push(child);
  child.on("exit", (status) => stop(status ?? 0));
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

/** Attend qu'un Worker réponde. */
async function ready(port) {
  try {
    await fetch(`http://localhost:${port}/`);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (!stopping) await ready(port);
  }
}

/** Le tableau de bord, relié au site d'à côté plutôt qu'à celui qui est en ligne. */
async function openDashboard() {
  // Lancés au même instant, les deux Workers se disputent un même port interne.
  await ready(SITE_PORT);
  if (stopping) return;
  const { fragment, setting } = newPasskeyLink();
  keep(serve("wrangler.dashboard.jsonc", DASHBOARD_PORT, ["--var", `SITE_ORIGIN:http://localhost:${SITE_PORT}`, "--var", `${SETTING}:${setting}`]));
  await ready(DASHBOARD_PORT);
  if (stopping) return;
  const origin = `http://localhost:${DASHBOARD_PORT}/`;
  console.log(say(`\nTableau de bord : ${origin}\nPour y créer une passkey d'essai : ${origin}${fragment}\n`, `\nDashboard: ${origin}\nTo create a test passkey there: ${origin}${fragment}\n`));
}

keep(run(["scripts/build.mjs", "--watch", ...(withDashboard ? ["--dashboard"] : [])]));
keep(serve("wrangler.jsonc", SITE_PORT));
if (withDashboard) await openDashboard();
