// Le vrai Worker, démarré sur ce poste pour un parcours de bout en bout : dans le runtime de
// Cloudflare, sans rien en ligne et sans rien garder. Sert à e2e.mjs et à local-service.mjs.
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { unstable_startWorker } from "wrangler";
import { say } from "./language.mjs";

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

/** Il lui faut quelques secondes. Il arrive que wrangler taise une erreur de démarrage : on l'attendrait sans fin. */
const START_MS = 60_000;

export async function startWorker(config, vars) {
  const port = await freePort();
  const worker = await unstable_startWorker({
    config,
    // Comme `pnpm dev` (--infer-origin-from-routes=false) : le Worker se sait en local, et
    // ne renvoie pas vers le domaine en HTTPS.
    dev: { server: { hostname: "localhost", port }, origin: { hostname: `localhost:${port}`, secure: false }, inspector: false, persist: false, registry },
    bindings: Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, { type: "plain_text", value }])),
  });
  const started = await Promise.race([worker.ready.then(() => true), delay(START_MS, false, { ref: false })]);
  if (!started) throw new Error(say("Le Worker local n'a pas démarré en une minute : relancez.", "The local Worker did not start within a minute: run this again."));
  return worker;
}
