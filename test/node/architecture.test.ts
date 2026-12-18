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
    return entry.name.endsWith(".ts") ? [path] : [];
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

function imports(code: string): string[] {
  return [...code.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1] ?? "");
}

function where(predicate: (path: string) => boolean) {
  return files.filter((file) => predicate(file.path));
}

describe("frontières", () => {
  it("garde le chiffrement et le protocole indépendants du navigateur et du Worker", () => {
    for (const file of where((path) => path.startsWith("crypto/") || path.startsWith("shared/"))) {
      for (const target of imports(file.code)) {
        expect(target, file.path).not.toMatch(/client|worker/);
      }
    }
    for (const file of where((path) => path.startsWith("shared/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/crypto/);
    }
  });

  it("ne mêle pas le Worker et le code du navigateur", () => {
    for (const file of where((path) => path.startsWith("worker/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/client|crypto/);
    }
    for (const file of where((path) => path.startsWith("client/") || path.startsWith("crypto/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/worker/);
    }
  });

  it("réserve le réseau aux adaptateurs", () => {
    for (const file of where((path) => path.startsWith("client/"))) {
      if (file.path === "client/core/http.ts") continue;
      expect(file.code, file.path).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
    }
    for (const file of where((path) => /client\/(app|design-system)\/|\/view\.ts$|\/store\.ts$|\/usecases\//.test(path))) {
      for (const target of imports(file.code)) {
        expect(target, file.path).not.toMatch(/adapters\//);
        if (!file.path.endsWith("/store.ts")) expect(target, file.path).not.toMatch(/core\/http/);
      }
    }
  });

  it("ne fait pas dépendre une feature d'une autre", () => {
    for (const file of where((path) => path.startsWith("client/features/create/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/features\/open|\/open\//);
    }
    for (const file of where((path) => path.startsWith("client/features/open/"))) {
      for (const target of imports(file.code)) expect(target, file.path).not.toMatch(/features\/create|\/create\//);
    }
  });

  it("n'insère jamais de HTML par chaîne de caractères", () => {
    for (const file of where((path) => path.startsWith("client/"))) {
      expect(file.code, file.path).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(/);
    }
  });

  it("n'utilise que WebCrypto pour l'aléa et le chiffrement", () => {
    for (const file of files) {
      expect(file.code, file.path).not.toMatch(/Math\.random\(/);
    }
  });

  it("n'écrit le nom du service qu'à un seul endroit", () => {
    for (const file of where((path) => path !== "project/config/index.ts")) {
      expect(file.code, file.path).not.toContain("Pli scellé");
    }
  });
});
