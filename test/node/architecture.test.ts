/**
 * Frontières du code, vérifiées à chaque contrôle : une règle seulement écrite
 * finit toujours par être contournée.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Retire les commentaires : seules les instructions comptent. */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

const files = sourceFiles(SRC).map((path) => ({
  path: relative(SRC, path).split(sep).join("/"),
  code: stripComments(readFileSync(path, "utf8")),
}));

/** Tout ce qu'un fichier importe, quelle que soit la forme : `import … from "…"`, `import "…"`, `import("…")`. */
const IMPORTS = [/^\s*(?:import|export)\b[^"'`;=]*?\bfrom\s*["']([^"']+)["']/gm, /^\s*import\s*["']([^"']+)["']/gm, /\bimport\(\s*["'`]([^"'`]+)["'`]/g];

function imports(code: string): string[] {
  return IMPORTS.flatMap((form) => [...code.matchAll(form)].map((match) => match[1] ?? ""));
}

function where(predicate: (path: string) => boolean) {
  return files.filter((file) => predicate(file.path));
}

/** Les fichiers dont le code contient ce motif : une liste fermée, qu'un fichier de plus fait échouer. */
function using(...patterns: RegExp[]): string[] {
  return files.filter((file) => patterns.some((pattern) => pattern.test(file.code))).map((file) => file.path).toSorted();
}

/** Les deux pages : le site, et le tableau de bord privé. Les mêmes règles tiennent l'une et l'autre. */
const PAGES = ["client", "dashboard/client"];
const inPage = (path: string) => PAGES.some((page) => path.startsWith(`${page}/`));
/** Là où chacune choisit ses adaptateurs ; l'exemple du tableau a les siens, en mémoire. */
const ENTRIES = ["client/main.tsx", "dashboard/client/main.tsx", "dashboard/client/example/main.tsx"];

describe("frontières", () => {
  it("garde le chiffrement et le protocole indépendants du navigateur et du Worker", () => {
    for (const file of where((path) => path.startsWith("crypto/") || path.startsWith("shared/"))) {
      for (const target of imports(file.code)) {
        expect(target, file.path).not.toMatch(/client|worker|dashboard/);
      }
    }
    for (const file of where((path) => path.startsWith("shared/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/crypto/);
    }
  });

  it("ne mêle pas le Worker et le code du navigateur", () => {
    for (const file of where((path) => path.startsWith("worker/") || path.startsWith("dashboard/worker/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/client|crypto/);
    }
    for (const file of where((path) => inPage(path) || path.startsWith("crypto/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/worker/);
    }
  });

  it("garde le tableau de bord hors du site, et les secrets hors du tableau de bord", () => {
    for (const file of where((path) => !path.startsWith("dashboard/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/dashboard/);
    }
    for (const file of where((path) => path.startsWith("dashboard/"))) {
      // Il ne sait rien déchiffrer, et ne reprend du site que ses pièces, jamais ses écrans.
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/crypto|\.\.\/client\/(features|app)\//);
    }
    // De l'autre Worker, seulement de quoi répondre et tenir ses propres sessions : les secrets passent par `Operations`.
    const borrowed = where((path) => path.startsWith("dashboard/")).flatMap((file) => imports(file.code).filter((target) => target.includes("../worker/")));
    expect(new Set(borrowed)).toEqual(new Set(["../../worker/digest", "../../worker/http", "../../worker/objects"]));
  });

  it("réserve le réseau aux adaptateurs", () => {
    // Un fichier par programme, et rien dans le chiffrement : une mesure d'usage, un suivi d'erreurs ou une
    // recherche de mise à jour commence toujours par un appel de plus. `env.ASSETS.fetch` lit nos propres fichiers.
    const calls = /(?<![\w.]|async )fetch\(|\b(?:globalThis|window|self)\.fetch\b/;
    // Une image, une fenêtre ou une préconnexion de React donnent aussi l'adresse du visiteur à un autre site.
    const others = /XMLHttpRequest|WebSocket|EventSource|WebTransport|RTCPeerConnection|sendBeacon|new Image\(|window\.open\(|\b(?:preconnect|prefetchDNS|preload|preinit)(?:Module)?\(/;
    expect(using(calls, others, /node:(?:https?|http2|net|tls|dgram|dns)\b/)).toEqual([
      "cli/adapters/http.ts",
      "client/core/http.ts",
      "dashboard/client/core/http.ts",
      // Le tableau regarde la page du site, comme un visiteur.
      "dashboard/worker/index.ts",
      // L'hôte sans Cloudflare écoute, et n'appelle que lui-même : voir « garde à part l'hôte », plus bas.
      "server/front.ts",
      "server/health.ts",
      "server/serve.ts",
      // Les clés publiques de Cloudflare Access, si la création est réservée.
      "worker/access.ts",
    ]);
    const reaching: string[] = [];
    for (const file of where((path) => /client\/(app|design-system)\/|\/components\/|\/store\.ts$|\/usecases\//.test(path))) {
      for (const target of imports(file.code)) {
        // Un store peut lire les erreurs du client HTTP ; aucun n'appelle un adaptateur.
        const forbidden = file.path.endsWith("/store.ts") ? /adapters\// : /adapters\/|core\/http/;
        if (forbidden.test(target)) reaching.push(`${file.path} → ${target}`);
      }
    }
    expect(reaching).toEqual([]);
  });

  it.each([
    ["client", "open"],
    ["dashboard/client", "activity"],
  ])("ne fait pas dépendre une feature d'une autre, ni de l'application qui les assemble (%s)", (page, known) => {
    // Toutes les features, y compris celles qui viendront.
    const features = readdirSync(join(SRC, page, "features"));
    expect(features).toContain(known);
    for (const feature of features) {
      for (const file of where((path) => path.startsWith(`${page}/features/${feature}/`))) {
        for (const target of imports(file.code)) {
          for (const other of features.filter((name) => name !== feature)) {
            expect(target, file.path).not.toMatch(new RegExp(`features/${other}|\\.\\./${other}/`));
          }
          expect(target, file.path).not.toMatch(/\/app\//);
        }
      }
    }
  });

  it("garde le design system indépendant des écrans", () => {
    for (const file of where((path) => PAGES.some((page) => path.startsWith(`${page}/design-system/`)))) {
      // Aucun texte non plus : chaque écran lui passe les siens, dans la langue de la page.
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/features\/|\/app\/|core\/|crypto|adapters|i18n/);
    }
  });

  it("garde les langues indépendantes des écrans qui les emploient", () => {
    for (const file of where((path) => PAGES.some((page) => path.startsWith(`${page}/i18n/`)))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/features\/|\/app\/|design-system|crypto|adapters/);
    }
  });

  it("ne laisse les composants lire que des types venant des cas d'usage et du chiffrement", () => {
    const components = where((path) => path.includes("/components/"));
    expect(components.length).toBeGreaterThan(0);
    const valueImports = components.flatMap((file) =>
      (file.code.match(/import[^;]*from\s+"[^"]+";/g) ?? [])
        .filter((statement) => /usecases\/|adapters\/|\/crypto"|\/crypto\//.test(statement) && !statement.startsWith("import type "))
        .map((statement) => `${file.path} : ${statement}`),
    );
    expect(valueImports).toEqual([]);
  });

  it("n'assemble les adaptateurs et les stores qu'au point d'entrée", () => {
    // « createStore », lui, est la brique dont chaque store est fait.
    const assembly = /new (?:Http|Github|Browser)\w+\(|(?<!function )\bcreate(?:\w+Store|SealPreview)\(/;
    for (const file of where((path) => inPage(path) && !ENTRIES.includes(path))) {
      expect(file.code, file.path).not.toMatch(assembly);
    }
  });

  it("ne laisse personne dépendre de l'outil en ligne de commande", () => {
    for (const file of where((path) => !path.startsWith("cli/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/\/cli\//);
    }
  });

  it("ne prend au site, pour l'outil, que ce qui ne dépend pas d'un navigateur", () => {
    const tool = where((path) => path.startsWith("cli/"));
    expect(tool.length).toBeGreaterThan(0);
    for (const file of tool) {
      for (const target of imports(file.code)) {
        // Un seul fichier, sans dépendance : rien ne vient d'un paquet.
        expect(target, file.path).toMatch(/^(?:node:|\.)/);
        expect(target, file.path).not.toMatch(/worker|dashboard|design-system|\/client\/app\/|\/client\/.*(?:adapters|components|store)/);
      }
    }
  });

  it("réserve le réseau, le disque et le terminal aux adaptateurs de l'outil, choisis à son point d'entrée", () => {
    const elsewhere = where((path) => path.startsWith("cli/") && !path.startsWith("cli/adapters/") && path !== "cli/main.ts");
    for (const file of elsewhere) {
      // Découper un chemin ou une ligne de commande ne touche à rien.
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/(?:^node:(?!path$|util$))|adapters\//);
      expect(file.code, file.path).not.toMatch(/\bfetch\(|\bprocess\.|\bconsole\./);
    }
  });

  it("ne laisse le chiffrement et le protocole toucher à rien de l'appareil", () => {
    // Une phrase étirée gardée « pour la fois d'après », une mesure du temps de calcul : tout part d'ici.
    const device = /\b(?:navigator|window|document|location|history|globalThis|self|process|performance)\s*(?:\?\.|[.[])/;
    expect(using(device).filter((path) => /^(?:crypto|shared|project)\//.test(path))).toEqual([]);
  });

  it("garde l'outil à un seul réseau, un certificat vérifié, et sa sortie à un seul endroit", () => {
    const tool = (paths: string[]) => paths.filter((path) => path.startsWith("cli/"));
    // Un vieux Node, un proxy ou un certificat fait maison : la tentation de ne plus vérifier commence par un de ces mots.
    expect(tool(using(/NODE_TLS_REJECT_UNAUTHORIZED|rejectUnauthorized:(?!\s*true\b)|checkServerIdentity/))).toEqual([]);
    expect(tool(using(/node:child_process|node:worker_threads|node:cluster|node:vm|node:inspector/))).toEqual([]);
    // Une demande écrite sur la sortie d'erreur échapperait à la règle « no-console ».
    expect(tool(using(/\bprocess\b/))).toEqual(["cli/adapters/node-files.ts", "cli/adapters/node-terminal.ts", "cli/main.ts"]);
    expect(where((path) => path.startsWith("cli/adapters/")).filter(({ code }) => /process\.env/.test(code))).toEqual([]);
  });

  it("ne donne les totaux et l'effacement sans jeton qu'au tableau de bord, et à la machine de qui s'en passe", () => {
    expect(using(/\.(?:totals|dailyTotals|neutralize)\(/)).toEqual([
      "dashboard/worker/index.ts",
      // L'ordre vient de la commande `erase`, par le dossier de données (src/server/erasures.ts) : rien ne l'écoute sur le réseau.
      "server/serve.ts",
      "worker/operations.ts",
      // L'objet d'un secret passe l'ordre à la demande qu'il abrite peut-être.
      "worker/secret-box.ts",
    ]);
  });

  it("n'écrit une adresse de l'API que dans les deux protocoles, où une liste fermée les compte", () => {
    // Une adresse écrite sur place échapperait aux tests, qui essaient chacune de celles-là sans jeton ni session.
    expect(using(/(["'`])(?:[A-Z]+ )?\/api\/[\w/-]*\w\1/)).toEqual(["dashboard/protocol.ts", "shared/protocol.ts"]);
  });

  it("compare chaque empreinte sans que la durée dise où elle diffère", () => {
    // Aucun test de comportement ne le verrait : la fonction et son seul appelant sont nommés ici.
    expect(using(/timingSafeEqual/)).toEqual(["server/workers.ts", "worker/digest.ts"]);
    expect(where((path) => path === "worker/digest.ts").map(({ code }) => /crypto\.subtle\.timingSafeEqual\(left, right\)/.test(code))).toEqual([true]);
    // Sans Cloudflare, celle de Node, telle quelle.
    const [{ code = "" } = {}] = where((path) => path === "server/workers.ts");
    expect(code.match(/^.*timingSafeEqual.*$/gm)).toEqual(['import { timingSafeEqual } from "node:crypto";', "Object.assign(crypto.subtle, { timingSafeEqual });"]);
  });

  it("garde à part l'hôte sans Cloudflare : il entoure le Worker, sans aucun paquet, et rien n'en dépend", () => {
    const host = where((path) => path.startsWith("server/"));
    expect(host.length).toBeGreaterThan(0);
    for (const file of host) {
      for (const target of imports(file.code)) {
        expect(target, file.path).toMatch(/^(?:node:|\.)/);
        expect(target, file.path).not.toMatch(/\/(?:client|crypto|dashboard|cli)\//);
      }
    }
    // Il écoute, et n'appelle personne : ni mesure d'usage, ni recherche de mise à jour. « health » demande au service, sur la même machine.
    const network = host.flatMap(({ path, code }) => (code.match(/^.*"node:(?:https?|http2|net|tls|dgram|dns)\b.*$/gm) ?? []).map((line) => `${path} : ${line}`));
    expect(network.toSorted()).toEqual([
      'server/front.ts : import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";',
      'server/front.ts : import { isIP } from "node:net";',
      'server/health.ts : import { request } from "node:http";',
      'server/serve.ts : import type { AddressInfo } from "node:net";',
    ]);
    for (const file of where((path) => !path.startsWith("server/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/\/server\//);
    }
  });

  it("n'insère jamais de HTML par chaîne de caractères", () => {
    for (const file of where(inPage)) {
      expect(file.code, file.path).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|document\.write|\beval\(|new Function\(|createContextualFragment|DOMParser|HTMLUnsafe|srcdoc|trustedTypes/i);
    }
  });

  it("ne laisse aucun lien garder dans l'historique la page qu'on quitte", () => {
    const links = where(inPage).flatMap((file) =>
      (file.code.match(/<(?:a|ButtonLink)\s[^>]*?\bhref=[^>]*>/g) ?? []).map((tag) => ({ tag, path: file.path })),
    );
    expect(links.length).toBeGreaterThan(5);
    for (const { tag, path } of links) {
      if (tag.includes("mailto:")) continue; // Ouvre la messagerie : la page reste.
      // Une adresse d'ici vient toujours de `projectConfig` (`paths` ou `pages`) ; toute autre mène à un autre site.
      expect(tag, path).toMatch(/\b(?:paths|pages)[.[]/.test(tag) ? /\{\.\.\.(?:IN_PLACE\}|onThisPage\()/ : /\{\.\.\.NEW_TAB\}/);
    }
  });

  it("n'utilise que WebCrypto pour l'aléa et le chiffrement", () => {
    expect(using(/Math\.random\b/)).toEqual([]);
    // Un UUID n'a que 122 bits au hasard, et se lit comme une clé entière : ici, il ne nomme que des fichiers, sur leur propre machine.
    expect(using(/randomUUID/)).toEqual(["cli/adapters/node-files.ts", "server/files.ts"]);
    // Le chiffrement ne s'écrit que là : ni ailleurs dans la page, ni par le module de Node.
    expect(using(/subtle\.(?:encrypt|decrypt|deriveKey|deriveBits|generateKey|wrapKey|unwrapKey)|node:crypto/)).toEqual([
      "cli/adapters/node-files.ts",
      "crypto/file.ts",
      "crypto/hkdf.ts",
      "crypto/hpke.ts",
      "crypto/keys.ts",
      "crypto/sealed-bytes.ts",
      // L'empreinte d'un fichier du site, le nom d'un brouillon, et la comparaison que Cloudflare fournit.
      "server/assets.ts",
      "server/files.ts",
      "server/workers.ts",
    ]);
  });

  it("n'emploie dans les pages et le chiffrement que React et Motion", () => {
    // Chaque paquet livré voit les secrets en clair (CONTRIBUTING.fr.md). Le HTML sans script se rend à la construction.
    const known = ["motion/react", "react", "react-dom", "react-dom/client", "react-dom/server.edge"];
    const packages = where((path) => !/(?:^|\/)worker\/|^(?:cli|server)\//.test(path)).flatMap((file) => imports(file.code).filter((target) => !target.startsWith(".")).map((target) => ({ target, path: file.path })));
    expect(packages.filter(({ target }) => !known.includes(target))).toEqual([]);
    expect(packages.filter(({ target }) => target.includes("server")).map(({ path }) => path)).toEqual(["client/plain.tsx"]);
  });

  it("ne laisse écrire sur l'appareil que la langue et l'usage d'une passkey", () => {
    // docs/security.fr.md et les mentions légales le promettent : jamais un secret, un lien, une phrase ni un chiffre du tableau.
    expect(using(/localStorage|sessionStorage|indexedDB|\bcaches\b|cookieStore|document\.cookie|navigator\.storage|serviceWorker|(?:push|replace)State/)).toEqual([
      "client/features/ask/adapters/browser-passkeys.ts",
      "client/main.tsx",
      "dashboard/client/main.tsx",
    ]);
    const written = files.flatMap((file) => [...file.code.matchAll(/\.setItem\(([^)]*)\)/g)].map(([, what = ""]) => `${file.path} : ${what}`));
    expect(written.toSorted()).toEqual(['client/features/ask/adapters/browser-passkeys.ts : USED_KEY, "1"', "client/main.tsx : LOCALE_KEY, next"]);
  });

  it("ne laisse changer l'adresse de la page qu'à l'entrée, et aux liens du site", () => {
    // Un lien remis dans l'adresse reste dans l'historique, et part avec une capture d'écran.
    expect(using(/\blocation\.(?:assign|replace|reload)\(|\blocation(?:\.(?:href|hash|search|pathname))?\s*=[^=]/)).toEqual([
      "client/app/mount.tsx",
      "client/core/links.ts",
      "client/main.tsx",
      "dashboard/client/example/main.tsx",
      "dashboard/client/main.tsx",
    ]);
  });

  it("n'écrit l'adresse d'aucun autre site là où passe un secret", () => {
    // Un bouton de partage, une police, une image : chacun donnerait au tiers le lien, ou l'adresse du visiteur.
    // Les autres pages citent des sources ; celles-ci n'ont personne à citer.
    const cites = /^(?:client\/features\/(?:compare|guides|landing|legal)|dashboard|cli|worker|project)\//;
    expect(using(/https?:\/\//).filter((path) => !cites.test(path))).toEqual([
      // Un exemple de lien, montré à qui n'a collé que sa fin.
      "client/features/open/components/LinkHelp.tsx",
      // Où répond l'hôte sans Cloudflare, dans ses journaux, et l'exemple que donne un de ses réglages.
      "server/options.ts",
      "server/serve.ts",
      "server/settings.ts",
    ]);
  });

  it("ne parle du site officiel, de son hébergeur ou de ses promesses que dans ses pages publiques : les autres écrans servent à tous les sites", () => {
    expect(using(/cloudflare|europe|particulier|private individual|gratuit|for free|101 townsend/i).filter((path) => path.startsWith("client/"))).toEqual([
      "client/features/guides/messages/en.ts",
      "client/features/guides/messages/fr.ts",
      "client/features/landing/messages/en.ts",
      "client/features/landing/messages/fr.ts",
      "client/features/legal/messages/en.ts",
      "client/features/legal/messages/fr.ts",
    ]);
  });

  it("n'écrit le nom du service qu'à un seul endroit", () => {
    for (const file of where((path) => path !== "project/config/instance.ts")) {
      // Le nom d'origine, et pas celui de la configuration : une copie peut porter un mot que le code emploie.
      expect(file.code, file.path).not.toContain("Read Once Secret");
    }
  });
});
