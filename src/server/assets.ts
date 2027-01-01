/**
 * Les fichiers du site, servis comme le fait Cloudflare : `/fr` rend fr.html, chacun a son empreinte,
 * et une adresse inconnue répond 404. Ils sont lus une fois, au démarrage : reconstruire le site
 * pendant que le service tourne ne mêle pas deux versions.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { HTTPS_ONLY_HEADERS } from "../shared/security-headers";

const PAGE = "text/html; charset=utf-8";
const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": PAGE,
  ".ico": "image/vnd.microsoft.icon",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
};

interface Asset {
  readonly content: Uint8Array<ArrayBuffer>;
  /** Compressé, pour un script ou un style. */
  readonly gzip: Uint8Array<ArrayBuffer> | null;
  readonly headers: Readonly<Record<string, string>>;
}

/** L'adresse d'une page : `/fr` pour `/fr.html` ou `/fr/`, et `/` pour l'accueil. */
function pageAddress(path: string): string {
  return path.replace(/\/index(?:\.html)?$/, "/").replace(/(?:\.html|(?<=.)\/)$/, "");
}

/** Une page que le service a écrite à son démarrage : son fichier, comme s'il était dans le dossier, et son contenu. */
export interface WrittenPage {
  readonly file: string;
  readonly html: string;
}

export async function readAssets(folder: string, pages: readonly WrittenPage[] = []) {
  const assets = new Map<string, Asset>();
  const add = (path: string, content: Uint8Array<ArrayBuffer>) => {
    const type = TYPES[extname(path)] ?? "application/octet-stream";
    assets.set(type === PAGE ? pageAddress(path) : path, {
      content,
      // Cloudflare les compresse de lui-même ; un proxy ne le fait que si on le lui demande.
      gzip: /\.(?:css|js)$/.test(path) ? new Uint8Array(gzipSync(content)) : null,
      headers: { "Content-Type": type, ETag: `W/"${createHash("sha256").update(content).digest("hex")}"`, ...HTTPS_ONLY_HEADERS },
    });
  };
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    // `_headers` est pour Cloudflare : ces en-têtes viennent ici du Worker, et de `HTTPS_ONLY_HEADERS`.
    if (!entry.isFile() || entry.name === "_headers") continue;
    const file = join(entry.parentPath, entry.name);
    add(`/${relative(folder, file).split(sep).join("/")}`, new Uint8Array(await readFile(file)));
  }
  for (const { file, html } of pages) add(file, new TextEncoder().encode(html));

  return {
    async fetch(asked: Request | URL): Promise<Response> {
      const request = new Request(asked);
      const { pathname, search } = new URL(request.url);
      const asset = assets.get(pathname);
      if (asset === undefined) {
        const page = pageAddress(pathname);
        const moved = assets.get(page)?.headers["Content-Type"] === PAGE;
        return new Response(null, moved ? { status: 307, headers: { Location: page + search } } : { status: 404 });
      }
      const headers = new Headers(asset.headers);
      const known = request.headers.get("If-None-Match") ?? "";
      if (known.replace(/^(?!W\/)/, "W/") === headers.get("ETag")) return new Response(null, { status: 304, headers });
      let { content } = asset;
      if (asset.gzip !== null) {
        headers.set("Vary", "Accept-Encoding");
        if (/\bgzip\b/.test(request.headers.get("Accept-Encoding") ?? "")) {
          headers.set("Content-Encoding", "gzip");
          content = asset.gzip;
        }
      }
      headers.set("Content-Length", String(content.byteLength));
      return new Response(request.method === "HEAD" ? null : content, { headers });
    },
  };
}
