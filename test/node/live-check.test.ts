/**
 * Le contrôle quotidien du site en ligne doit sonner au moindre écart : un fichier
 * modifié, un en-tête affaibli, une page servie en clair.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { checkLiveSite, plainHttpProblem } from "../../scripts/live-check.mjs";
import { SECURITY_HEADERS } from "../../src/shared/security-headers";

const PAGE = "<!doctype html><title>Accueil</title>";
const SCRIPT = "console.log(1);";
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const MANIFEST = { "/assets/app.js": sha256(SCRIPT), "/index.html": sha256(PAGE) };

let server: Server | null = null;

/** Un site local qui sert ces fichiers avec ces en-têtes ; rend son origine. */
async function serve(files: Record<string, string>, headers: Record<string, string> = SECURITY_HEADERS, status = 200): Promise<string> {
  const running = createServer((request, response) => {
    const body = files[request.url ?? ""];
    response.writeHead(body === undefined ? 404 : status, headers).end(body);
  });
  server = running;
  await new Promise<void>((resolve) => running.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(running.address() as AddressInfo).port}`;
}

afterEach(() => {
  server?.close();
  server = null;
});

describe("contrôle du site en ligne", () => {
  it("ne dit rien quand le site sert exactement la construction", async () => {
    const origin = await serve({ "/": PAGE, "/assets/app.js": SCRIPT });
    expect(await checkLiveSite(origin, MANIFEST)).toEqual([]);
  });

  it("signale un fichier modifié ou absent", async () => {
    const changed = await checkLiveSite(await serve({ "/": PAGE, "/assets/app.js": `${SCRIPT} ` }), MANIFEST);
    expect(changed).toHaveLength(1);
    expect(changed[0]).toContain("/assets/app.js");
    server?.close();
    expect(await checkLiveSite(await serve({ "/": PAGE }), MANIFEST)).toHaveLength(1);
  });

  it("signale un en-tête absent, ou seulement élargi, une seule fois", async () => {
    const widened = SECURITY_HEADERS["Content-Security-Policy"]?.replace("connect-src 'self'", "connect-src 'self' https://ailleurs.example") ?? "";
    const problems = await checkLiveSite(await serve({ "/": PAGE, "/assets/app.js": SCRIPT }, { ...SECURITY_HEADERS, "Content-Security-Policy": widened }), MANIFEST);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("Content-Security-Policy");
    server?.close();
    const { "Referrer-Policy": _absent, ...others } = SECURITY_HEADERS;
    expect(await checkLiveSite(await serve({ "/": PAGE, "/assets/app.js": SCRIPT }, others), MANIFEST)).toEqual([expect.stringContaining("Referrer-Policy")]);
  });

  it("signale une page servie en clair, et admet un renvoi vers HTTPS", async () => {
    expect(await plainHttpProblem(await serve({ "/": PAGE }))).not.toBeNull();
    server?.close();
    expect(await plainHttpProblem(await serve({ "/": "" }, { location: "https://secret.example/" }, 301))).toBeNull();
    server?.close();
    expect(await plainHttpProblem(await serve({ "/": "" }, { location: "http://secret.example/" }, 301))).not.toBeNull();
  });
});
