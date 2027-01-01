// Le service que jouent les parcours de bout en bout, démarré sur ce poste sans rien garder : le
// Worker dans le runtime de Cloudflare ou, avec self-hosted.mjs, celui qui s'en passe (src/server).
// Sert à e2e.mjs et à e2e-cli.mjs.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { projectConfig } from "../src/project/config/index.ts";
import { LOCAL, startWorker } from "./local-worker.mjs";

const SERVER = fileURLToPath(new URL("../dist/server/main.mjs", import.meta.url));

/** Le site est-il celui de quelqu'un d'autre, installé sur sa machine ? Sa configuration ne lui connaît alors pas d'hébergeur. */
export const selfHosted = projectConfig.legal.host === null;

export const startSite = () => startWorker("wrangler.jsonc", { ...LOCAL, DEV_SKIP_ACCESS: "1" });

async function startServer() {
  const data = await mkdtemp(join(tmpdir(), "donnees-"));
  const settings = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith("SITE_")));
  const server = spawn(process.execPath, [SERVER], { env: { ...settings, DATA_DIR: data, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"] });
  // Sa première ligne dit où il répond.
  const [line] = await once(server.stdout.setEncoding("utf8"), "data");
  return {
    url: Promise.resolve(new URL(`http://localhost:${/:(\d+) /.exec(line)[1]}`)),
    async dispose() {
      server.kill();
      await once(server, "exit");
      await rm(data, { recursive: true, force: true });
    },
  };
}

export const startService = () => (selfHosted ? startServer() : startSite());
