// Développement local : construit le site, le reconstruit à chaque modification
// et lance le Worker sur http://localhost:8787 (création ouverte, voir .dev.vars).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const wrangler = join(dirname(require.resolve("wrangler/package.json")), "bin/wrangler.js");

function run(args, env = process.env) {
  return spawn(process.execPath, args, { cwd: root, stdio: "inherit", env });
}

const first = run(["scripts/build.mjs"]);
const code = await new Promise((resolve) => first.on("exit", resolve));
if (code !== 0) process.exit(code ?? 1);

const children = [
  run(["scripts/build.mjs", "--watch"]),
  run([wrangler, "dev", "--ip", "127.0.0.1", "--port", "8787", "--infer-origin-from-routes=false"], {
    ...process.env,
    WRANGLER_SEND_METRICS: "false",
  }),
];

let stopping = false;
function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGINT");
  setTimeout(() => process.exit(exitCode), 500);
}
for (const child of children) child.on("exit", (status) => stop(status ?? 0));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
