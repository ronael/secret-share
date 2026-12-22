// Le contrôle du site en ligne, joué à chaque commit sur un Worker local : Chrome compare
// chaque fichier à la construction, puis crée un secret, l'ouvre, et vérifie qu'un second
// navigateur le trouve déjà ouvert. Un autre secret est effacé avant d'être lu, puis une
// visite enregistrée en HAR passe le contrôle hors ligne (`pnpm live-check --har`). Lancé
// par la CI (.github/workflows/ci.yml) ; en local, `pnpm e2e` demande Google Chrome.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { unstable_startWorker } from "wrangler";
import { say } from "./language.mjs";
import { checkHar, checkLiveSite, sendSecret, stage, visitor } from "./live-check.mjs";

/** Ce que voit un visiteur anglophone quand il efface le secret qu'il a envoyé, puis quand le destinataire l'ouvre. */
const SCREEN = {
  erase: "Erase the secret",
  confirm: "Yes, erase it",
  erased: /^The link no longer works\./,
  withdrawn: /^This secret was withdrawn\./,
};

/** La page ne prend pas pour un oui un clic trop proche du premier (CONFIRM_AFTER_MS, features/follow/store.ts). */
const CONFIRM_PAUSE_MS = 700;

/** Un secret effacé par la personne qui l'a envoyé : la page le lui confirme, et le lien le dit au destinataire. */
async function withdrawalProblem(origin) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("effacement", "erasing"), async () => {
      const { link, follow } = await sendSecret(await visitor(browser), origin, "e2e");
      await follow.getByRole("button", { name: SCREEN.erase, exact: true }).click();
      await follow.waitForTimeout(CONFIRM_PAUSE_MS);
      await follow.getByRole("button", { name: SCREEN.confirm, exact: true }).click();
      await follow.getByRole("heading", { name: SCREEN.erased }).waitFor();
      const reader = await visitor(browser);
      await reader.goto(link);
      await reader.getByRole("heading", { name: SCREEN.withdrawn }).waitFor();
    });
  } finally {
    await browser.close();
  }
}

/** Une visite de l'accueil, enregistrée comme l'onglet Réseau l'exporte : le contrôle hors ligne doit la trouver conforme. */
async function recordedVisitProblems(origin) {
  const folder = await mkdtemp(join(tmpdir(), "visite-"));
  const har = join(folder, "visite.har");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext({ recordHar: { path: har, content: "embed" } });
    const page = await context.newPage();
    await page.goto(new URL("/", origin).href, { waitUntil: "networkidle" });
    await context.close();
    const manifest = JSON.parse(await readFile(new URL("../dist/manifest.json", import.meta.url), "utf8"));
    const { problems, checked } = await checkHar(await readFile(har, "utf8"), manifest, origin);
    return checked > 0 ? problems.map((problem) => `HAR : ${problem}`) : [say("HAR : aucun fichier comparé", "HAR: no file compared")];
  } finally {
    await browser.close();
    await rm(folder, { recursive: true, force: true });
  }
}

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
  const erasing = await withdrawalProblem(origin);
  problems = [...(await checkLiveSite(origin)), ...(erasing === null ? [] : [erasing]), ...(await recordedVisitProblems(origin))];
} finally {
  await worker.dispose();
}
if (problems.length > 0) {
  console.error(`${say("Parcours en échec :", "Run failed:")}\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  say(
    "Parcours réussi : fichiers conformes, secret ouvert une fois, puis refusé, un autre effacé avant d'être lu, et visite enregistrée conforme.",
    "Run passed: files match, the secret opened once, then was refused, another was erased before being read, and the recorded visit matches.",
  ),
);
