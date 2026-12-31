/** Les commandes de bout en bout, avec un serveur en mémoire, un terminal de papier et un vrai dossier. */
import { execFileSync } from "node:child_process";
import { chmodSync, constants, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { NodeFiles } from "../../../src/cli/adapters/node-files";
import type { Tools } from "../../../src/cli/commands/command";
import { EXIT } from "../../../src/cli/exit";
import { ApiError } from "../../../src/client/core/http";
import { createSecret } from "../../../src/client/features/create/usecases/create-secret";
import { parseLinkFragment } from "../../../src/crypto";
import { cliConfig, projectConfig } from "../../../src/project/config";
import { nextUtcDay } from "../../../src/shared/day";
import { SITE, type Situation, texts, typeOn } from "../support/command-line";
import { MemoryRequestServer } from "../support/memory-requests";
import { MemorySecretServer } from "../support/memory-server";

let folder: string;
let server: MemorySecretServer;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "outil-"));
  server = new MemorySecretServer();
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const type = (args: string[], situation?: Situation) => typeOn({ secrets: server, requests: new MemoryRequestServer(server) }, args, situation);

const send = async (text: string, passphrase: string | null = null) =>
  createSecret(server, { kind: "text", text }, { origin: SITE, archiveName: String, ttlSeconds: 3600, passphrase });

const sendFiles = async (...files: File[]) =>
  createSecret(server, { kind: "files", files }, { origin: SITE, archiveName: () => "fichiers.zip", ttlSeconds: 3600, passphrase: null });
const sendFile = (content: string, name: string) => sendFiles(new File([content], name));

/** Ce que répond le système quand l'outil change les droits d'un fichier ouvert. `path` : n'importe quel fichier. */
async function chmodOn(path: string) {
  const handle = await open(path);
  onTestFinished(() => handle.close());
  return vi.spyOn(Object.getPrototypeOf(handle) as typeof handle, "chmod");
}

/** Le secret attend toujours : rien n'a été ouvert. */
const stillWaits = async (link: string) => (await server.status(parseLinkFragment(new URL(link).hash)?.id ?? "")).state === "sealed";

describe("envoyer", () => {
  it("met le lien, seul, sur la sortie standard, et le lien de suivi à côté", async () => {
    const { exit, terminal, link, said } = await type(["send", "-e", "1h"], { piped: "hunter2\n" });
    expect(exit).toBe(EXIT.done);
    expect(terminal.output).toMatch(/^https:\/\/\S+\/#v1\.\S+\n$/);
    expect(said).toMatch(/\/#s1\.\S+$/);
    expect(said).not.toContain(link);
    expect([...server.secrets.values()][0]?.ttlSeconds).toBe(3600);
    expect((await type(["open", link])).terminal.output).toBe("hunter2");
  });

  it.each([
    ["un mot de passe suivi d'un retour à la ligne", "hunter2\r\n", "hunter2"],
    ["une ligne qui finit par des espaces", "hunter2  \n", "hunter2  "],
    ["une clé de plusieurs lignes, telle quelle", "BEGIN\nabc\nEND\n", "BEGIN\nabc\nEND\n"],
    ["un texte à la limite de taille", `${"x".repeat(projectConfig.limits.textMaxBytes)}\n`, "x".repeat(projectConfig.limits.textMaxBytes)],
  ])("envoie %s", async (_, piped, expected) => {
    const { link } = await type(["send"], { piped });
    expect((await type(["open", link])).terminal.output).toBe(expected);
  });

  it("demande le texte sans l'afficher quand rien n'arrive par un tube", async () => {
    const { link, terminal } = await type(["send"], { answers: ["saisi"] });
    expect(terminal.asked).toEqual([texts.send.ask]);
    expect(terminal.askedHidden).toEqual(terminal.asked);
    expect(terminal.noted.join()).toContain("5\u00a0characters");
    expect((await type(["open", link])).terminal.output).toBe("saisi");
  });

  it("refuse un secret donné en argument, sans le répéter, en disant quoi faire", async () => {
    for (const secret of ["hunter2", "x".repeat(5000), "a/b\\c d'é"]) {
      const { exit, terminal } = await type(["send", secret]);
      expect(exit).toBe(EXIT.usage);
      expect(terminal.shown).toBe(`${texts.send.noFile(1, 1)} ${texts.send.ifSecret}`);
      expect(terminal.output).toBe("");
    }
    expect(server.secrets.size).toBe(0);
  });

  it("devine une phrase de passe donnée en argument, où qu'elle soit, et ne la répète pas", async () => {
    const file = join(folder, "a.pdf");
    writeFileSync(file, "a");
    for (const args of [["-p", "hunter2", file], ["-p", file, "hunter2"], ["-p", "hunter2"], ["hunter2", "-p", file, folder]]) {
      const { exit, terminal } = await type(["send", ...args]);
      expect(exit, args.join(" ")).toBe(EXIT.usage);
      expect(terminal.shown).toContain(texts.passphrase.inArgument);
      expect(terminal.shown).not.toContain("hunter2");
    }
    expect(await type(["open", "-p", "hunter2", "lien"])).toMatchObject({ exit: EXIT.usage, said: texts.passphrase.inArgument });
    expect(server.secrets.size).toBe(0);
  });

  it("réunit plusieurs fichiers dans une archive, et dit laquelle", async () => {
    const paths = ["a.txt", "b.txt"].map((name) => join(folder, name));
    for (const path of paths) writeFileSync(path, `contenu de ${path}`);
    const { exit, terminal, link } = await type(["send", ...paths]);
    expect(exit).toBe(EXIT.done);
    const name = texts.site.create.composer.file.archiveName(2);
    expect(terminal.noted.join()).toContain(`"${name}"`);

    const received = join(folder, "reçu");
    mkdirSync(received);
    await type(["open", link, "-o", received]);
    expect(readdirSync(received)).toEqual([name]);
    const archive = readFileSync(join(received, name), "latin1");
    for (const path of paths) expect(archive).toContain(Buffer.from(`contenu de ${path}`).toString("latin1"));
  });

  it("nomme le fichier qu'elle n'a pas le droit de lire, avant que rien ne parte", async () => {
    const [readable, forbidden] = [join(folder, "a.txt"), join(folder, "cle.pem")];
    for (const path of [readable, forbidden]) writeFileSync(path, "a");
    chmodSync(forbidden, 0o000);
    const created = vi.spyOn(server, "startFile");
    expect(await type(["send", readable, forbidden])).toMatchObject({ exit: EXIT.file, said: `"${forbidden}" could not be read (EACCES).` });
    // Dans un dossier fermé, on ne sait même pas si c'est un fichier.
    const closed = join(folder, "ferme");
    mkdirSync(closed);
    chmodSync(closed, 0o000);
    const inside = join(closed, "cle.pem");
    const refused = await type(["send", readable, inside]);
    chmodSync(closed, 0o700);
    expect(refused).toMatchObject({ exit: EXIT.file, said: `"${inside}" could not be read (EACCES).` });
    expect(created).not.toHaveBeenCalled();
  });

  it("ne répète pas un nom que le système ne reconnaît pas : c'est peut-être un secret", async () => {
    const files = Object.assign(new NodeFiles(), { kind: () => Promise.reject(Object.assign(new Error("inconnu"), { code: "UNKNOWN" })) });
    const { exit, terminal } = await type(["send", "hunter2"], { files });
    expect(exit).toBe(EXIT.file);
    expect(terminal.shown).toBe("A file could not be read or written (UNKNOWN).");
  });

  it("lit les fichiers l'un après l'autre, et les referme : ouverts tous ensemble, des centaines dépasseraient ce que permet le système", async () => {
    const paths = Array.from({ length: 20 }, (_, index) => join(folder, `${index}.txt`));
    for (const path of paths) writeFileSync(path, "a");
    let [reading, most] = [0, 0];
    const files = new NodeFiles();
    const read = files.read.bind(files);
    files.read = async (path) => {
      most = Math.max(most, ++reading);
      return read(path).finally(() => reading--);
    };
    const openFiles = () => readdirSync("/dev/fd").length;
    const before = openFiles();
    expect((await type(["send", ...paths], { files })).exit).toBe(EXIT.done);
    expect(most).toBe(1);
    expect(openFiles()).toBeLessThan(before + paths.length);
  });

  it("refuse des fichiers trop lourds, seuls ou ensemble, ou trop nombreux", async () => {
    const path = join(folder, "a.txt");
    writeFileSync(path, "a");
    const { archiveMaxFiles, fileMaxBytes } = projectConfig.limits;
    const weighing = (bytes: number): Tools["files"] =>
      Object.assign(new NodeFiles(), { read: async () => Object.defineProperty(new File([], "a.txt"), "size", { value: bytes }) });
    const { problem } = texts.site.create;
    const about = { mode: "file", bytes: 0, fileName: "" } as const;
    const alone = await type(["send", path], { files: weighing(fileMaxBytes + 1) });
    expect(alone).toMatchObject({ exit: EXIT.refused, said: problem("file-too-large", about) });
    const together = await type(["send", path, path], { files: weighing(fileMaxBytes / 2) });
    expect(together.exit).toBe(EXIT.refused);
    // Deux moitiés, et ce que pèse l'archive elle-même.
    expect(together.said).toMatch(/^These files add up to 100\sMB, /);
    const many = await type(["send", ...Array.from({ length: archiveMaxFiles + 1 }, () => path)]);
    expect(many).toMatchObject({ exit: EXIT.refused, said: problem("too-many-files", about) });
    expect(server.secrets.size).toBe(0);
  });

  it.each([
    ["rien", "\n", EXIT.usage, "empty"],
    ["trop long", `${"x".repeat(projectConfig.limits.textMaxBytes)}yz`, EXIT.refused, texts.send.asFile],
    ["bien trop long", "é".repeat(projectConfig.limits.textMaxBytes), EXIT.refused, texts.send.asFile],
    ["ce qui n'est pas du texte", new Uint8Array([0x89, 0x50, 0xff, 0x00]), EXIT.usage, texts.send.asFile],
  ])("n'envoie pas %s", async (_, piped, expected, hint) => {
    const { exit, said } = await type(["send"], { piped });
    expect(exit).toBe(expected);
    expect(said).toContain(hint);
    expect(server.secrets.size).toBe(0);
  });

  it("n'envoie ni dossier, ni durée inconnue, ni secret à une adresse en clair", async () => {
    const file = join(folder, "a.txt");
    writeFileSync(file, "a");
    expect(await type(["send", file, folder])).toMatchObject({ exit: EXIT.usage, said: texts.send.folder(folder) });
    expect(await type(["send", "/dev/null"])).toMatchObject({ exit: EXIT.usage, said: texts.send.notRegular("/dev/null") });
    expect(await type(["send", "-e", "3h"], { piped: "a" })).toMatchObject({ exit: EXIT.usage, said: texts.badExpiry });
    expect(await type(["send", "--site", "http://pli.example"], { piped: "a" })).toMatchObject({ exit: EXIT.usage, said: texts.badSite });
    expect(server.secrets.size).toBe(0);
  });

  it("choisit l'instance : l'option, puis la variable, puis le site", async () => {
    const env = { site: "https://pli.exemple" };
    expect((await type(["send"], { piped: "a" })).connected).toEqual([SITE]);
    expect((await type(["send"], { piped: "a", env })).connected).toEqual(["https://pli.exemple"]);
    const chosen = await type(["send", "--site", "https://autre.exemple/"], { piped: "a", env });
    expect(chosen.connected).toEqual(["https://autre.exemple"]);
    expect(chosen.link).toMatch(/^https:\/\/autre\.exemple\/#/);
  });

  it("accuse la variable, et non le lien, quand c'est elle qui donne une mauvaise adresse, même vide", async () => {
    const { link } = await send("a");
    for (const site of ["", "pli.exemple"]) {
      for (const args of [["send"], ["status", link], ["open", link]]) {
        const { exit, said, connected } = await type(args, { piped: "a", env: { site } });
        expect({ exit, said, connected }, args.join(" ")).toEqual({
          exit: 2,
          said: "The address in the READONCE_SITE variable won't work. Give the site's full address, starting with https:// (http:// only for localhost), or remove the variable.",
          connected: [],
        });
      }
    }
  });

  it("ne donne aucun lien quand le fichier change pendant l'envoi", async () => {
    const path = join(folder, "journal.txt");
    writeFileSync(path, "avant");
    const startFile = server.startFile.bind(server);
    server.startFile = async (request) => {
      writeFileSync(path, "avant, puis après");
      return startFile(request);
    };
    expect(await type(["send", path])).toMatchObject({ exit: EXIT.file, said: texts.send.changed("journal.txt"), link: "" });
  });

  it("donne le lien de suivi d'un secret déposé dont le lien n'a pas pu sortir : « send … | une commande qui n'existe pas »", async () => {
    const { exit, said } = await type(["send"], { piped: "a", closed: true });
    const [followLink = ""] = /https:\/\/\S+\/#s1\.\S+/.exec(said) ?? [];
    expect({ exit, said }).toEqual({
      exit: 10,
      said: `A file could not be read or written (EPIPE).\nThe secret is stored, but its link could not be written. Erase it with readonce erase and this status link, then start again.\n${followLink}`,
    });
    expect(await type(["erase", followLink])).toMatchObject({ exit: EXIT.done });
  });

  it("dit pourquoi la création est refusée", async () => {
    server.offline = true;
    const { exit, said, terminal } = await type(["send"], { piped: "a" });
    expect(exit).toBe(EXIT.network);
    expect(said).toBe(texts.site.follow.problem("network"));
    expect(terminal.output).toBe("");
  });

  it("dit quand revenir à qui a trop créé, un secret comme une demande", async () => {
    const { ask, create } = texts.site;
    vi.spyOn(MemoryRequestServer.prototype, "create").mockImplementation(() => Promise.reject(new ApiError("line-limit", 429)));
    expect(await type(["request"])).toMatchObject({ exit: EXIT.refused, said: ask.creationProblem("line-limit") });
    for (const limit of ["rate-limited", "daily-limit", "line-limit"] as const) {
      server.createText = () => Promise.reject(new ApiError(limit, 429));
      expect(await type(["send"], { piped: "a" }), limit).toMatchObject({ exit: EXIT.refused, said: create.problem(limit, { mode: "text", bytes: 0, fileName: "" }) });
    }
  });

  it("n'accuse pas la connexion quand c'est le service qui ne va pas", async () => {
    for (const [code, problem, exit] of [["unavailable", "server", EXIT.network], ["throttled", "throttled", EXIT.refused], ["quota", "quota", EXIT.refused]] as const) {
      server.createText = () => Promise.reject(new ApiError(code, 503));
      expect(await type(["send"], { piped: "a" }), code).toMatchObject({ exit, said: texts.site.follow.problem(problem) });
    }
  });
});

describe("phrase de passe", () => {
  it("se tape deux fois, et recommence si les deux diffèrent", async () => {
    const { link, terminal } = await type(["send", "-p"], { piped: "a", answers: ["cheval agrafe", "cheval agraffe", "cheval agrafe", "cheval agrafe "] });
    expect(terminal.asked).toHaveLength(4);
    expect((await type(["open", link], { answers: ["cheval agrafe"] })).terminal.output).toBe("a");
  });

  it("ne s'affiche jamais quand on la tape, ni pour la choisir, ni pour la confirmer, ni pour ouvrir", async () => {
    const { choose, again, ask } = texts.passphrase;
    const { link, terminal } = await type(["send", "-p"], { piped: "a", answers: ["cheval agrafe", "cheval agrafe"] });
    expect(terminal.askedHidden).toEqual([choose, again]);
    expect((await type(["open", link], { answers: ["cheval agrafe"] })).terminal.askedHidden).toEqual([ask]);
  });

  it("laissée vide, elle est tirée au hasard, puis montrée", async () => {
    const { link, said } = await type(["send", "-p"], { piped: "a", answers: [" "] });
    const suggested = /: (\S+-\S+-\S+)\n/.exec(said)?.[1] ?? "";
    expect((await type(["open", link], { answers: [suggested] })).terminal.output).toBe("a");
  });

  it("vient de la variable d'un script, sans rien demander ; vide, elle est refusée", async () => {
    const env = { passphrase: "cheval agrafe" };
    const { link, terminal } = await type(["send"], { piped: "a", env });
    expect(terminal.asked).toEqual([]);
    // Restée dans le terminal, elle protège aussi les envois suivants : la personne doit le savoir.
    const told = "This secret is protected by the passphrase in the READONCE_PASSPHRASE variable. Give the passphrase over the phone, and don't send it with the link.";
    expect(terminal.noted).toContain(told);
    expect((await type(["send"], { piped: "a" })).terminal.noted).not.toContain(told);
    expect(parseLinkFragment(new URL(link).hash)?.hasPassphrase).toBe(true);
    expect((await type(["open", link], { env })).terminal.output).toBe("a");

    const before = server.secrets.size;
    expect(await type(["send"], { piped: "a", env: { passphrase: " " } })).toMatchObject({ exit: EXIT.passphrase, said: texts.passphrase.emptyVariable });
    expect(await type(["send", "-p"], { piped: "a" })).toMatchObject({ exit: EXIT.passphrase, said: texts.passphrase.nobody });
    expect(server.secrets.size).toBe(before);
  });

  it("donnée par une variable, elle ne part pas vers une instance que le script n'a pas choisie", async () => {
    const { link } = await send("a", "cheval agrafe");
    const env = { site: "https://pli.exemple" };
    const { exit, said, connected } = await type(["open", link], { env: { ...env, passphrase: "cheval agrafe" } });
    expect(exit).toBe(EXIT.usage);
    expect(said).toContain(texts.passphrase.elsewhere);
    expect(connected).toEqual([]);
    // Tapée par une personne qui a lu où mène le lien, elle part.
    expect((await type(["open", link], { env, answers: ["cheval agrafe"] })).terminal.output).toBe("a");
  });

  it("ne part pas non plus vers une adresse qui ressemble à la bonne : le nom entier compte, le port et le https aussi", async () => {
    const { link } = await send("a", "cheval agrafe");
    const { domain } = projectConfig;
    const lookalikes = [`https://www.${domain}`, `https://x${domain}`, `https://${domain}.pli.exemple`, `https://${domain}:8443`].map((address) => [address, SITE] as const);
    for (const [address, site] of [...lookalikes, ["http://localhost:8787", "https://localhost:8787"] as const]) {
      const { exit, said, connected } = await type(["open", link.replace(SITE, address)], { env: { site, passphrase: "cheval agrafe" } });
      expect({ exit, connected }, address).toEqual({ exit: EXIT.usage, connected: [] });
      expect(said).toContain(texts.passphrase.elsewhere);
    }
  });

  it("fausse, elle se redemande ; donnée par une variable, elle ne coûte qu'un essai", async () => {
    const { link } = await send("a", "cheval agrafe");
    const typed = await type(["open", link], { answers: ["", "faux", "cheval agrafe"] });
    expect(typed.terminal.output).toBe("a");
    expect(typed.said).toContain("4\u00a0attempts");

    const other = await send("a", "cheval agrafe");
    const { exit, said } = await type(["open", other.link], { env: { passphrase: "faux" } });
    expect(exit).toBe(EXIT.passphrase);
    expect(said).toContain("4\u00a0attempts");
    expect(await stillWaits(other.link)).toBe(true);
  });

  it("dit que le secret est effacé au dernier essai raté", async () => {
    const { link } = await send("a", "cheval agrafe");
    const { exit, said } = await type(["open", link], { answers: ["1", "2", "3", "4", "5", "cheval agrafe"] });
    expect(exit).toBe(EXIT.erased);
    expect(said).toContain(texts.site.open.end({ name: "gone", reason: "attempts" }).lead);
  });
});

describe("ouvrir un texte", () => {
  it("lit aussi le lien dans un tube, ou le demande", async () => {
    expect((await type(["open"], { piped: `${(await send("a")).link}\n` })).terminal.output).toBe("a");
    const { terminal } = await type(["open"], { answers: [(await send("b")).link] });
    expect(terminal.output).toBe("b");
    // Tant qu'il n'a pas servi, qui le lirait à l'écran ouvrirait le secret.
    expect(terminal.askedHidden).toEqual([texts.link.ask]);
    expect(await type(["open"])).toMatchObject({ exit: EXIT.usage, said: texts.link.missing });
  });

  it("ne l'ouvre qu'une fois, et le dit ensuite par son code", async () => {
    const { link } = await send("a");
    await type(["open", link]);
    const { exit, terminal, said } = await type(["open", link]);
    expect(exit).toBe(EXIT.used);
    expect(terminal.output).toBe("");
    expect(said).toContain(texts.site.open.end({ name: "gone", reason: "opened" }).body);
  });

  it("donne un code différent à chaque fin", async () => {
    const expired = await send("a");
    server.expire(parseLinkFragment(new URL(expired.link).hash)?.id ?? "");
    expect((await type(["open", expired.link])).exit).toBe(EXIT.expired);
    const taken = await send("a");
    await type(["erase", taken.followLink]);
    expect((await type(["open", taken.link])).exit).toBe(EXIT.erased);
    const { link } = await send("a");
    expect((await type(["open", link.slice(0, -1)])).exit).toBe(EXIT.damaged);
    server.offline = true;
    expect((await type(["open", link])).exit).toBe(EXIT.network);
  });

  it("refusé par Cloudflare, dit si le secret attendra encore à la réouverture", async () => {
    const reopening = nextUtcDay(Date.now());
    for (const [expiresAt, waits] of [[reopening, false], [reopening + 1, true]] as const) {
      const { link } = await send("a");
      for (const secret of server.secrets.values()) secret.expiresAt = expiresAt;
      server.open = () => Promise.reject(new ApiError("quota", 429));
      const { exit, said } = await type(["open", link]);
      expect(exit).toBe(EXIT.refused);
      expect(said.includes("still there"), said).toBe(waits);
    }
  });

  it("à l'écran, écrit en toutes lettres ce qui agirait sur le terminal ; dans un tube, le texte exact", async () => {
    const tricky = "mot\u001b]0;titre\u0007 de\r passe\u202e\u009b2J\tfin\r\nligne";
    const shown = await type(["open", (await send(tricky)).link], { showsResult: true });
    expect(shown.terminal.output).toBe("mot\\x1b]0;titre\\x07 de\\x0d passe\\u202e\\x9b2J\tfin\r\nligne\n");
    expect(shown.said).toContain(texts.open.controls);
    const piped = await type(["open", (await send(tricky)).link]);
    expect(piped.terminal.output).toBe(tricky);
    expect(piped.said).toBe("");
  });

  it("l'écrit dans un fichier que seule la personne peut lire, sans l'afficher", async () => {
    const path = join(folder, ".env");
    const { exit, terminal } = await type(["open", (await send("CLE=hunter2\nAUTRE=1\n")).link, "-o", path]);
    expect(exit).toBe(EXIT.done);
    expect(terminal.output).toBe(`${path}\n`);
    expect(readFileSync(path, "utf8")).toBe("CLE=hunter2\nAUTRE=1\n");
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it("n'ouvre rien s'il manque le nom du fichier où l'écrire", async () => {
    const { link } = await send("a");
    expect(await type(["open", link, "-o", folder])).toMatchObject({ exit: EXIT.usage, said: texts.open.nameNeeded });
    expect(await stillWaits(link)).toBe(true);
  });

  it("prévient quand le lien mène ailleurs que prévu", async () => {
    const { link } = await send("a");
    const { said, connected } = await type(["open", link], { env: { site: "https://pli.exemple" } });
    expect(said).toBe(texts.link.elsewhere(projectConfig.domain, "pli.exemple"));
    expect(connected).toEqual([SITE]);
  });
});

describe("ouvrir un fichier", () => {
  it("l'enregistre dans le dossier voulu, sous un nom qui n'en sort pas", async () => {
    const { exit, terminal, said } = await type(["open", (await sendFile("contenu", "../../évasion.txt")).link, "-o", folder]);
    expect(exit).toBe(EXIT.done);
    expect(readdirSync(folder)).toEqual(["_.._évasion.txt"]);
    expect(terminal.output).toBe(`${join(folder, "_.._évasion.txt")}\n`);
    expect(said).toBe(texts.open.renamed("../../évasion.txt"));
    expect(statSync(join(folder, "_.._évasion.txt")).mode & 0o777).toBe(0o600);
  });

  it("ne prend jamais une place dans un dossier, pas même celle d'un lien symbolique", async () => {
    writeFileSync(join(folder, "a.txt"), "avant");
    const elsewhere = join(folder, "ailleurs");
    mkdirSync(elsewhere);
    symlinkSync(join(elsewhere, "cible"), join(folder, "a (1).txt"));
    const { terminal } = await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", folder, "--force"]);
    expect(terminal.output).toBe(`${join(folder, "a (2).txt")}\n`);
    expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("avant");
    expect(readFileSync(join(folder, "a (2).txt"), "utf8")).toBe("reçu");
    expect(readdirSync(elsewhere)).toEqual([]);
  });

  it("ne remplace le fichier désigné qu'avec l'accord de la personne, demandé avant d'ouvrir", async () => {
    const path = join(folder, "a.txt");
    writeFileSync(path, "avant");
    const { link } = await sendFile("reçu", "b.txt");
    for (const answers of [[], [""], ["n"]]) {
      expect(await type(["open", link, "-o", path], { answers })).toMatchObject({ exit: EXIT.file, said: texts.open.taken(path) });
    }
    expect(readFileSync(path, "utf8")).toBe("avant");
    expect(await stillWaits(link)).toBe(true);

    expect((await type(["open", link, "-o", path], { answers: ["y"] })).exit).toBe(EXIT.done);
    expect(readFileSync(path, "utf8")).toBe("reçu");
    expect((await type(["open", (await sendFile("encore", "b.txt")).link, "-o", path, "-f"])).exit).toBe(EXIT.done);
    expect(readFileSync(path, "utf8")).toBe("encore");
  });

  it("retire aux autres comptes le fichier qu'il remplace, avant d'y écrire", async () => {
    const path = join(folder, ".env");
    writeFileSync(path, "avant");
    chmodSync(path, 0o666);
    const content = new Blob(["CLE=hunter2"]);
    const stream = content.stream.bind(content);
    const rights: number[] = [];
    content.stream = () => {
      rights.push(statSync(path).mode & 0o777);
      return stream();
    };
    expect(await new NodeFiles().save(path, content, true)).toBe(true);
    expect(rights).toEqual([0o600]);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readFileSync(path, "utf8")).toBe("CLE=hunter2");
  });

  it("n'ouvre rien si le système refuse de retirer aux autres le fichier à remplacer, et s'en passe s'il est déjà à elle seule", async () => {
    const path = join(folder, ".env");
    writeFileSync(path, "avant");
    chmodSync(path, 0o644);
    // Un partage en réseau, ou le bac à sable d'un agent : on y écrit, mais sans pouvoir changer les droits.
    (await chmodOn(path)).mockRejectedValue(Object.assign(new Error("refusé"), { code: "EPERM" }));
    const { link } = await sendFile("reçu", "a.txt");
    expect(await type(["open", link, "-o", path, "--force"])).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.shared(path) });
    expect([readFileSync(path, "utf8"), await stillWaits(link)]).toEqual(["avant", true]);
    chmodSync(path, 0o600);
    expect((await type(["open", link, "-o", path, "--force"])).exit).toBe(EXIT.done);
    expect(readFileSync(path, "utf8")).toBe("reçu");
  });

  it("prévient, une fois le secret enregistré, quand le disque ne garde pas les droits et que d'autres comptes le lisent", async () => {
    // Une clé USB, ou un disque de Windows ouvert depuis WSL : y changer les droits réussit toujours, sans effet.
    const replaced = join(folder, ".env");
    writeFileSync(replaced, "avant");
    chmodSync(replaced, 0o755);
    (await chmodOn(replaced)).mockResolvedValue(undefined);
    expect(await type(["open", (await send("reçu")).link, "-o", replaced, "--force"])).toMatchObject({ exit: EXIT.done, link: replaced, said: texts.open.exposed });
    expect(readFileSync(replaced, "utf8")).toBe("reçu");
    chmodSync(replaced, 0o600);
    expect(await type(["open", (await send("reçu")).link, "-o", replaced, "--force"])).toMatchObject({ exit: EXIT.done, said: "" });

    // Un nouveau fichier y prend aussi les droits que montre ce disque.
    const files = new NodeFiles();
    const save = files.save.bind(files);
    files.save = async (path, ...rest) => {
      const saved = await save(path, ...rest);
      chmodSync(path, 0o755);
      return saved;
    };
    expect(await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", folder], { files })).toMatchObject({ exit: EXIT.done, said: texts.open.exposed });
  });

  it("n'essaie pas de changer les droits sous Windows, où Node ne le sait pas, et n'en dit rien", async () => {
    const path = join(folder, ".env");
    writeFileSync(path, "avant");
    chmodSync(path, 0o666);
    const chmod = await chmodOn(path);
    const { geteuid } = process;
    onTestFinished(() => {
      Object.assign(process, { geteuid });
    });
    delete process.geteuid;
    expect(await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", path, "--force"])).toMatchObject({ exit: EXIT.done, said: "" });
    expect(readFileSync(path, "utf8")).toBe("reçu");
    expect(chmod).not.toHaveBeenCalled();
  });

  it("écrit dans un tube sans l'essayer d'abord : qui le lit prendrait l'essai pour la fin", async () => {
    const pipe = join(folder, "tube");
    execFileSync("/usr/bin/mkfifo", [pipe]);
    const reading = readFile(pipe, "utf8");
    expect(await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", pipe])).toMatchObject({ exit: EXIT.done, link: pipe });
    expect(await reading).toBe("reçu");
  });

  describe("là où un autre compte a mis un fichier ou un tube, dans lequel il lirait le secret", () => {
    /** Les deux, et ce que l'autre compte lit au bout du tube. Le test se fait passer pour un compte qui ne les a pas créés. */
    async function foreign() {
      const [file, pipe] = [join(folder, "fichier"), join(folder, "tube")];
      writeFileSync(file, "avant");
      execFileSync("/usr/bin/mkfifo", [pipe]);
      // Déjà ouvert : sinon, y écrire attendrait un lecteur.
      const reader = await open(pipe, constants.O_RDONLY | constants.O_NONBLOCK);
      onTestFinished(() => reader.close());
      vi.spyOn(process, "geteuid").mockReturnValue(statSync(file).uid + 1);
      return { file, pipe, piped: () => reader.readFile("utf8") };
    }

    it("n'ouvre rien, même avec --force ; un appareil du système, lui, convient", async () => {
      const { file, pipe, piped } = await foreign();
      for (const path of [file, pipe]) {
        const { link } = await sendFile("reçu", "a.txt");
        const { exit, said } = await type(["open", link, "-o", path, "--force"]);
        expect({ exit, waits: await stillWaits(link), piped: await piped() }, path).toEqual({ exit: EXIT.file, waits: true, piped: "" });
        expect(said).toBe(texts.open.noRoom.foreign(path));
      }
      expect(readFileSync(file, "utf8")).toBe("avant");
      expect((await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", "/dev/null"])).exit).toBe(EXIT.done);
    });

    it("se met à côté s'ils sont apparus une fois le secret ouvert", async () => {
      const { file, pipe, piped } = await foreign();
      // Au dernier regard, la place convenait encore.
      const files: Tools["files"] = Object.assign(new NodeFiles(), { noRoom: async () => null });
      for (const path of [file, pipe]) {
        const { exit, link } = await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", path, "--force"], { files });
        expect({ exit, link, piped: await piped() }).toEqual({ exit: EXIT.done, link: `${path} (1)`, piped: "" });
        expect(readFileSync(link, "utf8")).toBe("reçu");
      }
    });
  });

  it("n'ouvre rien si l'endroit ne convient pas", async () => {
    const { link } = await sendFile("reçu", "a.txt");
    const locked = join(folder, "fermé");
    mkdirSync(locked);
    chmodSync(locked, 0o500);
    const missing = join(folder, "absent");
    const tiny: Tools["files"] = Object.assign(new NodeFiles(), { noRoom: async () => "full" });
    expect(await type(["open", link, "-o", locked])).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.protected(locked) });
    expect(await type(["open", link, "-o", join(missing, "a.txt")])).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.missing(missing) });
    expect(await type(["open", link, "-o", `${missing}/`])).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.missing(`${missing}/`) });
    const file = join(folder, "fichier");
    writeFileSync(file, "a");
    for (const notFolder of [file, "/dev/null"]) {
      expect(await type(["open", link, "-o", `${notFolder}/a.txt`])).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.missing(notFolder) });
    }
    expect(await type(["open", link, "-o", folder], { files: tiny })).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.full(folder) });
    expect(await type(["open", link, "-o", "-"], { showsResult: true })).toMatchObject({ exit: EXIT.usage, said: texts.open.notOnScreen });
    expect(await stillWaits(link)).toBe(true);
    expect((await type(["open", link, "-o", "-"])).terminal.output).toBe("reçu");
  });

  it("essaie d'y écrire avant d'ouvrir, sans se fier aux droits affichés, et n'y laisse rien", async () => {
    const { link } = await sendFile("reçu", "a.txt");
    // Le droit d'écrire, mais pas celui d'entrer : comme un bac à sable d'agent, ce dossier dit oui, puis refuse.
    const deceptive = join(folder, "trompeur");
    mkdirSync(deceptive);
    chmodSync(deceptive, 0o200);
    const refused = await type(["open", link, "-o", deceptive]);
    chmodSync(deceptive, 0o700);
    expect(refused).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.protected(deceptive) });
    expect(await stillWaits(link)).toBe(true);
    await type(["open", link, "-o", deceptive]);
    expect(readdirSync(deceptive)).toEqual(["a.txt"]);
  });

  it.runIf(process.platform === "darwin")("accepte un dossier où l'on peut créer un fichier, mais pas en effacer", async () => {
    const { link } = await sendFile("reçu", "a.txt");
    execFileSync("/usr/bin/chflags", ["uappnd", folder]);
    const { exit } = await type(["open", link, "-o", folder]);
    execFileSync("/usr/bin/chflags", ["nouappnd", folder]);
    expect(exit).toBe(EXIT.done);
  });

  it("ne le dit reçu au serveur qu'une fois sur le disque, et demande une autre place si l'écriture échoue", async () => {
    const { link } = await sendFile("reçu", "a.txt");
    const id = parseLinkFragment(new URL(link).hash)?.id ?? "";
    const kept: number[] = [];
    const files = new NodeFiles();
    const save = files.save.bind(files);
    let failures = 1;
    files.save = async (...args) => {
      kept.push(server.secrets.get(id)?.ciphertext.length ?? 0);
      if (failures-- > 0) throw Object.assign(new Error("plus de place"), { code: "ENOSPC" });
      return save(...args);
    };
    const { exit, terminal } = await type(["open", link, "-o", folder], { files, answers: [folder] });
    expect(exit).toBe(EXIT.done);
    expect(terminal.asked.join()).toContain("ENOSPC");
    expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("reçu");
    // À chaque écriture, le serveur avait encore sa copie ; il ne l'a plus ensuite.
    expect(Math.min(...kept)).toBeGreaterThan(0);
    expect(server.secrets.get(id)?.ciphertext).toHaveLength(0);
  });

  it("ne le dit reçu qu'une fois vraiment sur le disque : en mémoire seulement, une coupure de courant l'emporterait", async () => {
    const { link } = await sendFile("reçu", "a.txt");
    const probe = await open(folder);
    const sync = vi.spyOn(Object.getPrototypeOf(probe) as typeof probe, "sync");
    await probe.close();
    const received = vi.spyOn(server, "received");
    expect((await type(["open", link, "-o", folder])).exit).toBe(EXIT.done);
    expect(sync).toHaveBeenCalledBefore(received);
  });

  it("le dit perdu, et non reçu, quand la sortie standard qui devait le prendre casse et que personne n'est là", async () => {
    const received = vi.spyOn(server, "received");
    const { exit, said } = await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", "-"], { closed: true });
    expect({ exit, said }).toEqual({
      exit: EXIT.file,
      said: "The secret could not be written to standard output (EPIPE).\nThe secret had already been opened, and it is lost. Ask the person to send it to you again.",
    });
    expect(received).not.toHaveBeenCalled();
  });

  it("demande où enregistrer ce que la sortie standard refuse, si quelqu'un est là : « open … | une commande qui n'existe pas »", async () => {
    const { risky } = texts.site.open.file;
    for (const { args, name, before } of [
      { args: [(await send("reçu")).link], name: "secret.txt", before: "" },
      { args: [(await sendFile("reçu", "a.txt")).link, "-o", "-"], name: "a.txt", before: "" },
      // Ce qu'il faut savoir d'un fichier enregistré se dit là aussi.
      { args: [(await sendFile("reçu", ".notes")).link, "-o", "-"], name: "notes", before: `Its original name: ".notes".\n` },
      { args: [(await sendFile("reçu", "facture.command")).link, "-o", "-"], name: "facture.command", before: `${risky}\n` },
    ]) {
      const { exit, terminal, said } = await type(["open", ...args], { closed: true, answers: [folder] });
      const path = join(folder, name);
      expect(terminal.asked).toEqual(["The secret could not be written to standard output (EPIPE). Which folder should it be saved in?"]);
      expect({ exit, said }).toEqual({ exit: 10, said: `${before}The secret was saved in "${path}".` });
      expect(readFileSync(path, "utf8")).toBe("reçu");
    }
    for (const { ciphertext } of server.secrets.values()) expect(ciphertext).toHaveLength(0);
  });

  it("ne demande plus rien après Ctrl+C, qui ferme aussi le programme auquel la sortie était destinée", async () => {
    const { exit, terminal } = await type(["open", (await send("reçu")).link], { closed: true, answers: [folder], signal: AbortSignal.abort() });
    expect({ exit, asked: terminal.asked, saved: readdirSync(folder) }).toEqual({ exit: EXIT.interrupted, asked: [], saved: [] });
  });

  it("le garde sous un nom ordinaire quand le disque refuse celui d'origine, au lieu de le perdre", async () => {
    const files = new NodeFiles();
    const save = files.save.bind(files);
    // Le disque d'un Mac refuse les caractères qu'il ne connaît pas encore, comme un émoji trop récent.
    files.save = async (path, ...rest) => {
      if (path.includes("\u0378")) throw Object.assign(new Error("nom refusé"), { code: "EILSEQ" });
      return save(path, ...rest);
    };
    const { exit, terminal, said } = await type(["open", (await sendFile("reçu", "plage \u0378.jpg")).link, "-o", folder], { files });
    expect(exit).toBe(EXIT.done);
    expect(terminal.output).toBe(`${join(folder, "secret.jpg")}\n`);
    expect(said).toBe(texts.open.renamed("plage \u0378.jpg"));

    const long = join(folder, "x".repeat(300));
    expect((await type(["open", (await send("a")).link, "-o", long])).terminal.output).toBe(`${join(folder, "secret")}\n`);
  });

  it("prend « ~ » pour le dossier de la personne, dans celui qu'elle tape", async () => {
    const { HOME } = process.env;
    onTestFinished(() => {
      process.env["HOME"] = HOME;
    });
    process.env["HOME"] = folder;
    const files = new NodeFiles();
    const save = files.save.bind(files);
    let failures = 1;
    files.save = async (...args) => {
      if (failures-- > 0) throw Object.assign(new Error("plus de place"), { code: "ENOSPC" });
      return save(...args);
    };
    const { link } = await sendFile("reçu", "a.txt");
    expect((await type(["open", link, "-o", folder], { files, answers: ["~"] })).exit).toBe(EXIT.done);
    expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("reçu");
  });

  it("ne laisse pas un fichier à moitié écrit, même au bout d'un lien symbolique, qui reste en place", async () => {
    const cut = new Blob();
    cut.stream = () =>
      new ReadableStream({
        start: (controller) => controller.enqueue(new TextEncoder().encode("début")),
        pull: (controller) => controller.error(new Error("plus de place")),
      });
    await expect(new NodeFiles().save(join(folder, "a.txt"), cut, false)).rejects.toThrow("plus de place");
    expect(readdirSync(folder)).toEqual([]);

    writeFileSync(join(folder, "cible"), "ancien");
    symlinkSync("cible", join(folder, "lien"));
    await expect(new NodeFiles().save(join(folder, "lien"), cut, true)).rejects.toThrow("plus de place");
    expect(readFileSync(join(folder, "lien"), "utf8")).toBe("");
  });

  it("dit que le secret est perdu quand il est ouvert mais ne peut pas être rendu", async () => {
    const files: Tools["files"] = Object.assign(new NodeFiles(), {
      save: async () => {
        throw Object.assign(new Error("refusé"), { code: "EPERM" });
      },
    });
    const { exit, said } = await type(["open", (await sendFile("reçu", "a.txt")).link, "-o", folder], { files });
    expect(exit).toBe(EXIT.file);
    expect(said).toBe(`${texts.open.notSaved("EPERM")}\n${texts.open.lost}`);
  });

  it("dit où est le fichier, et non qu'il est perdu, si personne ne lit plus la sortie", async () => {
    for (const { link } of [await sendFile("reçu", "a.txt"), await send("reçu")]) {
      const path = join(folder, "reçu");
      const { exit, said } = await type(["open", link, "-o", path], { closed: true });
      expect(exit).toBe(EXIT.file);
      expect(said).toBe(`${texts.fileProblem("EPIPE")}\n${texts.open.kept(path)}`);
      expect(readFileSync(path, "utf8")).toBe("reçu");
      rmSync(path);
    }
  });

  it("prévient d'un type de fichier qui peut être dangereux, même caché dans une archive", async () => {
    expect((await type(["open", (await sendFile("x", "facture.command")).link, "-o", folder])).said).toBe(texts.site.open.file.risky);
    const { link } = await sendFiles(new File(["x"], "a.txt"), new File(["x"], "facture.command"));
    expect((await type(["open", link, "-o", folder])).said).toBe(texts.site.open.file.riskyInside("command"));
    expect((await type(["open", (await sendFile("x", "factures.rar")).link, "-o", folder])).said).toBe(
      "It's not possible to see everything inside this compressed file. Only open it if you were expecting it.",
    );
  });
});

describe("serveur qui ment", () => {
  /** Il annonce une sorte de secret, puis en livre une autre : qui a fabriqué le lien peut aussi tenir le serveur. */
  const announce = (kind: "text" | "file") => {
    const status = server.status.bind(server);
    server.status = async (id) => ({ ...(await status(id)), state: "sealed", kind, size: null, expiresAt: Date.now() + 1000 });
  };

  it("ne fait pas passer un fichier pour un texte, qui irait tel quel à l'écran et agirait sur lui", async () => {
    const { link } = await sendFile("\u001b[2J\u001b]52;c;Y3VybA==\u0007", "a.txt");
    announce("text");
    const { exit, terminal } = await type(["open", link], { showsResult: true });
    expect(terminal.output).toBe("");
    expect(exit).toBe(EXIT.damaged);
  });

  it("ne fait pas passer un texte pour un fichier, qui s'écrirait sous un nom que personne n'a choisi", async () => {
    const { link } = await send("a");
    announce("file");
    expect((await type(["open", link, "-o", folder])).exit).toBe(EXIT.damaged);
    expect(readdirSync(folder)).toEqual([]);
  });
});

describe("suivre", () => {
  it("répond d'un mot, par le lien de suivi comme par celui du secret, sans rien ouvrir", async () => {
    const { link, followLink } = await send("a");
    for (const known of [followLink, link]) expect(await type(["status", known])).toMatchObject({ exit: EXIT.done, link: "waiting", said: "" });
    expect((await type(["status"], { piped: followLink })).terminal.output).toBe("waiting\n");
    await type(["open", link]);
    expect(await type(["status", followLink])).toMatchObject({ exit: EXIT.done, link: "opened" });
  });

  it("efface un secret qui attend, et dit s'il est trop tard", async () => {
    const early = await send("a");
    expect((await type(["erase", early.followLink])).exit).toBe(EXIT.done);
    expect((await type(["status", early.followLink])).link).toBe("withdrawn");
    const late = await send("a");
    await type(["open", late.link]);
    const { exit, said } = await type(["erase", late.followLink]);
    expect(exit).toBe(EXIT.used);
    expect(said).toContain(texts.site.follow.end({ name: "gone", reason: "opened" }).lead);
  });

  it("dit aussi quand le lien mène ailleurs que prévu", async () => {
    const { followLink } = await send("a");
    for (const command of ["status", "erase"]) {
      const { said } = await type([command, followLink], { env: { site: "https://pli.exemple" } });
      expect(said, command).toBe(texts.link.elsewhere(projectConfig.domain, "pli.exemple"));
    }
  });
});

describe("commandes", () => {
  it("donne l'aide sur la sortie standard quand on la demande, à côté quand il manque une commande", async () => {
    expect((await type(["--help"])).terminal.output).toBe(`${texts.help}\n`);
    expect(await type([])).toMatchObject({ exit: EXIT.usage, link: "", said: texts.help });
    expect((await type(["-V"])).terminal.output).toBe(`${cliConfig.command} ${cliConfig.version}\n`);
  });

  it("ne répète pas une commande inconnue, et refuse une option d'une autre commande", async () => {
    const unknown = await type(["hunter2"]);
    expect(unknown.exit).toBe(EXIT.usage);
    expect(unknown.said).toContain("send, open, request, answer, status, erase");
    expect(unknown.said).not.toContain("hunter2");
    expect((await type(["open", "--expires", "1h"])).said).toContain("--expires");
    const extra = await type(["open", "hunter2", "b"]);
    expect(extra).toMatchObject({ exit: EXIT.usage, said: `${texts.tooMany(1)} ${texts.seeHelp}` });
  });

  it("s'arrête à Ctrl+C sans rien dire d'autre", async () => {
    const stopping = new AbortController();
    const files: Tools["files"] = Object.assign(new NodeFiles(), {
      kind: async () => {
        stopping.abort();
        throw new Error("en plein travail");
      },
    });
    expect(await type(["send", "a"], { files, signal: stopping.signal })).toMatchObject({ exit: EXIT.interrupted, said: texts.interrupted });
  });
});
