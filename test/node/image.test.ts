/**
 * L'image du service sans Cloudflare, et les deux services de compose.yaml. Docker ne se lance pas ici : ce test
 * garde ce qui s'y lit, en toutes lettres. Une ligne de plus, ou de moins, se décide donc aussi dans ce fichier.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deployConfig } from "../../src/project/config/index.ts";

/** Les lignes qui comptent d'un fichier : ni commentaire, ni ligne vide. */
function linesOf(path: string): string[] {
  const text = readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8");
  return text.split("\n").filter((line) => line.trim() !== "" && !line.trimStart().startsWith("#"));
}

/** Ce que contient une clé d'un fichier YAML, sans le décalage qui l'y range. */
function under(lines: readonly string[], key: string): string[] {
  const start = lines.indexOf(`${key}:`);
  if (start === -1) throw new Error(`il n'y a plus de « ${key} »`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => !line.startsWith("  "));
  return rest.slice(0, end === -1 ? undefined : end).map((line) => line.slice(2));
}

describe("l'image", () => {
  const dockerfile = linesOf("Dockerfile");
  const stages = dockerfile.flatMap((line, index) => (line.startsWith("FROM ") ? [index] : []));
  const last = dockerfile.slice(stages.at(-1));

  it("part d'images officielles nommées par leur empreinte, avec le Node du dépôt", () => {
    const [major] = linesOf(".nvmrc");
    const digest = String.raw`@sha256:[0-9a-f]{64}`;
    const from = stages.map((index) => dockerfile[index]);
    expect(from).toEqual([
      expect.stringMatching(new RegExp(String.raw`^FROM --platform=\$BUILDPLATFORM node:${major}\.\d+\.\d+-trixie-slim${digest} AS build$`)),
      expect.stringMatching(new RegExp(String.raw`^FROM gcr\.io/distroless/nodejs${major}-debian13:nonroot${digest}$`)),
    ]);
  });

  it("n'emporte que le service et ses licences, qu'il ne peut pas changer, et tourne sans être root", () => {
    expect(last.slice(1)).toEqual([
      "WORKDIR /app",
      "COPY --from=build /source/dist/server /source/LICENSE /source/THIRD_PARTY_NOTICES.md ./",
      "COPY --from=build --chown=65532:65532 /data /data",
      "ENV PATH=/nodejs/bin DATA_DIR=/data BIND_ADDRESS=0.0.0.0",
      "USER 65532:65532",
      "EXPOSE 8787",
      'HEALTHCHECK --interval=1m --start-period=30s --start-interval=1s CMD ["node", "main.mjs", "health"]',
      'CMD ["main.mjs"]',
    ]);
  });

  it("se construit sans les réglages de la personne, ni les données d'un service lancé ici, ni l'historique", () => {
    expect(linesOf(".dockerignore")).toEqual([
      "*",
      "!public",
      "!scripts",
      "!src",
      "!package.json",
      "!pnpm-lock.yaml",
      "!pnpm-workspace.yaml",
      "!r2-lifecycle.json",
      "!LICENSE",
      "!THIRD_PARTY_NOTICES.md",
    ]);
  });
});

describe("compose.yaml", () => {
  const compose = linesOf("compose.yaml");
  const services = under(compose, "services");
  const [site, proxy] = [under(services, "site"), under(services, "proxy")];

  it("prend l'image que publie chaque mise en ligne, et elle seule", () => {
    // Une copie du projet qui n'en publie aucune construit la sienne sur place (docs/deploy.fr.md).
    const wanted = deployConfig.image === null ? "build: ." : `image: ${deployConfig.image}:\${SITE_VERSION:-latest}`;
    // Avec les deux, une version introuvable finirait par « open Dockerfile: no such file or directory ».
    expect(site.filter((line) => /^(?:image|build)\b/.test(line))).toEqual([wanted]);
  });

  it("n'ouvre le service qu'au proxy, et ne lui laisse joindre personne", () => {
    expect(under(compose, "networks")).toEqual(["inside:", "  internal: true", "outside:", "  enable_ipv6: true", "  ipam:", "    config:", "      - subnet: fdba:da6f:367c::/64"]);
    expect(site).toContain("networks: [inside]");
    expect(site.filter((line) => /^(?:ports|expose|network_mode|extra_hosts|links|dns)\b/.test(line))).toEqual([]);
    expect(proxy).toContain("networks: [inside, outside]");
  });

  it("n'écrit que dans le volume des données, et n'a aucun droit de plus que les siens", () => {
    expect(under(site, "volumes")).toEqual(["- data:/data"]);
    for (const line of ["read_only: true", "cap_drop: [ALL]", 'security_opt: ["no-new-privileges:true"]']) expect(site).toContain(line);
    expect([...site, ...proxy].filter((line) => /^(?:privileged|user|userns_mode|pid|ipc|devices|cap_add)\b/.test(line))).toEqual(["cap_add: [NET_BIND_SERVICE]"]);
  });

  it("compte les visiteurs par l'adresse que le proxy a vue, jamais par celle qu'ils se donnent", () => {
    expect(under(site, "environment")).toContain("ADDRESS_HEADER: X-Forwarded-For");
    // Caddy remplace cet en-tête ; une ligne « trusted_proxies » lui ferait croire celui du visiteur.
    expect(proxy.join("\n")).not.toMatch(/trusted_proxies|header_up/);
  });

  it("donne au proxy une image nommée par son empreinte, et une configuration qui n'écrit rien d'une visite", () => {
    expect(proxy[0]).toMatch(/^image: caddy:\d+\.\d+\.\d+-alpine@sha256:[0-9a-f]{64}$/);
    expect(proxy).toContain("cap_drop: [ALL]");
    expect(under(proxy, "command")).toEqual([
      "- sh",
      "- -c",
      "- |",
      "  exec caddy run --adapter caddyfile --config - << 'CADDYFILE'",
      "  {",
      "  \tadmin off",
      "  \tpersist_config off",
      "  \tlog {",
      "  \t\texclude http",
      "  \t}",
      "  }",
      "  ${SITE_DOMAIN} {",
      "  \t@elsewhere {",
      "  \t\tpath /api/new/*",
      "  \t\tnot remote_ip ${CREATION_FROM:-0.0.0.0/0 ::/0}",
      "  \t}",
      "  \trespond @elsewhere 403",
      "  \treverse_proxy site:8787 {",
      "  \t\tlb_try_duration 15s",
      "  \t}",
      "  }",
      "  CADDYFILE",
    ]);
  });
});
