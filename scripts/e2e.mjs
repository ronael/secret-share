// Le contrôle du site en ligne, joué à chaque commit sur un Worker local : Chrome compare
// chaque fichier à la construction, puis crée un secret, l'ouvre, et vérifie qu'un second
// navigateur le trouve déjà ouvert. Lancé par la CI (.github/workflows/ci.yml) ; en local,
// `pnpm e2e` demande Google Chrome.
import { createServer } from "node:net";
import { unstable_startWorker } from "wrangler";
import { say } from "./language.mjs";
import { checkLiveSite } from "./live-check.mjs";

/** Un port libre : le Worker doit savoir d'avance à quelle adresse on l'appelle. */
const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, "localhost", () => {
    const { port: free } = probe.address();
    probe.close(() => resolve(free));
  });
});

const worker = await unstable_startWorker({
  config: "wrangler.jsonc",
  // Comme `pnpm dev` (--infer-origin-from-routes=false) : le Worker se sait en local, et
  // ne renvoie pas vers le domaine en HTTPS.
  dev: { server: { hostname: "localhost", port }, origin: { hostname: `localhost:${port}`, secure: false }, inspector: false, persist: false },
  // Ceux de .dev.vars.example : le runtime local ne gère pas les juridictions.
  bindings: {
    DEV_SKIP_ACCESS: { type: "plain_text", value: "1" },
    DO_JURISDICTION: { type: "plain_text", value: "none" },
  },
});
let problems;
try {
  await worker.ready;
  const { origin } = await worker.url;
  problems = await checkLiveSite(origin);
} finally {
  await worker.dispose();
}
if (problems.length > 0) {
  console.error(`${say("Parcours en échec :", "Run failed:")}\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(say("Parcours réussi : fichiers conformes, secret ouvert une fois, puis refusé.", "Run passed: files match, the secret opened once, then was refused."));
