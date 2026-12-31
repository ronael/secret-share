/** Demander un secret et répondre, d'un terminal à l'autre, avec le serveur en mémoire. */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXIT } from "../../../src/cli/exit";
import { ApiError } from "../../../src/client/core/http";
import { createSecret } from "../../../src/client/features/create/usecases/create-secret";
import { buildOwnerLink, parseLinkFragment, parseOwnerFragment } from "../../../src/crypto";
import { projectConfig } from "../../../src/project/config";
import { SITE, type Situation, texts, typeOn } from "../support/command-line";
import { MemoryRequestServer } from "../support/memory-requests";
import { MemorySecretServer } from "../support/memory-server";

let folder: string;
let secrets: MemorySecretServer;
let requests: MemoryRequestServer;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "outil-"));
  secrets = new MemorySecretServer();
  requests = new MemoryRequestServer(secrets);
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const type = (args: string[], situation?: Situation) => typeOn({ secrets, requests }, args, situation);

/** Les deux liens d'une demande, là où l'outil les écrit. */
const publicLinkIn = (written: string) => /https:\/\/\S+#d1\.\S+/.exec(written)?.[0] ?? "";
const privateLinkIn = (written: string) => /https:\/\/\S+#r1\.\S+/.exec(written)?.[0] ?? "";

async function ask() {
  const { link, said } = await type(["request"]);
  return { link, privateLink: privateLinkIn(said) };
}

const answer = (link: string, text: string) => type(["answer", link], { piped: text });

/** Quelqu'un répond à la demande en cours, au lien que montre le terminal, pendant cette pause-là. */
const answeredAt = (pause: number, text: string): Situation => ({
  meanwhile: (count, { said }) => (count === pause ? answer(publicLinkIn(said.join("\n")), text) : null),
});

const askEnd = (reason: "cancelled" | "expired" | "unknown") => texts.site.ask.end({ name: "gone", reason }).lead;

describe("demander un secret", () => {
  it("met le lien à envoyer, seul, sur la sortie standard, et le lien privé à côté", async () => {
    const { exit, terminal, said } = await type(["request"]);
    expect(exit).toBe(EXIT.done);
    expect(terminal.output).toMatch(/^https:\/\/\S+\/#d1\.\S+\n$/);
    expect(said).toBe(`${texts.request.privateLink}\n${privateLinkIn(said)}`);
  });

  it("donne le lien privé d'une demande dont le lien à envoyer n'a pas pu sortir", async () => {
    const { exit, said } = await type(["request"], { closed: true });
    expect({ exit, said }).toEqual({
      exit: 10,
      said: `A file could not be read or written (EPIPE).\nThe request was created, but its link could not be written. Cancel it with readonce erase and this private link, then start again.\n${privateLinkIn(said)}`,
    });
    expect((await type(["erase", privateLinkIn(said)])).exit).toBe(EXIT.done);
  });

  it("ouvre la réponse par le lien privé, une seule fois", async () => {
    const { link, privateLink } = await ask();
    const early = await type(["open", privateLink]);
    expect(early).toMatchObject({ exit: EXIT.unanswered, link: "" });
    expect(early.said).toContain("No answer yet");

    await answer(link, "hunter2\n");
    const { exit, terminal } = await type(["open"], { piped: privateLink });
    expect({ exit, output: terminal.output }).toEqual({ exit: EXIT.done, output: "hunter2" });
    // Le service ne sait pas qui a répondu, et le dit comme sur la page.
    expect(terminal.noted.join()).toContain(texts.site.open.answerHelp.intro);
    const again = await type(["open", privateLink]);
    expect(again.exit).toBe(EXIT.used);
    // Personne ne lui a envoyé de lien : c'est sa réponse qui est déjà ouverte.
    expect(again.said).toContain("Answer already opened.");
    expect(again.said).not.toContain("sent it to you");
  });

  it("dit pourquoi il n'y a plus de réponse à attendre, par un code différent à chaque fois", async () => {
    const cancelled = await ask();
    await type(["erase", cancelled.privateLink]);
    expect(await type(["open", cancelled.privateLink])).toMatchObject({ exit: EXIT.erased, said: expect.stringContaining(askEnd("cancelled")) });

    const expired = await ask();
    for (const id of requests.requests.keys()) requests.expire(id);
    expect(await type(["open", "--wait", expired.privateLink])).toMatchObject({ exit: EXIT.expired, said: expect.stringContaining(askEnd("expired")) });

    const forgotten = await ask();
    requests.requests.clear();
    expect(await type(["open", forgotten.privateLink])).toMatchObject({ exit: EXIT.damaged, said: expect.stringContaining(askEnd("unknown")) });
  });

  it("reconnaît un lien privé que le serveur refuse, ou une réponse illisible", async () => {
    const [ours, theirs] = [await ask(), await ask()];
    const [mine, other] = [ours, theirs].map(({ privateLink }) => parseOwnerFragment(new URL(privateLink).hash));
    if (!mine || !other) throw new Error("Deux liens privés attendus");
    // La clé d'une demande, l'identifiant d'une autre.
    const mixed = buildOwnerLink(SITE, { id: other.id, ownerKey: mine.ownerKey });
    for (const command of ["open", "erase"]) {
      expect(await type([command, mixed])).toMatchObject({ exit: EXIT.damaged, said: texts.site.ask.problem("refused") });
    }
    for (const request of requests.requests.values()) request.answer = "AAAA";
    const unreadable = texts.site.ask.end({ name: "unreadable" }).lead;
    expect(await type(["open", ours.privateLink])).toMatchObject({ exit: EXIT.damaged, said: expect.stringContaining(unreadable) });
  });
});

describe("un serveur plus récent que l'outil", () => {
  it("peut ajouter à ses réponses de quoi retrouver une demande : l'outil n'en tient pas compte", async () => {
    const added = { passkey: "AAAA", passphrase: true, later: "AAAA" } as const;
    const { collect, status } = MemoryRequestServer.prototype;
    requests.status = async (id) => ({ ...(await status.call(requests, id)), ...added });
    requests.collect = async (id, token) => ({ ...(await collect.call(requests, id, token)), ...added });
    const { link, privateLink } = await ask();
    for (const given of [link, privateLink]) expect((await type(["status", given])).link).toBe("waiting");
    expect((await type(["open", privateLink])).exit).toBe(EXIT.unanswered);
    expect((await answer(link, "hunter2")).exit).toBe(EXIT.done);
    expect(await type(["open", privateLink])).toMatchObject({ exit: EXIT.done, link: "hunter2" });
  });
});

describe("attendre la réponse", () => {
  it("garde la sortie standard pour le secret, et montre tout de suite le lien à envoyer", async () => {
    const { exit, terminal, said } = await type(["request", "--wait"], answeredAt(3, "hunter2"));
    expect({ exit, output: terminal.output }).toEqual({ exit: EXIT.done, output: "hunter2" });
    expect(said).toBe(`${texts.request.link}\n${publicLinkIn(said)}\n${texts.request.waitingHere}`);
    // Le lien privé n'est encore nulle part : le terminal fermé, plus rien n'ouvrirait la réponse.
    expect(said).toContain("If you close the window, the answer will be lost.");
    // Qui lit cet écran pendant l'attente ouvrirait la réponse avant la personne.
    expect(privateLinkIn(terminal.shown)).toBe("");
  });

  it("écrit le secret dans un fichier que seule la personne peut lire, et ne l'affiche nulle part", async () => {
    const path = join(folder, "stripe.key");
    const { exit, terminal } = await type(["request", "-w", "-o", path], { ...answeredAt(1, "p@ss-hunter2-w*rd"), showsResult: true });
    expect({ exit, output: terminal.output }).toEqual({ exit: EXIT.done, output: `${path}\n` });
    expect(readFileSync(path, "utf8")).toBe("p@ss-hunter2-w*rd");
    expect(statSync(path).mode & 0o777).toBe(0o600);
    // Pas même son début ou sa fin, qu'on montrerait « pour vérifier ».
    expect(terminal.shown).not.toMatch(/p@ss|w\*rd/);
    expect(privateLinkIn(terminal.shown)).toBe("");
  });

  it("n'écrase pas ce qui apparaît à cet endroit pendant l'attente, et n'écrit pas au bout d'un lien symbolique", async () => {
    const elsewhere = join(folder, "ailleurs");
    const appearing: [string, (path: string) => void][] = [
      ["fichier", (path) => writeFileSync(path, "avant")],
      ["lien", (path) => symlinkSync(elsewhere, path)],
    ];
    for (const [name, appears] of appearing) {
      const path = join(folder, name);
      const { exit, link } = await type(["request", "--wait", "-o", path], {
        meanwhile(_, { said }) {
          appears(path);
          return answer(publicLinkIn(said.join("\n")), "après");
        },
      });
      expect({ exit, link }, name).toEqual({ exit: EXIT.done, link: `${path} (1)` });
      expect(readFileSync(link, "utf8")).toBe("après");
    }
    expect(readFileSync(join(folder, "fichier"), "utf8")).toBe("avant");
    expect(existsSync(elsewhere)).toBe(false);
  });

  it("enregistre un fichier reçu sous son nom", async () => {
    const sent = join(folder, "accès.txt");
    writeFileSync(sent, "hunter2");
    const { exit, link } = await type(["request", "--wait", "-o", folder], {
      meanwhile: (_, { said }) => type(["answer", publicLinkIn(said.join("\n")), sent]),
    });
    expect({ exit, link }).toEqual({ exit: EXIT.done, link: join(folder, "accès (1).txt") });
  });

  it("interroge le serveur de moins en moins souvent : 5 s, puis une minute au plus", async () => {
    const { pauses } = await type(["request", "--wait"], answeredAt(30, "a"));
    expect(pauses).toHaveLength(30);
    expect(pauses.slice(0, 3)).toEqual([5000, 6250, 7812.5]);
    expect(pauses).toEqual(pauses.toSorted((a, b) => a - b));
    expect(pauses.at(-1)).toBe(60_000);
  });

  it("ralentit les jours où le serveur le conseille, dit jusqu'où, et reprend son rythme ensuite", async () => {
    const { pauses, said } = await type(["request", "--wait"], {
      async meanwhile(count, { said: written }) {
        requests.pauseSeconds = [undefined, 300, 3600, undefined, 300][Math.floor(count / 20)];
        if (count === 99) await answer(publicLinkIn(written.join("\n")), "a");
      },
    });
    expect([19, 39, 79, 98].map((pause) => pauses[pause])).toEqual([60_000, 300_000, 60_000, 300_000]);
    // Jamais plus d'un quart du temps déjà attendu, même quand le serveur permet une heure.
    const waited = pauses.slice(0, 40).reduce((sum, pause) => sum + pause, 0);
    expect(pauses[40]).toBe(5000 + waited / 4);
    expect(Math.max(...pauses)).toBeLessThanOrEqual(3_600_000);
    const [fiveMinutes, hour] = [texts.request.slower(300), texts.request.slower(3600)];
    expect(said.split("\n").filter((line) => line.startsWith("The service is very busy"))).toEqual([fiveMinutes, hour]);
  });

  it("ne fait pas payer une coupure d'une longue pause de plus, un jour chargé", async () => {
    requests.pauseSeconds = 3600;
    const { pauses } = await type(["request", "--wait"], {
      async meanwhile(count, { said: written }) {
        requests.offline = count === 60;
        if (count === 62) await answer(publicLinkIn(written.join("\n")), "a");
      },
    });
    // La question qui suit la soixantième pause se perd : la suivante vient vite, puis le conseil du serveur revient.
    expect(pauses.slice(58)).toEqual([3_600_000, 3_600_000, 60_000, 3_600_000]);
  });

  it("n'attend pas au-delà de la fin de la demande, et dit combien de temps au juste", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const create = requests.create.bind(requests);
    requests.create = async (request) => ({ ...(await create(request)), expiresAt: Date.now() + 600_500 });
    requests.pauseSeconds = 3600;
    const { pauses, said } = await type(["request", "--wait"], answeredAt(40, "a"));
    vi.useRealTimers();
    expect(Math.max(...pauses)).toBe(600_500);
    expect(said).toContain("The answer may take up to 11\u00a0minutes to show up here.");
  });

  it("survit à une panne du réseau, et la dit une fois", async () => {
    const { exit, terminal, said } = await type(["request", "--wait"], {
      async meanwhile(count, { said: written }) {
        requests.offline = count >= 2 && count < 5;
        if (count === 6) await answer(publicLinkIn(written.join("\n")), "hunter2");
      },
    });
    expect({ exit, output: terminal.output }).toEqual({ exit: EXIT.done, output: "hunter2" });
    expect(said.split(texts.server.waiting)).toHaveLength(2);
  });

  it("s'arrête une fois la demande expirée, même si le serveur ne répond plus pour le dire", async () => {
    const down: Situation = {
      meanwhile: (count) => {
        requests.offline = true;
        for (const request of requests.requests.values()) request.expiresAt = 0;
        if (count > 3) throw new Error("attend toujours");
      },
    };
    const create = requests.create.bind(requests);
    requests.create = async (request) => ({ ...(await create(request)), expiresAt: Date.now() - 1 });
    const { exit, said } = await type(["request", "--wait"], down);
    expect(exit).toBe(EXIT.network);
    // Quelqu'un a pu répondre pendant la panne : le lien privé le dira.
    expect(said).toContain(texts.request.resume);

    requests.offline = false;
    expect((await type(["open", "--wait", privateLinkIn(said)], down)).exit).toBe(EXIT.network);
  });

  it("interrompue, donne le lien privé, qui reprend l'attente", async () => {
    const stopping = new AbortController();
    const stopped = await type(["request", "--wait"], { signal: stopping.signal, meanwhile: (count) => count === 2 && stopping.abort() });
    const link = publicLinkIn(stopped.said);
    const privateLink = privateLinkIn(stopped.said);
    expect(stopped).toMatchObject({ exit: EXIT.interrupted, link: "" });
    expect(stopped.said).toMatch(new RegExp(`${texts.interrupted}\n${texts.request.resume}\n${privateLink}$`));

    const resumed = await type(["open", "--wait", privateLink], { meanwhile: (count) => count === 2 && answer(link, "hunter2") });
    expect(resumed).toMatchObject({ exit: EXIT.done, link: "hunter2", said: texts.request.waiting });
    // La réponse est là : plus rien à attendre.
    expect(await type(["open", "--wait", privateLink])).toMatchObject({ exit: EXIT.used, pauses: [] });
  });

  it("interrompue pendant une question au serveur, ne le croit pas en panne", async () => {
    const stopping = new AbortController();
    const { exit, said } = await type(["request", "--wait"], {
      signal: stopping.signal,
      meanwhile() {
        requests.collect = async () => {
          stopping.abort();
          throw new ApiError("network", 0);
        };
      },
    });
    expect(exit).toBe(EXIT.interrupted);
    expect(said).toContain(texts.interrupted);
    expect(said).not.toContain(texts.server.waiting);
  });

  it("n'ouvre pas une réponse qui n'irait pas à l'endroit donné, et dit comment la retrouver", async () => {
    // Un texte n'a pas de nom : il en faut un.
    const { exit, said, terminal } = await type(["request", "--wait", "-o", folder], answeredAt(1, "hunter2"));
    expect({ exit, output: terminal.output, files: readdirSync(folder) }).toEqual({ exit: EXIT.usage, output: "", files: [] });
    expect(said).toContain(`${texts.open.nameNeeded}\n${texts.request.resume}\n`);
    expect((await type(["open", privateLinkIn(said)])).terminal.output).toBe("hunter2");
  });

  it("ne donne pas le lien privé d'une demande qui n'a plus de réponse", async () => {
    const { exit, said } = await type(["request", "--wait"], {
      meanwhile: () => {
        for (const id of requests.requests.keys()) requests.expire(id);
      },
    });
    expect(exit).toBe(EXIT.expired);
    expect(said).toContain(askEnd("expired"));
    expect(privateLinkIn(said)).toBe("");
  });

  it("regarde l'endroit où écrire avant de créer la demande", async () => {
    const path = join(folder, ".env");
    writeFileSync(path, "avant");
    expect(await type(["request", "-w", "-o", path])).toMatchObject({ exit: EXIT.file, said: texts.open.taken(path) });
    expect(await type(["request", "-w", "-o", path], { answers: ["non"] })).toMatchObject({ exit: EXIT.file });
    const missing = join(folder, "absent");
    expect(await type(["request", "-w", "-o", join(missing, "a")])).toMatchObject({ exit: EXIT.file, said: texts.open.noRoom.missing(missing) });
    // Ailleurs qu'avec --wait, ces options n'enregistreraient rien.
    for (const options of [["-o", path], ["-f"]]) expect(await type(["request", ...options])).toMatchObject({ exit: EXIT.usage, said: texts.request.onlyWaiting });
    expect(requests.requests.size).toBe(0);
    // Reprise, l'attente le regarde aussi d'abord.
    const { privateLink } = await ask();
    expect(await type(["open", "-w", "-o", path, privateLink])).toMatchObject({ exit: EXIT.file, said: texts.open.taken(path), pauses: [] });

    // Demandé une seule fois, avant d'attendre.
    const agreed = await type(["request", "-w", "-o", path], { ...answeredAt(1, "après"), answers: ["oui"] });
    expect(agreed.terminal.asked).toEqual([texts.open.askReplace(path)]);
    expect(readFileSync(path, "utf8")).toBe("après");
  });

  it("ne crée rien si le serveur ne répond pas, et ne prétend pas le contraire", async () => {
    requests.offline = true;
    for (const args of [["request"], ["request", "--wait"]]) {
      const { exit, said, link } = await type(args);
      expect({ exit, said, link }).toEqual({ exit: EXIT.network, said: texts.site.follow.problem("network"), link: "" });
    }
  });
});

describe("répondre", () => {
  it("dit que c'est parti, et donne de quoi suivre le secret", async () => {
    const { link, privateLink } = await ask();
    const { exit, terminal, said } = await answer(link, "hunter2\n");
    expect(exit).toBe(EXIT.done);
    expect(terminal.output).toMatch(/^https:\/\/\S+\/#s1\.\S+\n$/);
    const { title, body } = texts.site.answer.caution;
    expect(said).toBe([`${title} ${body}`, texts.answer.delivered, texts.send.follow].join("\n"));
    expect((await type(["status", terminal.output])).link).toBe("waiting");
    await type(["open", privateLink]);
    expect((await type(["status", terminal.output])).link).toBe("opened");
  });

  it("donne le lien de suivi à côté si la sortie standard n'en veut pas", async () => {
    const { link } = await ask();
    const { exit, said } = await type(["answer", link], { piped: "hunter2", closed: true });
    expect(exit).toBe(EXIT.file);
    expect(said).toMatch(/Your answer was sent\.[^]*\nA file could not be read or written \(EPIPE\)\.\nhttps:\/\/\S+\/#s1\.\S+$/);
  });

  it("donne aussi le lien de suivi quand on ne sait pas si la réponse est arrivée", async () => {
    const { link, privateLink } = await ask();
    const deliver = requests.answer.bind(requests);
    // Arrivée, mais la confirmation s'est perdue.
    requests.answer = async (...given) => {
      await deliver(...given);
      throw new ApiError("network", 0);
    };
    const { exit, said, link: output } = await answer(link, "hunter2");
    expect({ exit, output }).toEqual({ exit: EXIT.network, output: "" });
    expect(said).toMatch(/Your answer may not have arrived\.[^\n]*\nStatus link, to keep to yourself\.[^\n]*\nhttps:\/\/\S+\/#s1\.\S+$/);
    const [followLink = ""] = /https:\/\/\S+\/#s1\.\S+/.exec(said) ?? [];
    expect((await type(["status", followLink])).link).toBe("waiting");
    expect((await type(["open", privateLink])).link).toBe("hunter2");
    expect((await type(["status", followLink])).link).toBe("opened");
  });

  it("lit le secret dans un tube, jamais le lien", async () => {
    const { link, privateLink } = await ask();
    const { exit, terminal } = await type(["answer"], { piped: "hunter2", answers: [link] });
    expect({ exit, asked: terminal.asked }).toEqual({ exit: EXIT.done, asked: [texts.link.ask] });
    expect(terminal.askedHidden).toEqual(terminal.asked);
    expect((await type(["open", privateLink])).link).toBe("hunter2");
    // Personne pour le donner.
    expect(await type(["answer"], { piped: link })).toMatchObject({ exit: EXIT.usage, said: texts.link.missing });
  });

  it("demande le secret sans l'afficher, une fois la mise en garde lue", async () => {
    const { link, privateLink } = await ask();
    const { exit, terminal } = await type(["answer", link], { answers: ["hunter2"] });
    expect({ exit, asked: terminal.asked }).toEqual({ exit: EXIT.done, asked: [texts.send.ask] });
    expect(terminal.askedHidden).toEqual(terminal.asked);
    expect((await type(["open", privateLink])).link).toBe("hunter2");
  });

  it("dit d'abord que le lien mène ailleurs que prévu, avant d'y envoyer quoi que ce soit", async () => {
    const { link } = await ask();
    // Le serveur ne répond pas : ce qui se lit avant sa panne a été dit sans l'attendre.
    requests.offline = true;
    const { said } = await type(["answer", link], { piped: "hunter2", env: { site: "https://pli.exemple" } });
    expect(said).toBe(`${texts.link.elsewhere(projectConfig.domain, "pli.exemple")}\n${texts.site.follow.problem("network")}`);
  });

  it("envoie des fichiers, comme « send »", async () => {
    const paths = ["a.txt", "b.txt"].map((name) => join(folder, name));
    for (const path of paths) writeFileSync(path, "contenu");
    const { link, privateLink } = await ask();
    expect((await type(["answer", link, ...paths])).exit).toBe(EXIT.done);
    const name = texts.site.create.composer.file.archiveName(2);
    expect((await type(["open", privateLink, "-o", folder])).link).toBe(join(folder, name));
  });

  it("n'ajoute pas de phrase de passe, même si une variable en donne une", async () => {
    const { link, privateLink } = await ask();
    await type(["answer", link], { piped: "hunter2", env: { passphrase: "un secret de famille" } });
    expect(await type(["open", privateLink])).toMatchObject({ exit: EXIT.done, link: "hunter2" });
  });

  it("refuse un secret à la place du lien, sans le répéter", async () => {
    const { link } = await ask();
    for (const args of [["hunter2"], ["hunter2", link], [link, "hunter2"]]) {
      const { exit, terminal } = await type(["answer", ...args]);
      expect(exit, args.join(" ")).toBe(EXIT.usage);
      expect(terminal.shown).toContain(texts.send.ifSecret);
      expect(terminal.shown).not.toContain("hunter2");
    }
    expect(secrets.secrets.size).toBe(0);
  });

  it("n'envoie rien à une demande close, et dit pourquoi", async () => {
    const [answered, cancelled, expired] = [await ask(), await ask(), await ask()];
    await answer(answered.link, "a");
    await type(["erase", cancelled.privateLink]);
    requests.expire([...requests.requests.keys()][2] ?? "");
    const closed = (reason: "answered" | "cancelled" | "expired" | "unknown") => texts.site.answer.end({ name: "closed", reason, lost: false }).lead;
    const before = secrets.secrets.size;
    expect(await answer(answered.link, "b")).toMatchObject({ exit: EXIT.used, said: expect.stringContaining(closed("answered")) });
    expect(await answer(cancelled.link, "b")).toMatchObject({ exit: EXIT.erased, said: expect.stringContaining(closed("cancelled")) });
    expect(await answer(expired.link, "b")).toMatchObject({ exit: EXIT.expired, said: expect.stringContaining(closed("expired")) });
    requests.requests.clear();
    expect(await answer(answered.link, "b")).toMatchObject({ exit: EXIT.damaged, said: expect.stringContaining(closed("unknown")) });
    expect(secrets.secrets.size).toBe(before);
  });

  it("n'envoie rien si le serveur présente la clé de quelqu'un d'autre", async () => {
    const [ours, theirs] = [await ask(), await ask()];
    const [first, second] = [...requests.requests.values()];
    if (first === undefined || second === undefined) throw new Error("Deux demandes attendues");
    first.invitation = second.invitation;
    const { exit, said } = await answer(ours.link, "hunter2");
    expect({ exit, sent: secrets.secrets.size }).toEqual({ exit: EXIT.damaged, sent: 0 });
    expect(said).toContain(texts.site.answer.end({ name: "unsafe" }).lead);
    expect((await answer(theirs.link, "hunter2")).exit).toBe(EXIT.done);
  });

  it("efface ce qu'il vient de déposer si quelqu'un d'autre a répondu entre-temps", async () => {
    const { link, privateLink } = await ask();
    let first = true;
    const deposit = secrets.createText.bind(secrets);
    secrets.createText = async (request) => {
      const created = await deposit(request);
      if (first) {
        first = false;
        await answer(link, "avant");
      }
      return created;
    };
    const { exit, said, link: follow } = await answer(link, "après");
    expect({ exit, follow }).toEqual({ exit: EXIT.used, follow: "" });
    expect(said).toContain("Your secret wasn't delivered");
    expect([...secrets.secrets.values()].map(({ goneReason }) => goneReason)).toEqual(["withdrawn", null]);
    expect((await type(["open", privateLink])).link).toBe("avant");
  });

  it("dit que la réponse est peut-être arrivée quand la connexion lâche à la fin", async () => {
    const { link, privateLink } = await ask();
    requests.loseNext = "answer";
    const { exit, said } = await answer(link, "hunter2");
    expect(exit).toBe(EXIT.network);
    expect(said).toContain(texts.answer.unsure);
    expect((await type(["open", privateLink])).link).toBe("hunter2");
  });
});

describe("suivre une demande", () => {
  it("répond d'un mot, par l'un ou l'autre de ses liens", async () => {
    const { link, privateLink } = await ask();
    const standing = async () => [(await type(["status", link])).link, (await type(["status", privateLink])).link];
    expect(await standing()).toEqual(["waiting", "waiting"]);
    await answer(link, "a");
    expect(await standing()).toEqual(["answered", "answered"]);
    for (const id of requests.requests.keys()) requests.expire(id);
    expect(await standing()).toEqual(["expired", "expired"]);
    requests.requests.clear();
    expect(await standing()).toEqual(["unknown", "unknown"]);
  });

  it("ne dit pas la même chose à qui demande et à qui répond", async () => {
    const { link, privateLink } = await ask();
    await answer(link, "a");
    const meaning = async (given: string) => (await type(["status", given], { showsResult: true })).terminal.noted.join();
    expect(await meaning(privateLink)).toBe(texts.request.answered);
    expect(await meaning(link)).toContain(texts.site.answer.end({ name: "closed", reason: "answered", lost: false }).lead);
  });

  it("s'annule par le lien privé, tant que personne n'a répondu", async () => {
    const early = await ask();
    expect(await type(["erase", early.privateLink])).toMatchObject({ exit: EXIT.done, link: "" });
    expect((await type(["status", early.link])).link).toBe("cancelled");
    expect((await answer(early.link, "a")).exit).toBe(EXIT.erased);

    const late = await ask();
    await answer(late.link, "hunter2");
    expect(await type(["erase", late.privateLink])).toMatchObject({ exit: EXIT.used, said: texts.request.tooLate });
    expect((await type(["open", late.privateLink])).link).toBe("hunter2");
  });
});

describe("les quatre sortes de liens", () => {
  /** Un de chaque, tous en attente. */
  async function links() {
    const { link: request, privateLink: owner } = await ask();
    const options = { origin: SITE, archiveName: String, ttlSeconds: 3600, passphrase: null };
    const { link: secret, followLink: follow } = await createSecret(secrets, { kind: "text", text: "a" }, options);
    return { secret, follow, request, owner };
  }

  it("ne se confondent pas : chaque commande dit ce qu'est le lien, et quoi en faire", async () => {
    const given = await links();
    const { answer: answering, erase, open } = texts.wrongLink;
    const wrong: [string, keyof typeof given, string][] = [
      ["open", "follow", open.follow],
      ["open", "request", open.request],
      ["erase", "secret", erase.secret],
      ["erase", "request", erase.request],
      ["answer", "secret", answering.secret],
      ["answer", "follow", answering.follow],
      ["answer", "owner", answering.owner],
    ];
    for (const [command, kind, said] of wrong) expect(await type([command, given[kind]], { piped: "a" }), `${command} ${kind}`).toMatchObject({ exit: EXIT.usage, said, link: "" });
    for (const link of Object.values(given)) {
      expect((await type(["status", link])).link).toBe("waiting");
      expect(await type(["send", link])).toMatchObject({ exit: EXIT.usage, said: `${texts.send.noFile(1, 1)} ${texts.send.ifLink}` });
    }
    expect((await secrets.status(parseLinkFragment(new URL(given.secret).hash)?.id ?? "")).state).toBe("sealed");
  });

  it("abîmés, se disent chacun comme sur sa page, quelle que soit la commande", async () => {
    const given = await links();
    const { answer: answering, ask: asking, follow, open } = texts.site;
    const said = {
      secret: open.end({ name: "invalid-link", reason: "damaged" }),
      follow: follow.end({ name: "damaged" }),
      request: answering.end({ name: "damaged" }),
      owner: asking.end({ name: "damaged" }),
    };
    for (const kind of ["secret", "follow", "request", "owner"] as const) {
      for (const command of ["open", "status", "erase", "answer"]) {
        const reply = await type([command, given[kind].slice(0, -1)], { piped: "a" });
        const { lead, soft, body } = said[kind];
        // Et rien d'autre : à un lien coupé d'un caractère, il ne manque rien de sa clé.
        expect({ exit: reply.exit, shown: reply.terminal.shown }).toEqual({ exit: EXIT.damaged, shown: `${lead} ${soft}\n${body}` });
      }
    }
  });

  it("d'un format plus récent, ou en clair, ne se répètent pas non plus", async () => {
    for (const link of Object.values(await links())) {
      const newer = await type(["status", link.replace(/(?<=#.)1/, "2")]);
      expect({ exit: newer.exit, shown: newer.terminal.shown }).toEqual({ exit: EXIT.damaged, shown: texts.link.newer });
      const insecure = await type(["status", link.replace("https:", "http:")]);
      expect({ exit: insecure.exit, shown: insecure.terminal.shown }).toEqual({ exit: EXIT.usage, shown: texts.link.insecure });
    }
  });
});
