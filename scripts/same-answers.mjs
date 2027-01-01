// Sans Cloudflare, le service répond comme avec : les mêmes demandes partent au vrai Worker et à
// lui, et chaque écart est un problème. Sert à e2e.mjs, avec self-hosted.mjs.
import { readFile } from "node:fs/promises";
import { relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { projectConfig, publicPages } from "../src/project/config/index.ts";
import { SECURITY_HEADERS } from "../src/shared/security-headers.ts";
import { listFiles } from "./fingerprints.mjs";
import { say } from "./language.mjs";
import { startSite } from "./local-service.mjs";

/** Les fichiers d'un site installé, tels que construits : il a son logo et son script, qui lit ses réglages. */
const SITE = fileURLToPath(new URL("../dist/server/site", import.meta.url));

/** Ce qui doit être identique. Le reste tient au transport : date, compression, longueur annoncée. */
const COMPARED = ["content-type", "location", "cache-control", ...Object.keys(SECURITY_HEADERS)];

/** Un identifiant et un jeton bien formés, qui ne sont ceux d'aucun secret. */
const ID = { "Secret-Id": "A".repeat(22) };
const TOKEN = "A".repeat(43);

const post = (path, value) => ({ path, method: "POST", headers: { ...ID, "Content-Type": "application/json" }, body: JSON.stringify(value) });

/** Le rôle d'un fichier : son adresse, sans l'empreinte que son nom porte. */
const role = (path) => path.replace(/-[0-9a-f]{16}(?=\.\w+$)/, "");

/** Chaque fichier d'un site installé : ce qu'il doit contenir et, sur le site officiel, l'adresse de celui qui a le même rôle. */
async function files() {
  const official = Object.keys(JSON.parse(await readFile(new URL("../dist/manifest.json", import.meta.url), "utf8")));
  const installed = (await listFiles(SITE)).map(async (file) => {
    const path = `/${relative(SITE, file).split(sep).join("/")}`;
    return { path, like: official.find((other) => role(other) === role(path)), content: await readFile(file, "latin1") };
  });
  return Promise.all(installed);
}

/** Chaque fichier, chaque page à toutes ses adresses, et de quoi se tromper partout ailleurs (src/shared/protocol.ts). */
async function requests() {
  const pages = publicPages().map(({ path }) => path);
  const besides = pages.filter((path) => path !== projectConfig.paths.open).map((path) => `${path}/?a=1`);
  const unknown = ["/introuvable", "/assets/", "/_headers", "/api/", "/api/status", "/api/open"];
  return [
    ...(await files()),
    ...[...pages, ...besides, "/index?a=1", projectConfig.paths.create, ...unknown].map((path) => ({ path })),
    ...[...pages, "/robots.txt", "/introuvable", "/api/status"].map((path) => ({ path, method: "HEAD" })),
    { path: "/api/status", headers: ID },
    { path: "/api/request/status", headers: ID },
    { path: "/api/download", headers: { ...ID, Authorization: `Bearer ${TOKEN}` } },
    post("/api/open", { token: TOKEN, readerToken: TOKEN }),
    post("/api/open", { token: "x" }),
    post("/api/received", { readerToken: TOKEN }),
    post("/api/withdraw", { followToken: TOKEN }),
    post("/api/new/text", "a".repeat(1_000_000)),
    post("/api/new/file/complete", {}),
    { path: "/api/new/file/parts/1", method: "PUT", headers: ID, body: "abcd" },
    { path: "/api/open", method: "DELETE", headers: ID },
  ];
}

/** Ce que répond un service à une demande venue de sa propre page, ou de celle d'un autre site. */
async function answer(origin, { path, method, headers, body }, from = origin) {
  const response = await fetch(origin + path, { redirect: "manual", method, headers: { ...headers, Origin: from }, body });
  const { status } = response;
  // Vers l'adresse exacte d'une page, Cloudflare redirige sans appeler le Worker, qui l'aurait dit « no-store ».
  const names = COMPARED.filter((name) => status !== 307 || name !== "cache-control");
  const kept = names.map((name) => `${name}: ${response.headers.get(name)?.replace(origin, "")}`);
  const content = Buffer.from(await response.arrayBuffer()).toString("latin1");
  // Chacun écrit ses pages, avec son nom et ce qui est vrai de lui : test/server/pages.test.ts les lit.
  const isPage = response.headers.get("content-type")?.startsWith("text/html") === true;
  return { status: String(status), headers: kept.join("\n"), content: isPage ? "" : content };
}

/** @param {string} origin  où répond le service sans Cloudflare */
export async function answerProblems(origin) {
  const problems = [];
  const site = await startSite();
  try {
    const reference = (await site.url).origin;
    for (const request of await requests()) {
      for (const from of [undefined, "https://autre.test"]) {
        const { path, like = path, content } = request;
        const expected = await answer(reference, { ...request, path: like }, from);
        if (content !== undefined) expected.content = content;
        const received = await answer(origin, request, from);
        const different = Object.keys(expected).filter((part) => expected[part] !== received[part]);
        if (different.length === 0) continue;
        const what = `${request.method ?? "GET"} ${path} : ${different.join(", ")}`;
        problems.push(say(`${what}, le Worker répond autrement (${received.status} ici, ${expected.status} chez lui)`, `${what}, the Worker answers otherwise (${received.status} here, ${expected.status} there)`));
      }
    }
  } finally {
    await site.dispose();
  }
  return problems;
}
