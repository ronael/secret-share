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
  /** Le lance à ce port, ou à un port libre pour « 0 ». Rend celui où il répond, et de quoi l'arrêter. */
  async function launch(asked) {
    const server = spawn(process.execPath, [SERVER], { env: { ...settings, DATA_DIR: data, PORT: asked }, stdio: ["ignore", "pipe", "inherit"] });
    const ended = once(server, "exit");
    // Sa première ligne dit où il répond.
    const [line] = await once(server.stdout.setEncoding("utf8"), "data");
    return {
      port: /:(\d+) /.exec(line)[1],
      async stop() {
        server.kill();
        await ended;
      },
    };
  }
  let running = await launch("0");
  return {
    url: Promise.resolve(new URL(`http://localhost:${running.port}`)),
    /** L'arrête et le relance au même endroit, sur les mêmes données. */
    async restart() {
      await running.stop();
      running = await launch(running.port);
    },
    async dispose() {
      await running.stop();
      await rm(data, { recursive: true, force: true });
    },
  };
}

export const startService = () => (selfHosted ? startServer() : startSite());
