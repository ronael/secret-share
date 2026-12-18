// Compare le site en ligne aux fichiers construits ici (dist/manifest.json) et
// vérifie ses en-têtes de sécurité. Une page ou un script modifié en route, par
// une option de Cloudflare ou par quelqu'un d'autre, ne passe pas inaperçu :
// c'est le code servi au navigateur qui tient les clés.
//
// Lancé par scripts/deploy.mjs après chaque mise en ligne, et chaque jour par
// .github/workflows/integrity.yml sur le dernier déploiement signé.
// Usage : node scripts/live-check.mjs [origine], par défaut https://<domaine>.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { projectConfig } from "../src/project/config/index.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Directives sans lesquelles la page ne serait plus protégée de la même façon. */
const REQUIRED_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'",
];

/** Renvoie la liste des écarts ; vide si le site sert exactement la construction. */
export async function checkLiveSite(origin = `https://${projectConfig.domain}`) {
  const manifest = JSON.parse(await readFile(join(root, "dist", "manifest.json"), "utf8"));
  const problems = [];
  for (const [path, expected] of Object.entries(manifest)) {
    const url = new URL(path === "/index.html" ? "/" : path, origin);
    let response;
    try {
      response = await fetch(url, { redirect: "manual", headers: { "cache-control": "no-cache" } });
    } catch (error) {
      problems.push(`${url.pathname} : injoignable (${error.cause?.code ?? error.message})`);
      continue;
    }
    if (response.status !== 200) {
      problems.push(`${url.pathname} : réponse ${response.status}`);
      continue;
    }
    const actual = createHash("sha256")
      .update(new Uint8Array(await response.arrayBuffer()))
      .digest("hex");
    if (actual !== expected) problems.push(`${url.pathname} : contenu différent de la construction`);

    if (path === "/index.html") {
      const csp = response.headers.get("content-security-policy") ?? "";
      for (const directive of REQUIRED_CSP) {
        if (!csp.includes(directive)) problems.push(`/ : CSP sans « ${directive} »`);
      }
      if (csp.includes("unsafe-")) problems.push("/ : CSP avec une directive « unsafe- »");
      if (url.protocol === "https:" && response.headers.get("strict-transport-security") === null) {
        problems.push("/ : en-tête HSTS absent");
      }
    }
  }
  return problems;
}

if (import.meta.main) {
  const origin = process.argv[2] ?? `https://${projectConfig.domain}`;
  const problems = await checkLiveSite(origin);
  if (problems.length > 0) {
    console.error(`Le site ${origin} ne sert pas la construction attendue :\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`Site ${origin} conforme\u00a0: chaque fichier a l'empreinte de la construction.`);
}
