// Le vrai Worker, démarré sur ce poste pour un parcours de bout en bout : dans le runtime de
// Cloudflare, sans rien en ligne et sans rien garder. Sert à e2e.mjs et à e2e-cli.mjs.
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unstable_startWorker } from "wrangler";

/** Un port libre : un Worker doit savoir d'avance à quelle adresse on l'appelle. */
function freePort() {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "localhost", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Comme dans .dev.vars.example : le runtime local ne gère pas les juridictions. */
export const LOCAL = { DO_JURISDICTION: "none" };

/** Où les Workers de ce parcours se trouvent l'un l'autre, sans voir ceux d'un `pnpm dev` ouvert à côté. */
export const registry = await mkdtemp(join(tmpdir(), "workers-"));

export async function startWorker(config, vars) {
  const port = await freePort();
  const worker = await unstable_startWorker({
    config,
    // Comme `pnpm dev` (--infer-origin-from-routes=false) : le Worker se sait en local, et
    // ne renvoie pas vers le domaine en HTTPS.
    dev: { server: { hostname: "localhost", port }, origin: { hostname: `localhost:${port}`, secure: false }, inspector: false, persist: false, registry },
    bindings: Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, { type: "plain_text", value }])),
  });
  await worker.ready;
  return worker;
}
