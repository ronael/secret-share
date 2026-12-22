/**
 * Le contrôle quotidien du site en ligne doit sonner au moindre écart : un fichier
 * modifié, un en-tête affaibli, une page servie en clair. Ici, la comparaison seule ;
 * `pnpm e2e` la joue dans Chrome, avec le parcours d'un secret.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { compareToBuild, plainHttpProblem } from "../../scripts/live-check.mjs";
import { PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../../src/shared/security-headers";

const HEADERS: Record<string, string> = { ...SECURITY_HEADERS, "Cache-Control": PAGE_CACHE_CONTROL };
const PAGE = "<!doctype html><title>Accueil</title>";
const SCRIPT = "console.log(1);";
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const MANIFEST = { "/assets/app.js": sha256(SCRIPT), "/index.html": sha256(PAGE) };

let server: Server | null = null;

/** Un site local qui sert ces fichiers avec ces en-têtes ; rend son origine. */
async function serve(files: Record<string, string>, headers: Record<string, string> = HEADERS, status = 200): Promise<string> {
  const running = createServer((request, response) => {
    const body = files[request.url ?? ""];
    response.writeHead(body === undefined ? 404 : status, headers).end(body);
  });
  server = running;
  await new Promise<void>((resolve) => running.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(running.address() as AddressInfo).port}`;
}

/** Ce que la comparaison reçoit d'un navigateur, lu ici avec fetch. */
function checkSite(origin: string, manifest: Record<string, string> = MANIFEST): Promise<string[]> {
  const get = async (path: string) => {
    const response = await fetch(new URL(path, origin), { redirect: "manual" });
    return { status: response.status, headers: response.headers, bytes: async () => new Uint8Array(await response.arrayBuffer()) };
  };
  return compareToBuild(get, manifest, false);
}

afterEach(() => {
  server?.close();
  server = null;
});

describe("contrôle du site en ligne", () => {
  it("ne dit rien quand le site sert exactement la construction", async () => {
    const origin = await serve({ "/": PAGE, "/assets/app.js": SCRIPT });
    expect(await checkSite(origin)).toEqual([]);
  });

  it("signale un fichier modifié ou absent", async () => {
    const changed = await checkSite(await serve({ "/": PAGE, "/assets/app.js": `${SCRIPT} ` }));
    expect(changed).toHaveLength(1);
    expect(changed[0]).toContain("/assets/app.js");
    server?.close();
    expect(await checkSite(await serve({ "/": PAGE }))).toHaveLength(1);
  });

  it("signale un en-tête absent, ou seulement élargi, une seule fois", async () => {
    const widened = HEADERS["Content-Security-Policy"]?.replace("connect-src 'self'", "connect-src 'self' https://ailleurs.example") ?? "";
    const problems = await checkSite(await serve({ "/": PAGE, "/assets/app.js": SCRIPT }, { ...HEADERS, "Content-Security-Policy": widened }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("Content-Security-Policy");
    server?.close();
    const others = Object.fromEntries(Object.entries(HEADERS).filter(([name]) => name !== "Referrer-Policy"));
    expect(await checkSite(await serve({ "/": PAGE, "/assets/app.js": SCRIPT }, others))).toEqual([expect.stringContaining("Referrer-Policy")]);
  });

  it("signale une adresse injoignable, sans s'arrêter aux suivantes", async () => {
    const problems = await compareToBuild(() => Promise.reject(new Error("connexion refusée")), MANIFEST, false);
    expect(problems).toHaveLength(2);
    expect(problems.some((problem) => problem.includes("/assets/app.js"))).toBe(true);
    expect(problems.every((problem) => problem.includes("connexion refusée"))).toBe(true);
  });

  it("signale une page que le navigateur garderait : elle ferait tourner un ancien script", async () => {
    const origin = await serve({ "/": PAGE, "/assets/app.js": SCRIPT }, { ...HEADERS, "Cache-Control": "max-age=14400" });
    expect(await checkSite(origin)).toEqual([expect.stringContaining("Cache-Control")]);
  });

  it.each([
    ["refresh", "0; url=https://ailleurs.example"],
    ["link", "<https://ailleurs.example/x.css>; rel=stylesheet"],
    ["set-cookie", "suivi=1"],
    ["report-to", '{"group":"ailleurs","max_age":604800,"endpoints":[{"url":"https://ailleurs.example"}]}'],
  ])("signale un en-tête que le code n'envoie pas : %s", async (name, value) => {
    const origin = await serve({ "/": PAGE, "/assets/app.js": SCRIPT }, { ...HEADERS, [name]: value });
    expect(await checkSite(origin)).toEqual([expect.stringContaining(name)]);
  });

  it("signale une page servie en clair, et n'admet qu'un renvoi vers sa version HTTPS", async () => {
    const secure = "https://secret.example/";
    expect(await plainHttpProblem(await serve({ "/": PAGE }), secure)).not.toBeNull();
    server?.close();
    expect(await plainHttpProblem(await serve({ "/": "" }, { location: secure }, 301), secure)).toBeNull();
    for (const location of ["http://secret.example/", "https://ailleurs.example/"]) {
      server?.close();
      expect(await plainHttpProblem(await serve({ "/": "" }, { location }, 301), secure), location).not.toBeNull();
    }
  });
});
