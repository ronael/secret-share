/**
 * Le contrôle quotidien du site en ligne doit sonner au moindre écart : un fichier
 * modifié, un en-tête affaibli, une page servie en clair. Ici, la comparaison seule ;
 * `pnpm e2e` la joue dans Chrome, avec le parcours d'un secret.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProblem, checkHar, compareToBuild, FULL_DAY, openDoorProblems, plainHttpProblem, sendSecret, stage, UNKNOWN_ADDRESS } from "../../scripts/live-check.mjs";
import { UNKNOWN_PAGE_FILE } from "../../scripts/pages.mjs";
import { buildFollowLink, buildLink, buildOwnerLink, buildRequestLink, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { newReaderToken, newSecretId } from "../../src/shared/protocol";
import { HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../../src/shared/security-headers";

const HEADERS: Record<string, string> = { ...SECURITY_HEADERS, "Cache-Control": PAGE_CACHE_CONTROL };
const PAGE = "<!doctype html><title>Accueil</title>";
const SCRIPT = "console.log(1);";
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const MANIFEST = { "/assets/app.js": sha256(SCRIPT), "/index.html": sha256(PAGE) };
/** Une autre page publique, qui a son fichier et son adresse : « /fr », servie par « /fr.html ». */
const OTHER = "<!doctype html><title>Accueil, dans une autre langue</title>";
const OTHER_PATH = projectConfig.pages.home.fr.path;
const TWO_PAGES = { ...MANIFEST, [`${OTHER_PATH}.html`]: sha256(OTHER) };

let server: Server | null = null;

/** Un site local qui sert ces fichiers avec ces en-têtes, et `unknown` partout ailleurs, avec un 404 ; rend son origine. */
async function serve(files: Record<string, string>, headers: Record<string, string> = HEADERS, status = 200, unknown = ""): Promise<string> {
  const running = createServer((request, response) => {
    const body = files[request.url ?? ""];
    response.writeHead(body === undefined ? 404 : status, headers).end(body ?? unknown);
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

  it("demande chaque page à son adresse, et la veut elle aussi conforme et jamais gardée", async () => {
    const site: Record<string, string> = { "/": PAGE, [OTHER_PATH]: OTHER, "/assets/app.js": SCRIPT };
    expect(await checkSite(await serve(site), TWO_PAGES)).toEqual([]);
    server?.close();
    expect(await checkSite(await serve({ ...site, [OTHER_PATH]: PAGE }), TWO_PAGES)).toEqual([expect.stringContaining(OTHER_PATH)]);
    server?.close();
    const kept = async (path: string) => ({
      status: 200,
      headers: new Headers({ ...HEADERS, ...(path === OTHER_PATH ? { "Cache-Control": "max-age=14400" } : {}) }),
      bytes: async () => new TextEncoder().encode(site[path]),
    });
    expect(await compareToBuild(kept, TWO_PAGES, false)).toEqual([expect.stringMatching(new RegExp(`^${OTHER_PATH}.*Cache-Control`))]);
  });

  it("demande aussi la page que reçoit une adresse inconnue, et veut qu'elle réponde 404", async () => {
    const manifest = { ...MANIFEST, [UNKNOWN_PAGE_FILE]: sha256(PAGE) };
    const site = { "/": PAGE, "/assets/app.js": SCRIPT };
    expect(await checkSite(await serve(site, HEADERS, 200, PAGE), manifest)).toEqual([]);
    server?.close();
    expect(await checkSite(await serve(site, HEADERS, 200, OTHER), manifest)).toEqual([expect.stringContaining(UNKNOWN_ADDRESS)]);
    server?.close();
    const found = await checkSite(await serve({ ...site, [UNKNOWN_ADDRESS]: PAGE }), manifest);
    expect(found).toEqual([expect.stringMatching(new RegExp(`^${UNKNOWN_ADDRESS}.* 200$`))]);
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
    ["content-security-policy-report-only", "script-src 'none'; report-uri https://ailleurs.example"],
  ])("signale un en-tête que le code n'envoie pas : %s", async (name, value) => {
    const origin = await serve({ "/": PAGE, "/assets/app.js": SCRIPT }, { ...HEADERS, [name]: value });
    expect(await checkSite(origin)).toEqual([expect.stringContaining(name)]);
  });

  it("n'accuse pas le site quand la construction ne connaît pas son commit", () => {
    expect(buildProblem(tmpdir())).toContain("git rev-parse HEAD");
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

describe("création refusée pour aujourd'hui", () => {
  /** La page où l'on crée, réduite à ce qu'y fait le contrôle, dans l'ordre noté dans `steps` : le lien ne vient jamais, et le site a répondu cela. */
  function creation(status: number, headers: Record<string, string> = {}, path = "/api/new/text", steps: unknown[] = []) {
    const listeners: ((response: object) => void)[] = [];
    const answer = { url: () => `https://coffre.example${path}`, status: () => status, headers: () => headers };
    const sender = {
      on: (_event: string, listener: (response: object) => void) => listeners.push(listener),
      goto: async () => steps.push("page reçue"),
      setExtraHTTPHeaders: async (added: object) => steps.push(added),
      getByLabel: () => ({ fill: async () => steps.push("secret écrit") }),
      getByRole: () => ({ click: async () => listeners.forEach((listener) => listener(answer)) }),
      getByText: () => ({ textContent: () => Promise.reject(new Error("Timeout 30000ms exceeded.")) }),
    };
    return stage("création d'un texte", () => sendSecret(sender as never, "https://coffre.example", "essai"));
  }

  it.each([
    ["la journée est pleine", 503, { "retry-after": "3600" }],
    ["cette connexion a pris sa part", 429, { "retry-after": "3600" }],
    ["Cloudflare n'a plus de requêtes à donner", 429, {}],
  ])("se dit à part quand %s : le site n'y est pour rien", async (_, status, headers) => {
    expect(await creation(status, headers)).toBe(FULL_DAY);
  });

  it("reste un défaut du site quand le service échoue, ou quand autre chose est refusé", async () => {
    expect(await creation(503)).toBe("création d'un texte : Timeout 30000ms exceeded.");
    expect(await creation(429, {}, "/assets/app.js")).toBe("création d'un texte : Timeout 30000ms exceeded.");
  });

  it("se déclare une fois la page reçue, jamais avant : un site piégé en servirait une autre", async () => {
    const steps: unknown[] = [];
    await creation(503, {}, "/api/new/text", steps);
    expect(steps).toEqual(["page reçue", { "Automated-Check": "1" }, "secret écrit"]);
  });
});

describe("création réservée, sur le site en ligne", () => {
  const answers = (status: number) => () => Promise.resolve({ status, headers: new Headers(), bytes: () => Promise.resolve(new Uint8Array()) });

  it("signale une page de création ouverte à tout le monde", async () => {
    expect(await openDoorProblems(answers(200))).toEqual([expect.stringContaining(projectConfig.paths.create)]);
  });

  it("ne dit rien quand le Worker la refuse, ni quand Cloudflare Access renvoie ailleurs, où la page ne peut pas aller", async () => {
    expect(await openDoorProblems(answers(403))).toEqual([]);
    expect(await openDoorProblems(() => Promise.reject(new TypeError("Failed to fetch")))).toEqual([]);
  });
});

describe("contrôle d'une visite, sur son export HAR", () => {
  const ORIGIN = "https://pli.exemple";
  const SECURE: Record<string, string> = { ...HEADERS, ...HTTPS_ONLY_HEADERS };
  const ICON = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
  const WITH_ICON = { ...MANIFEST, "/icon.png": createHash("sha256").update(ICON).digest("hex") };

  interface Response {
    status?: number;
    headers?: Record<string, string>;
    text?: string;
    base64?: string;
    /** Ce qui est venu du réseau : Chrome l'écrit à un endroit, Firefox à un autre. */
    _transferSize?: number;
    bodySize?: number;
  }

  /** Le contenu tel que l'export le garde : en base64 pour un binaire, rien pour une copie en cache. */
  function contentOf({ text, base64 }: Response) {
    if (base64 !== undefined) return { size: 6, text: base64, encoding: "base64" };
    return text === undefined ? { size: 0 } : { size: text.length, text, mimeType: text.startsWith("<!doctype html>") ? "text/html" : "text/plain" };
  }

  /** L'export qu'un navigateur aurait fait de ces réponses, dans l'ordre, puis de `later`, reçues ensuite aux mêmes adresses. */
  function har(responses: Record<string, Response>, pageTitle = `${ORIGIN}/`, later: Record<string, Response> = {}): string {
    const entries = [...Object.entries(responses), ...Object.entries(later)].map(([url, response]) => {
      const { status = 200, headers = SECURE, _transferSize, bodySize } = response;
      const named = Object.entries(headers).map(([name, value]) => ({ name: name.toLowerCase(), value }));
      return {
        request: { method: "GET", url },
        response: { status, headers: [{ name: ":status", value: String(status) }, ...named], content: contentOf(response), _transferSize, bodySize },
      };
    });
    return JSON.stringify({ log: { version: "1.2", pages: [{ id: "page_1", title: pageTitle }], entries } });
  }

  const TRAPPED = `<!doctype html><script src="https://ailleurs.exemple/vol.js"></script>`;

  const VISIT: Record<string, Response> = {
    [`${ORIGIN}/`]: { text: PAGE },
    [`${ORIGIN}/assets/app.js`]: { text: SCRIPT },
    [`${ORIGIN}/api/status`]: { text: '{"creation":"public"}', headers: {} },
    "https://extension.exemple/sonde.js": { text: "autre chose" },
  };

  it("ne dit rien quand le navigateur a reçu exactement la construction, binaires compris", async () => {
    const visit = { ...VISIT, [`${ORIGIN}/icon.png`]: { base64: Buffer.from(ICON).toString("base64") } };
    expect(await checkHar(har(visit), WITH_ICON, ORIGIN)).toEqual({ problems: [], checked: 3 });
  });

  it("ne compte pas ce que la page n'a pas chargé : ce code-là n'a pas tourné", async () => {
    expect(await checkHar(har(VISIT), WITH_ICON, ORIGIN)).toEqual({ problems: [], checked: 2 });
  });

  it("compare chaque page reçue à son propre fichier, et la création réservée à celui de l'accueil", async () => {
    const { [`${ORIGIN}/`]: home = {}, ...rest } = VISIT;
    const pages = { [`${ORIGIN}${OTHER_PATH}`]: { text: OTHER }, [`${ORIGIN}${projectConfig.paths.create}`]: home };
    expect(await checkHar(har({ ...pages, ...rest }), TWO_PAGES, ORIGIN)).toEqual({ problems: [], checked: 3 });
    for (const text of [PAGE, `${OTHER}<script src="//ailleurs.example"></script>`]) {
      const { problems } = await checkHar(har({ ...VISIT, [`${ORIGIN}${OTHER_PATH}`]: { text } }), TWO_PAGES, ORIGIN);
      expect(problems, text).toEqual([expect.stringContaining(OTHER_PATH)]);
    }
  });

  it("accepte d'une adresse inconnue la page d'erreur de la construction, ou rien, et signale toute autre page", async () => {
    const NOT_FOUND = `<!doctype html><p>Ce lien ne mène à rien.</p>`;
    const manifest = { ...MANIFEST, "/404.html": sha256(NOT_FOUND) };
    const check = (address: string, response: Response) => checkHar(har({ ...VISIT, [`${ORIGIN}${address}`]: response }), manifest, ORIGIN);
    for (const harmless of [{ status: 404, text: NOT_FOUND }, { status: 404, text: "" }, { status: 307 }, { status: 0, text: TRAPPED }]) {
      expect(await check("/icone-oubliee.png", harmless), JSON.stringify(harmless)).toEqual({ problems: [], checked: 2 });
    }
    for (const status of [404, 403, 500, 302]) {
      expect((await check("/fr/ailleurs", { status, text: TRAPPED })).problems, String(status)).toEqual([expect.stringContaining("/fr/ailleurs")]);
    }
    // L'API ne répond que des données, même en erreur : une page, à cette adresse, vient d'ailleurs.
    expect((await check("/api/secret", { status: 410, text: '{"error":"gone"}' })).problems).toEqual([]);
    expect((await check("/api/secret", { status: 502, text: TRAPPED })).problems).toEqual([expect.stringContaining("/api/secret")]);
  });

  it("compare tout ce qui est arrivé à une adresse : une page peut changer au second chargement", async () => {
    const home = `${ORIGIN}/`;
    const again = (later: Record<string, Response>) => checkHar(har(VISIT, home, later), MANIFEST, ORIGIN);
    // Le navigateur a repris sa copie, ou reçu la même.
    for (const same of [{ status: 304 }, { text: PAGE }]) expect(await again({ [home]: same })).toEqual({ problems: [], checked: 2 });
    for (const address of [home, `${home}?x`]) expect((await again({ [address]: { text: TRAPPED } })).problems, address).toEqual([expect.stringMatching(/^\/ ?:.*(construction|build)/)]);
    // Un contenu que l'export a perdu peut être n'importe lequel.
    for (const lost of [{ _transferSize: 5067 }, { bodySize: 5067, text: "" }]) {
      expect((await again({ [home]: lost })).problems, JSON.stringify(lost)).toEqual([expect.stringMatching(/^\/ ?:.*(export)/)]);
    }
  });

  it("laisse passer un fichier que la page suivante reprend du cache, sans contenu dans l'export", async () => {
    const font = `${ORIGIN}/icon.png`;
    const cached = [{ _transferSize: 0, bodySize: -825 }, { bodySize: 0, text: "" }, { bodySize: -1 }, {}];
    for (const again of cached) {
      const visit = har({ ...VISIT, [font]: { base64: Buffer.from(ICON).toString("base64") } }, font, { [font]: again });
      expect(await checkHar(visit, WITH_ICON, ORIGIN), JSON.stringify(again)).toEqual({ problems: [], checked: 3 });
      // Jamais vu son contenu : il faut une visite sans cache.
      expect((await checkHar(har(VISIT, font, { [font]: again }), WITH_ICON, ORIGIN)).problems, JSON.stringify(again)).toEqual([expect.stringContaining("/icon.png")]);
    }
  });

  it("pendant un nettoyage, n'attend pas « Clear-Site-Data » d'une copie : Chrome l'en retire", async () => {
    vi.resetModules();
    vi.doMock("../../src/project/config", async (original) => {
      const real = await original<typeof import("../../src/project/config")>();
      return { ...real, projectConfig: { ...real.projectConfig, clearSiteData: true } };
    });
    const { checkHar: check } = await import("../../scripts/live-check.mjs");
    vi.doUnmock("../../src/project/config");

    // Les en-têtes sans celui-là, même le jour où le réglage est vraiment allumé : la CI doit alors rester verte.
    const ordinary = Object.fromEntries(Object.entries(SECURE).filter(([name]) => name !== "Clear-Site-Data"));
    const cleaning = { ...ordinary, "Clear-Site-Data": '"cache", "storage"' };
    const visit = Object.fromEntries(Object.entries(VISIT).map(([url, response]) => [url, { ...response, headers: cleaning, _transferSize: 591 }]));
    const again = (response: Response) => check(har(visit, `${ORIGIN}/`, { [`${ORIGIN}/assets/app.js`]: { text: SCRIPT, headers: ordinary, ...response } }), MANIFEST, ORIGIN);
    expect(await again({ _transferSize: 0 })).toEqual({ problems: [], checked: 2 });
    // Venu du site, le même fichier doit le porter ; et une copie garde tous les autres.
    expect((await again({ _transferSize: 591 })).problems).toEqual([expect.stringContaining("Clear-Site-Data")]);
    const weakened = { ...ordinary, "Content-Security-Policy": "default-src *" };
    expect((await again({ headers: weakened, _transferSize: 0 })).problems).toEqual([expect.stringContaining("Content-Security-Policy")]);
  });

  it("lit les en-têtes qu'un export a joints d'un saut de ligne", async () => {
    const joined = { ...SECURE, "Set-Cookie": "a=1\nb=2" };
    const { problems } = await checkHar(har({ ...VISIT, [`${ORIGIN}/`]: { text: PAGE, headers: joined } }), MANIFEST, ORIGIN);
    expect(problems).toEqual([expect.stringContaining("set-cookie")]);
  });

  it("signale un fichier modifié, un fichier en plus et un en-tête affaibli", async () => {
    const widened = HEADERS["Content-Security-Policy"]?.replace("script-src 'self'", "script-src 'self' https://ailleurs.example") ?? "";
    const { problems } = await checkHar(
      har({
        ...VISIT,
        [`${ORIGIN}/assets/app.js`]: { text: `${SCRIPT} `, headers: { ...SECURE, "Content-Security-Policy": widened } },
        [`${ORIGIN}/assets/sonde.js`]: { text: "fetch('https://ailleurs.example')" },
      }),
      MANIFEST,
      ORIGIN,
    );
    expect(problems).toEqual([
      expect.stringContaining("/assets/sonde.js"),
      expect.stringMatching(/\/assets\/app\.js.*(construction|build)/),
      expect.stringContaining("Content-Security-Policy"),
    ]);
  });

  it("demande une visite sans cache quand le contenu manque", async () => {
    const { problems, checked } = await checkHar(har({ ...VISIT, [`${ORIGIN}/assets/app.js`]: { status: 304 } }), MANIFEST, ORIGIN);
    expect(checked).toBe(1);
    expect(problems).toEqual([expect.stringContaining("/assets/app.js")]);
  });

  it("refuse un export qui contient le lien d'un secret, de son suivi ou d'une demande : chacun porte une clé ou un jeton", async () => {
    const id = newSecretId();
    const key = newMasterSecret();
    const links = [
      buildLink(ORIGIN, { id, master: key, hasPassphrase: false }),
      buildFollowLink(ORIGIN, { id, token: newReaderToken() }),
      buildRequestLink(ORIGIN, { id, requestKey: key }),
      buildOwnerLink(ORIGIN, { id, ownerKey: key }),
    ];
    // Quand une application a remplacé le « # », la clé est même partie au serveur, dans l'adresse.
    for (const link of [...links, ...links.map((each) => each.replaceAll("#", "%23"))]) {
      expect((await checkHar(har(VISIT, link), MANIFEST, ORIGIN)).problems, link).toHaveLength(1);
    }
  });

  it("laisse passer un lien montré en exemple par une page du site : son identifiant n'est pas entier", async () => {
    const example = `${PAGE}<dd>#v1.q7YxT2mB…Kd93nRw8</dd> L'identifiant suit « #v1. »`;
    const manifest = { ...MANIFEST, "/index.html": sha256(example) };
    expect((await checkHar(har({ ...VISIT, [`${ORIGIN}/`]: { text: example } }), manifest, ORIGIN)).problems).toEqual([]);
  });

  it("refuse un fichier qui n'est pas un export, ou sans page du site", async () => {
    expect((await checkHar("{}", MANIFEST, ORIGIN)).problems).toHaveLength(1);
    expect((await checkHar("pas du JSON", MANIFEST, ORIGIN)).problems).toHaveLength(1);
    const { problems } = await checkHar(har({ [`${ORIGIN}/assets/app.js`]: { text: SCRIPT } }), MANIFEST, ORIGIN);
    expect(problems).toEqual([expect.stringContaining(ORIGIN)]);
  });
});
