import { listDurableObjectIds, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { deriveSecretKeys, encryptText, newMasterSecret, newRequest } from "../../src/crypto";
import { pageTitle, projectConfig, publicPages } from "../../src/project/config/index";
import { toBase64Url } from "../../src/shared/base64url";
import { ENCRYPTED_RECORD_BYTES, PART_BYTES } from "../../src/shared/layout";
import { apiPaths, type ErrorResponse } from "../../src/shared/protocol";
import { SECURITY_HEADERS } from "../../src/shared/security-headers";
import { secondsToNextUtcDay } from "../../src/worker/http";
import { countedBytes, type DailyUsage } from "../../src/worker/daily-budget";
import { createWorker, DailyBudget, Operations, SecretBox } from "../../src/worker/index";
import { creationLimitKey } from "../../src/worker/line";
import { dailyBudget } from "../../src/worker/objects";
import { call, JSON_HEADERS, LOCAL, postJson, randomToken, REMOTE, storedRecord } from "./support";

const SOME_ID = "AAAAAAAAAAAAAAAAAAAAAA";

/** Celle que demande le voyant de la page. Avec les suivantes, c'est toute l'API, en toutes lettres : une de plus se décide, et s'ajoute ici. */
const SERVICE = ["GET", "/api/service"] as const;
/** Celles qui créent. */
const CREATIONS = [
  ["POST", "/api/new/text"],
  ["POST", "/api/new/file"],
  ["POST", "/api/new/request"],
] as const;
/** Celles qui visent un secret, ou une demande, que désigne l'en-tête Secret-Id. */
const TARGETED = [
  ["GET", "/api/status"],
  ["POST", "/api/open"],
  ["GET", "/api/download"],
  ["POST", "/api/received"],
  ["POST", "/api/withdraw"],
  ["PUT", "/api/new/file/parts/1"],
  ["POST", "/api/new/file/complete"],
  ["GET", "/api/request/status"],
  ["POST", "/api/request/answer"],
  ["POST", "/api/request/collect"],
  ["POST", "/api/request/cancel"],
  ["POST", "/api/request/spare-key"],
  ["POST", "/api/request/unlock"],
] as const;

function expectSecurityHeaders(response: Response) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(response.headers.get(name), name).toBe(value);
  const csp = response.headers.get("Content-Security-Policy") ?? "";
  // Aucune source hors du domaine, aucun code en ligne : seulement des mots-clés connus.
  expect(csp).not.toMatch(/unsafe-|\*|\w+:|\.\w/);
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("require-trusted-types-for 'script'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(response.headers.get("X-Frame-Options")).toBe("DENY");
  expect(response.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
}

describe("pages et en-têtes", () => {
  beforeAll(async () => {
    // `pnpm dev` construit des scripts sans empreinte : ces tests échoueraient sans dire pourquoi.
    const page = new TextDecoder().decode((await call("/")).body);
    if (!/\/assets\/app-[0-9a-f]{16}\.js/.test(page)) {
      throw new Error("dist/ vient de « pnpm dev » ou manque : lancez « pnpm build » avant ces tests (« pnpm test » le fait).");
    }
  });

  it("sert la page d'accueil sans cache, avec toutes les protections", async () => {
    const { response, body } = await call("/");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(response.headers.get("Cache-Control")).toBe("no-store, no-transform");
    expect(new TextDecoder().decode(body)).toMatch(/<script type="module" src="\/assets\/app-[0-9a-f]{16}\.js" integrity="[^"]+">/);
    expectSecurityHeaders(response);
    // Servie sans le Worker, avec les en-têtes de dist/client/_headers : HSTS compris, qu'un
    // navigateur ignore sur une réponse en clair, et qu'il retient en HTTPS.
    expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains; preload");
  });

  it("n'ajoute HSTS à ses propres réponses qu'en HTTPS", async () => {
    expect((await call("/api/inconnu")).response.headers.has("Strict-Transport-Security")).toBe(false);
    const { response } = await call("/api/inconnu", { base: REMOTE });
    expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains; preload");
  });

  it("ne sert ni n'accepte rien en clair, sauf en local", async () => {
    const plain = REMOTE.replace("https:", "http:");
    const page = await call("/new?a=1", { base: plain });
    expect(page.response.status).toBe(301);
    expect(page.response.headers.get("Location")).toBe(`${REMOTE}/new?a=1`);
    expect(page.body.byteLength).toBe(0);
    expectSecurityHeaders(page.response);
    // Un autre port en clair ramène au port normal.
    expect((await call("/", { base: `${plain}:8080` })).response.headers.get("Location")).toBe(`${REMOTE}/`);
    for (const path of ["/api/new/text", "/api/open"]) {
      expect((await postJson(path, {}, { base: plain, id: SOME_ID })).response.status, path).toBe(301);
    }
  });

  it("nomme le script et la feuille de style d'après leur contenu, et les laisse en cache", async () => {
    // Sous un nom fixe, Safari exécuterait encore l'ancien script après une mise à jour.
    const page = new TextDecoder().decode((await call("/")).body);
    const paths = [...page.matchAll(/"(\/assets\/app[^"]*)"/g)].map((found) => found[1] ?? "");
    expect(paths.map((path) => path.split(".").at(-1)).toSorted()).toEqual(["css", "js"]);
    for (const path of paths) {
      const { response, body } = await call(path);
      expect(response.status, path).toBe(200);
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
      const hash = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      expect(path).toContain(`/app-${hash.slice(0, 16)}.`);
      // Sans « no-transform », qui interdirait à Cloudflare de les compresser : la page en vérifie l'empreinte.
      expect(response.headers.get("Cache-Control")).toBe("max-age=31536000, immutable");
      expect(page).toContain(`integrity="sha256-${btoa(String.fromCharCode(...digest))}"`);
      expectSecurityHeaders(response);
    }
  });

  it("fait revalider les autres fichiers à chaque visite", async () => {
    const { response } = await call("/favicon.svg");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-cache, no-transform");
    expectSecurityHeaders(response);
    // Inchangé, il n'est pas renvoyé, et le navigateur garde sa copie.
    const again = await call("/favicon.svg", { headers: { "If-None-Match": response.headers.get("ETag") ?? "" } });
    expect(again.response.status).toBe(304);
    expect(again.response.headers.get("Cache-Control")).toBe("no-cache, no-transform");
  });

  it("répond 404, protégé, à une adresse inconnue", async () => {
    // Avec la page, qui l'explique : une réponse sans type, un iPhone propose de la télécharger.
    const home = await call("/");
    // Sous son propre nom, le fichier que Cloudflare sert aux adresses inconnues n'est pas une page de
    // plus : un moteur de recherche garderait celle qui répond 200.
    for (const path of ["/introuvable", "/404", "/404.html"]) {
      const page = await call(path);
      expect(page.response.status, path).toBe(404);
      expect(page.response.headers.get("Content-Type"), path).toContain("text/html");
      expect(page.response.headers.get("Cache-Control"), path).toBe("no-store, no-transform");
      expect(page.body, path).toEqual(home.body);
      expectSecurityHeaders(page.response);
    }
    // Une page publique n'ouvre rien d'autre que son adresse exacte.
    for (const path of ["/FR", "/fr/inconnu", "/de"]) expect((await call(path)).response.status, path).toBe(404);
    const api = await call("/api/inconnu");
    expect(api.response.status).toBe(404);
    expect(api.json()).toEqual({ error: "not-found" });
    expect((await call("/", { method: "PUT" })).response.status).toBe(404);
  });

  it.each(publicPages())("sert $path dans sa langue, quelle que soit celle du navigateur, sans cache et protégée", async ({ name, locale, path }) => {
    const { response, body } = await call(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(response.headers.get("Cache-Control")).toBe("no-store, no-transform");
    expectSecurityHeaders(response);
    const page = new TextDecoder().decode(body);
    expect(page).toContain(`<html lang="${locale}">`);
    expect(page).toContain(`<title>${pageTitle(name, locale)}</title>`);
    for (const language of ["fr", "en", "de"]) expect((await call(path, { headers: { "Accept-Language": language } })).body, language).toEqual(body);
    expect((await call(path, { method: "HEAD" })).response.status).toBe(200);
  });

  it("répond à HEAD sur la page d'accueil", async () => {
    expect((await call("/", { method: "HEAD" })).response.status).toBe(200);
  });
});

describe("création réservée", () => {
  const reserved = createWorker({ creation: "private", daily: projectConfig.limits.daily });

  it("ouvre la page de création en local seulement quand le développement l'autorise", async () => {
    expect((await call("/new", { worker: reserved })).response.status).toBe(200);
    const remote = await call("/new", { base: REMOTE, worker: reserved });
    expect(remote.response.status).toBe(401);
    expectSecurityHeaders(remote.response);
  });

  it("refuse de créer sans jeton Access hors de localhost", async () => {
    const { response, json } = await postJson("/api/new/text", {}, { base: REMOTE, worker: reserved });
    expect(response.status).toBe(401);
    expect(json()).toEqual({ error: "unauthorized" });
  });

  it("refuse un faux jeton Access", async () => {
    const { response } = await postJson(
      "/api/new/text",
      {},
      { base: REMOTE, worker: reserved, headers: { "Content-Type": "application/json", "Cf-Access-Jwt-Assertion": "a.b.c" } },
    );
    expect(response.status).toBe(401);
  });
});

describe("création ouverte", () => {
  const open = createWorker({ creation: "public", daily: projectConfig.limits.daily });

  /** Le compteur local repart de zéro à chaque minute pleine : un test de limite ne doit pas la chevaucher. */
  async function clearOfMinuteEdge(): Promise<void> {
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 2_000) await new Promise((resolve) => setTimeout(resolve, left + 50));
  }

  async function textPayload() {
    const keys = await deriveSecretKeys(newMasterSecret());
    return { tokenHash: keys.tokenHash, ttlSeconds: 3600, ciphertext: toBase64Url(await encryptText(keys, "4821B")) };
  }

  it("crée un secret depuis n'importe où, sans Access", async () => {
    const { response } = await postJson("/api/new/text", await textPayload(), { base: REMOTE, worker: open });
    expect(response.status).toBe(201);
  });

  it("renvoie la page de création vers l'accueil, où se trouve le formulaire", async () => {
    const { response } = await call("/new", { base: REMOTE, worker: open });
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`${REMOTE}/`);
    expectSecurityHeaders(response);
  });

  it("limite à 10 créations par minute et par adresse, celle que donne Cloudflare, et ne la garde nulle part", async () => {
    const address = "203.0.113.7";
    // Ces trois en-têtes, le visiteur y écrit ce qu'il veut : s'y fier lui rendrait dix créations à chaque nouvelle adresse.
    const create = async (index: number, path = "/api/new/text", payload: object | null = null) => {
      const claimed = `198.51.100.${index}`;
      const headers = { "Content-Type": "application/json", "CF-Connecting-IP": address, "X-Forwarded-For": claimed, "X-Real-IP": claimed, "True-Client-IP": claimed };
      return postJson(path, payload ?? (await textPayload()), { base: REMOTE, worker: open, headers });
    };
    await clearOfMinuteEdge();
    for (let index = 0; index < 10; index++) expect((await create(index)).response.status).toBe(201);
    const refused = await create(10);
    expect(refused.response.status).toBe(429);
    expect(refused.response.headers.get("Retry-After")).toBe("60");
    expect(refused.json()).toEqual({ error: "rate-limited" });
    // Les trois sortes de création prennent sur les mêmes dix.
    expect((await create(11, "/api/new/request", (await newRequest()).sealed)).json()).toEqual({ error: "rate-limited" });
    expect((await create(12, "/api/new/file", { tokenHash: randomToken(), ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 })).json()).toEqual({ error: "rate-limited" });
    // Une autre adresse n'est pas concernée.
    expect((await postJson("/api/new/text", await textPayload(), { base: REMOTE, worker: open })).response.status).toBe(201);

    // R2 ne garde que des secrets, sous leur identifiant, et la journée ne sait rien de cette adresse.
    const files = (await env.BLOBS.list()).objects.map(({ key }) => key);
    expect(files.filter((key) => !/^[tf]\/[\w-]{22}$/.test(key))).toEqual([]);
    const day = await runInDurableObject(dailyBudget(env), (_day, { storage }) => [...storage.kv.list()]);
    expect(JSON.stringify(day)).not.toContain(address);
  });

  it("compte ensemble les adresses IPv6 d'un même abonné, pas celles du bloc voisin", async () => {
    const from = (address: string) => ({ "Content-Type": "application/json", "CF-Connecting-IP": address });
    await clearOfMinuteEdge();
    for (let index = 1; index <= projectConfig.limits.creationsPerMinute; index++) {
      const { response } = await postJson("/api/new/text", await textPayload(), { base: REMOTE, worker: open, headers: from(`2001:db8:7:7::${index}`) });
      expect(response.status).toBe(201);
    }
    // Un autre réseau /64 du même abonné : son bloc /56 compte déjà.
    const sameBlock = await postJson("/api/new/text", await textPayload(), { base: REMOTE, worker: open, headers: from("2001:db8:7:ff::1") });
    expect(sameBlock.response.status).toBe(429);
    const nextBlock = await postJson("/api/new/text", await textPayload(), { base: REMOTE, worker: open, headers: from("2001:db8:7:100::1") });
    expect(nextBlock.response.status).toBe(201);
  });

  it("garde le bloc /56 d'une adresse IPv6, quelle que soit son écriture, et une adresse IPv4 entière", () => {
    expect(creationLimitKey("2001:db8:1:2::a")).toBe("2001:db8:1:0::/56");
    expect(creationLimitKey("2001:0DB8:0001:0002:0000:0000:0000:00FF")).toBe("2001:db8:1:0::/56");
    expect(creationLimitKey("2001:db8:1:12ff::1")).toBe("2001:db8:1:1200::/56");
    expect(creationLimitKey("2001:db8:1:ab::1")).toBe("2001:db8:1:0::/56");
    expect(creationLimitKey("2001:db8::1")).toBe("2001:db8:0:0::/56");
    expect(creationLimitKey("::1")).toBe("0:0:0:0::/56");
    expect(creationLimitKey("203.0.113.7")).toBe("203.0.113.7");
    expect(creationLimitKey("::ffff:203.0.113.7")).toBe("::ffff:203.0.113.7");
  });

  /** Ce que le compteur du jour a déjà compté, d'autres tests compris. */
  async function usedToday(): Promise<DailyUsage> {
    const totals = await dailyBudget(env).totals();
    return { creations: totals?.creations ?? 0, requests: totals?.requests ?? 0, bytes: totals?.bytes ?? 0 };
  }

  it("refuse toute création au-delà du plafond du jour, d'où qu'elle vienne, demande de secret comprise", async () => {
    const before = await usedToday();
    const capped = createWorker({ creation: "public", daily: { creations: before.creations + before.requests + 3, bytes: Number.MAX_SAFE_INTEGER } });
    const text = async () => postJson("/api/new/text", await textPayload(), { base: REMOTE, worker: capped });
    const request = async () => postJson("/api/new/request", (await newRequest()).sealed, { base: REMOTE, worker: capped });
    for (const create of [text, request, text]) expect((await create()).response.status).toBe(201);
    const boxes = await listDurableObjectIds(env.SECRET_BOX);
    for (const create of [text, request]) {
      const refused = await create();
      expect(refused.response.status).toBe(503);
      expect(refused.json()).toEqual({ error: "daily-limit" });
      const retryAfter = Number(refused.response.headers.get("Retry-After"));
      expect(retryAfter).toBeGreaterThan(0);
      expect(retryAfter).toBeLessThanOrEqual(24 * 3600);
    }
    // Une création refusée ne compte pas, et ne range rien : comptée après coup, elle ferait grossir le stockage sans fin.
    expect(await usedToday()).toEqual({ ...before, creations: before.creations + 2, requests: before.requests + 1 });
    expect(await listDurableObjectIds(env.SECRET_BOX)).toHaveLength(boxes.length);
  });

  it("plafonne le volume des fichiers reçus, pas annoncés, sans jamais bloquer les textes", async () => {
    const before = await usedToday();
    const size = 2 * ENCRYPTED_RECORD_BYTES;
    // Un petit morceau coûte autant d'écritures qu'un gros : il ne compte pas pour ses seuls octets.
    const counted = projectConfig.limits.countedPartMinBytes;
    const capped = createWorker({ creation: "public", daily: { creations: Number.MAX_SAFE_INTEGER, bytes: before.bytes + counted } });
    const announce = async () => {
      const { tokenHash } = await deriveSecretKeys(newMasterSecret());
      const { response, json } = await postJson("/api/new/file", { tokenHash, ttlSeconds: 3600, size, partCount: 1 }, { base: REMOTE, worker: capped });
      return { status: response.status, id: response.status === 201 ? (json() as { id: string }).id : "" };
    };
    const send = async (id: string) =>
      (
        await call("/api/new/file/parts/1", {
          base: REMOTE,
          worker: capped,
          id,
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream", "Content-Length": String(size) },
          body: new Uint8Array(size),
        })
      ).response.status;
    // Annoncer ne prend rien : seul ce qui arrive compte.
    const first = await announce();
    const second = await announce();
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(await send(first.id)).toBe(204);
    const waiting = await storedRecord(second.id);
    expect(await send(second.id)).toBe(503);
    // Refusé, il n'écrit rien non plus dans l'objet du secret.
    expect(await storedRecord(second.id)).toEqual(waiting);
    // Le volume est plein : un fichier qui n'y tient plus est refusé dès l'annonce.
    expect((await announce()).status).toBe(503);
    expect((await postJson("/api/new/text", await textPayload(), { base: REMOTE, worker: capped })).response.status).toBe(201);
    expect(await usedToday()).toEqual({ ...before, creations: before.creations + 3, bytes: before.bytes + counted });
  });

  it("compte au moins 2 Mo par morceau, le dernier d'un gros fichier compris, et rien pour un texte", () => {
    const least = projectConfig.limits.countedPartMinBytes;
    expect([0, 1, PART_BYTES, PART_BYTES + 1, 2 * PART_BYTES].map(countedBytes)).toEqual([0, least, PART_BYTES, PART_BYTES + least, 2 * PART_BYTES]);
  });

  it("annonce la reprise pour minuit UTC", () => {
    expect(secondsToNextUtcDay(Date.UTC(2026, 11, 19, 23, 59, 30))).toBe(30);
    expect(secondsToNextUtcDay(Date.UTC(2026, 11, 19, 0, 0, 0))).toBe(24 * 3600);
    expect(secondsToNextUtcDay(Date.UTC(2026, 11, 19, 12, 0, 0, 1))).toBe(12 * 3600);
  });
});

describe("adresses de l'API", () => {
  it("sont celles-là, et pas une de plus : aucune n'efface sans jeton, ni ne montre les totaux", async () => {
    const known = new Set([SERVICE, ...CREATIONS, ...TARGETED].map(([method, path]) => `${method} ${path}`));
    // On essaie tout ce que savent faire les objets et le tableau de bord, sous son nom, et ce qu'on serait tenté d'ajouter.
    const abilities = [SecretBox, DailyBudget, Operations].flatMap(({ prototype }) => Object.getOwnPropertyNames(prototype));
    const words = [...abilities, "delete", "erase", "remove", "report", "stats", "count", "list", "admin", "debug", "logs"];
    const paths = words.map((word) => word.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)).flatMap((word) => [`/api/${word}`, `/api/new/${word}`, `/api/request/${word}`]);
    const tried = paths.flatMap((path) => ["GET", "POST", "PUT", "DELETE"].map((method) => `${method} ${path}`));
    const answering = new Set<string>();
    for (const address of new Set([...known, ...tried])) {
      const [method = "", path = ""] = address.split(" ");
      const { error } = (await call(path, { method, id: SOME_ID })).json() as Partial<ErrorResponse>;
      if (error !== "not-found") answering.add(address);
    }
    expect(answering).toEqual(known);
    expect(new Set(Object.values(apiPaths).map((path) => (typeof path === "string" ? path : path(1))))).toEqual(new Set([SERVICE, ...CREATIONS, ...TARGETED].map(([, path]) => path)));
  });
});

describe("requêtes d'un autre site", () => {
  const writes = [...CREATIONS, ...TARGETED].filter(([method]) => method !== "GET");

  it.each(writes)("refuse une écriture sans en-tête Origin ou venue d'ailleurs : %s %s", async (method, path) => {
    // « null » en toutes lettres : ce qu'envoie un cadre isolé, ou une page ouverte depuis un fichier.
    for (const origin of [null, "null", "https://ailleurs.example", `${LOCAL}.ailleurs.example`]) {
      const { response, json } = await call(path, { method, id: SOME_ID, origin });
      expect([response.status, json()], String(origin)).toEqual([403, { error: "forbidden" }]);
    }
  });
});

describe("identifiant du secret visé", () => {
  it.each(TARGETED)("est refusé s'il manque ou s'il est mal écrit : %s %s", async (method, path) => {
    expect((await call(path, { method })).response.status).toBe(400);
    // Seize octets n'ont qu'une écriture : « B » à la fin en serait une autre.
    for (const id of ["court", `${SOME_ID}A`, `${SOME_ID.slice(0, 21)}B`]) {
      expect((await call(path, { method, id })).response.status, id).toBe(400);
    }
  });

  it.each(TARGETED)("n'est jamais lu dans l'adresse, qui finit dans des journaux : %s %s", async (method, path) => {
    expect((await call(`${path}/${SOME_ID}`, { method, id: SOME_ID })).response.status).toBe(404);
    // Sans l'en-tête, il manque, même écrit après un « ? ».
    expect((await call(`${path}?id=${SOME_ID}&secret=${SOME_ID}&Secret-Id=${SOME_ID}`, { method })).response.status).toBe(400);
  });
});

describe("validation des corps JSON", () => {
  it("refuse un autre type de contenu, un JSON invalide et un corps trop long", async () => {
    const id = SOME_ID;
    // Un corps juste, sous les types qu'un formulaire d'un autre site peut envoyer, puis sous le bon : le secret, lui, n'existe pas.
    const right = { token: randomToken(), readerToken: randomToken() };
    for (const [type, status] of [["text/plain", 400], ["application/x-www-form-urlencoded", 400], ["application/json", 404]] as const) {
      expect((await postJson("/api/open", right, { id, headers: { "Content-Type": type } })).response.status, type).toBe(status);
    }
    const broken = await call("/api/open", { id, method: "POST", headers: JSON_HEADERS, body: "{" });
    expect(broken.response.status).toBe(400);
    const huge = await postJson("/api/open", { token: "x".repeat(300 * 1024) }, { id });
    expect(huge.response.status).toBe(413);
  });

  it("refuse un jeton mal formé", async () => {
    expect((await postJson("/api/open", { token: "court" }, { id: SOME_ID })).response.status).toBe(400);
  });
});
