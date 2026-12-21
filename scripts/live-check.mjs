// Compare le site en ligne aux fichiers construits ici (dist/manifest.json), et
// ses en-têtes de sécurité à ceux du code. Une page ou un script modifié en route,
// par une option de Cloudflare ou par quelqu'un d'autre, ne passe pas inaperçu :
// c'est le code servi au navigateur qui tient les clés.
//
// Lancé par scripts/deploy.mjs après chaque mise en ligne, et chaque jour par
// .github/workflows/integrity.yml sur le dernier déploiement signé. N'importe qui
// peut aussi le lancer, comme le montre la page ; il répond dans la langue du système.
// Usage : node scripts/live-check.mjs [origine], par défaut https://<domaine>.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { projectConfig } from "../src/project/config/index.ts";
import { HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../src/shared/security-headers.ts";
import { say } from "./language.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Les en-têtes d'un navigateur courant : un site trafiqué n'aurait sinon qu'à bien se tenir devant un script. */
const AS_BROWSER = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "fr-FR,fr;q=0.9,en;q=0.8",
  "cache-control": "no-cache",
};

/**
 * Le code n'envoie jamais ces en-têtes. Ils mènent ailleurs, chargent autre chose, suivent le
 * visiteur ou font partir de son navigateur des rapports vers un autre site.
 */
const UNWANTED_HEADERS = ["refresh", "link", "speculation-rules", "set-cookie", "nel", "report-to", "reporting-endpoints"];

async function readManifest() {
  return JSON.parse(await readFile(join(root, "dist", "manifest.json"), "utf8"));
}

/** En clair, une page se modifie en route : le site ne doit que renvoyer vers `secure`. Null si c'est le cas. */
export async function plainHttpProblem(url, secure) {
  let response;
  try {
    response = await fetch(url, { redirect: "manual", headers: AS_BROWSER });
  } catch {
    return null; // Rien ne répond en clair : c'est encore mieux.
  }
  const redirected = response.status >= 300 && response.status < 400 && response.headers.get("location") === secure;
  return redirected ? null : say(`${url} : devrait seulement renvoyer vers ${secure}`, `${url}: should only redirect to ${secure}`);
}

/**
 * Renvoie la liste des écarts ; vide si le site sert exactement la construction, avec
 * exactement les en-têtes du code : une source ajoutée à la CSP est un écart.
 *
 * @param {string} origin
 * @param {Promise<Record<string, string>> | Record<string, string>} manifest
 */
export async function checkLiveSite(origin = `https://${projectConfig.domain}`, manifest = readManifest()) {
  const secure = origin.startsWith("https:");
  const everywhere = Object.entries({ ...SECURITY_HEADERS, ...(secure ? HTTPS_ONLY_HEADERS : {}) });
  const wrongHeaders = new Set();
  const problems = [];
  if (secure) {
    const home = new URL("/", origin).toString();
    const problem = await plainHttpProblem(home.replace(/^https:/, "http:"), home);
    if (problem !== null) problems.push(problem);
  }
  for (const [path, expected] of Object.entries(await manifest)) {
    const isPage = path === "/index.html";
    const url = new URL(isPage ? "/" : path, origin);
    let response;
    try {
      response = await fetch(url, { redirect: "manual", headers: AS_BROWSER });
    } catch (error) {
      const reason = error.cause?.code ?? error.message;
      problems.push(say(`${url.pathname} : injoignable (${reason})`, `${url.pathname}: unreachable (${reason})`));
      continue;
    }
    if (response.status !== 200) {
      problems.push(say(`${url.pathname} : réponse ${response.status}`, `${url.pathname}: status ${response.status}`));
      continue;
    }
    const actual = createHash("sha256")
      .update(new Uint8Array(await response.arrayBuffer()))
      .digest("hex");
    if (actual !== expected) problems.push(say(`${url.pathname} : contenu différent de la construction`, `${url.pathname}: content differs from the build`));

    // Un en-tête faux l'est le plus souvent partout : on le signale une fois.
    for (const [name, value] of isPage ? [...everywhere, ["Cache-Control", PAGE_CACHE_CONTROL]] : everywhere) {
      if (response.headers.get(name) === value || wrongHeaders.has(name)) continue;
      wrongHeaders.add(name);
      problems.push(say(`${url.pathname} : en-tête ${name} absent ou différent de celui du code`, `${url.pathname}: ${name} header missing or different from the code's`));
    }
    for (const name of UNWANTED_HEADERS) {
      if (!response.headers.has(name) || wrongHeaders.has(name)) continue;
      wrongHeaders.add(name);
      problems.push(say(`${url.pathname} : en-tête ${name} ajouté par quelqu'un d'autre que le code`, `${url.pathname}: ${name} header added by something other than the code`));
    }
  }
  return problems;
}

if (import.meta.main) {
  const origin = process.argv[2] ?? `https://${projectConfig.domain}`;
  const problems = await checkLiveSite(origin);
  if (problems.length > 0) {
    const intro = say(`Le site ${origin} ne sert pas la construction attendue\u00a0:`, `${origin} does not serve the expected build:`);
    console.error(`${intro}\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(
    say(`Site ${origin} conforme\u00a0: chaque fichier a l'empreinte de la construction.`, `${origin} matches: every file carries the build's fingerprint.`),
  );
}
