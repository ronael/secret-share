/**
 * Ce que la première mise en ligne règle avant les autres : les valeurs de l'instance d'origine
 * qu'une copie aurait gardées, le nom que Cloudflare exige du compte, et une adresse que personne
 * n'a encore le droit de demander au réseau d'ici.
 */
import { Resolver, resolve4, resolveNs } from "node:dns/promises";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { capture, readWranglerConfig, Refusal, SITE_FILE } from "../../scripts/cloudflare.mjs";
import { publishedAddress } from "../../scripts/new-address.mjs";
import { MARKS, originalValues } from "../../scripts/original.mjs";
import { ensureAccountName, SUGGESTED_NAME } from "../../scripts/workers-dev.mjs";
import { deployConfig, isPublished, projectConfig } from "../../src/project/config";

vi.mock("node:dns/promises");

beforeEach(() => void vi.spyOn(console, "log").mockReturnValue());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("valeurs de l'instance d'origine", () => {
  // Les marques, sans ce qui les cache à un remplacement dans tout le dépôt.
  const values = MARKS.map((mark) => mark.replace(/[[\]\\]/g, ""));
  const [repository = "", name, logo, domain, account, support = "", sponsor] = values;
  const files = {
    "src/project/config/instance.ts": `name: ${name}\n  // ${domain}\n   * ${domain}\ndomain: "coffre.example"\ncontact: "abuse@${domain}"\n${logo}\nsupportUrl: "https://${support}"`,
    "wrangler.jsonc": `"account_id": "${account}"`,
    ".github/FUNDING.yml": `# ${sponsor}\n${sponsor}`,
    ".github/ISSUE_TEMPLATE/config.yml": `# ${repository}\nurl: https://github.com/${repository}/security/advisories/new`,
    "compose.yaml": `# ${repository}\n    image: ghcr.io/${repository}:latest`,
    "src/project/comparison.ts": `https://github.com/${repository}/blob/main`,
    "docs/deploy.md": repository,
  };
  const kept = [
    ".github/FUNDING.yml:2",
    ".github/ISSUE_TEMPLATE/config.yml:2",
    "compose.yaml:2",
    ...(isPublished("compare") ? ["src/project/comparison.ts:1"] : []),
    "src/project/config/instance.ts:1",
    "src/project/config/instance.ts:5",
    "src/project/config/instance.ts:6",
    "src/project/config/instance.ts:7",
    "wrangler.jsonc:1",
  ];

  const folder = mkdtempSync(join(tmpdir(), "copie-"));
  const git = (...args: string[]) => capture("git", ["-C", folder, ...args]);
  beforeAll(() => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, file)), { recursive: true });
      writeFileSync(join(folder, file), text);
    }
    git("init", "--quiet");
    git("add", ".");
    git("remote", "add", "origin", "/un/disque");
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  /** Ce que ce dépôt a gardé de l'original, s'il est cloné de cette adresse. */
  function keptFrom(origin: string, githubRepo?: string): string[] {
    git("remote", "set-url", "origin", origin);
    return originalValues(folder, githubRepo);
  }

  it("sont nommées dans une copie qui les a gardées, sauf dans un commentaire ou la documentation", () => {
    expect(keptFrom("/un/disque", "exemple/coffre")).toEqual(kept);
    // Une copie qui oublie aussi ce réglage se reconnaît à l'adresse de son clone.
    expect(keptFrom("https://github.com/exemple/coffre.git", repository)).toEqual(kept);
  });

  it("sont chez elles dans le dépôt d'origine, d'où qu'il soit cloné", () => {
    for (const origin of [`https://github.com/${repository}`, `git@github.com:${repository}.git`, "/un/disque"]) {
      expect(keptFrom(origin, repository), origin).toEqual([]);
    }
  });

  // Une copie qui échoue ici a gardé le dépôt d'origine dans `deployConfig.githubRepo`.
  it.runIf(deployConfig.githubRepo === repository)("sont celles des réglages d'aujourd'hui", async () => {
    const { account_id: used } = await readWranglerConfig(SITE_FILE);
    // La page de soutien peut quitter les réglages : sa marque reste, pour les copies faites avant.
    const page = projectConfig.supportUrl?.replace("https://", "") ?? support;
    const sponsored = page.replace("buymeacoffee.com/", "buy_me_a_coffee: ");
    expect(values).toEqual([repository, JSON.stringify(projectConfig.name.display), `logo: "${projectConfig.logo}"`, projectConfig.domain, used, page, sponsored]);
  });
});

describe("nom workers.dev du compte", () => {
  const env = { CLOUDFLARE_ACCOUNT_ID: "compte", CLOUDFLARE_API_TOKEN: "jeton" };

  /** Répond comme Cloudflare, une réponse par demande ; rend les noms demandés, « ? » pour une lecture. */
  function cloudflare(...answers: (string | number)[]) {
    const asked: string[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      asked.push(init.method === "PUT" ? JSON.parse(String(init.body)).subdomain : "?");
      const answer = answers.shift();
      return Promise.resolve(Response.json(typeof answer === "string" ? { result: { subdomain: answer } } : { result: null, errors: [{ code: answer, message: "non" }] }));
    });
    return asked;
  }

  it("ne demande rien quand le compte a le sien, ni quand Cloudflare refuse de le dire", async () => {
    for (const answer of ["deja-la", 10000]) {
      const asked = cloudflare(answer);
      const question = vi.fn<() => Promise<string>>();
      await ensureAccountName(env, question);
      expect(asked).toEqual(["?"]);
      expect(question).not.toHaveBeenCalled();
    }
  });

  it("propose celui du domaine, et redemande tant qu'il est mal écrit ou déjà pris", async () => {
    const asked = cloudflare(10007, 10031, "mon-nom");
    const question = vi.fn<() => Promise<string>>().mockResolvedValueOnce("").mockResolvedValueOnce("mon nom").mockResolvedValueOnce("Mon-Nom");
    await ensureAccountName(env, question);
    expect(asked).toEqual(["?", SUGGESTED_NAME, "mon-nom"]);
    expect(question).toHaveBeenCalledTimes(3);
  });

  it("arrête tout avant le premier envoi si Cloudflare ne le réserve pas", async () => {
    cloudflare(10007, 10000);
    await expect(ensureAccountName(env, () => Promise.resolve(""))).rejects.toBeInstanceOf(Refusal);
  });
});

describe("adresse toute neuve", () => {
  const failing = (code: string) => Object.assign(new Error(code), { code });

  /** Les serveurs de noms du domaine : ils répondent `answers`, dans l'ordre, à qui leur demande. */
  function zone(name: string, ...answers: (string | string[])[]) {
    vi.mocked(resolveNs).mockImplementation((asked) => (asked === name ? Promise.resolve(["abby.ns.cloudflare.com"]) : Promise.reject(failing("ENOTFOUND"))));
    vi.mocked(resolve4).mockResolvedValue(["192.0.2.53"] as never);
    vi.mocked(Resolver.prototype.resolve4).mockImplementation(() => {
      const answer = answers.shift() ?? "ETIMEOUT";
      return (typeof answer === "string" ? Promise.reject(failing(answer)) : Promise.resolve(answer)) as never;
    });
  }

  it("attend que le domaine la publie, sans jamais la demander au réseau d'ici", async () => {
    zone("exemple.fr", "ENOTFOUND", "ENODATA", ["192.0.2.1"]);
    await expect(publishedAddress("secrets.exemple.fr", 0)).resolves.toBe("192.0.2.1");
    expect(vi.mocked(Resolver.prototype.setServers).mock.calls).toEqual([[["192.0.2.53"]]]);
    expect([...vi.mocked(resolveNs).mock.calls, ...vi.mocked(resolve4).mock.calls].flat()).not.toContain("secrets.exemple.fr");
  });

  it("demande à ses propres serveurs quand elle est tout le domaine", async () => {
    zone("exemple.co.uk", ["192.0.2.1"]);
    await expect(publishedAddress("exemple.co.uk", 0)).resolves.toBe("192.0.2.1");
  });

  it("n'attend pas quand le réseau d'ici empêche de la demander", async () => {
    zone("exemple.fr", "ETIMEOUT", ["192.0.2.1"]);
    await expect(publishedAddress("exemple.fr", 0)).resolves.toBeNull();
  });
});
