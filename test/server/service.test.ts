/** Le service lancé pour de bon, vu du réseau, de son dossier et de ses journaux. */
import { once } from "node:events";
import { chmod, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { Agent, type ClientRequest, type IncomingMessage, request } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { projectConfig } from "../../src/project/config/index";
import { addressToOpen } from "../../src/server/options";
import { openService } from "../../src/server/service";
import { FILE_CIPHERTEXT_MAX_BYTES } from "../../src/shared/layout";
import { apiPaths, SECRET_ID_HEADER } from "../../src/shared/protocol";
import { BEHIND_PROXY, command, filesIn, launch, newData, newFile, newToken, PROXIED, proxiedVisitorOf, type Secret, send, visitorOf } from "./support/server";

const { creationsPerMinute } = projectConfig.limits;

/**
 * Commence l'envoi de ce fichier, d'un seul morceau : il manque tout ce qui suit les mille premiers
 * octets. Comme le ferait un proxy, garde ensuite la connexion ouverte.
 */
function startSending(local: string, { id, content }: Secret): ClientRequest {
  const headers = { Origin: local, [SECRET_ID_HEADER]: String(id), "Content-Length": content.length };
  const sending = request(local, { path: apiPaths.filePart(1), method: "PUT", headers, agent: new Agent({ keepAlive: true }) });
  sending.write(content.subarray(0, 1000));
  return sending;
}

describe("ouverture", () => {
  it("donne le secret à une seule de vingt pages qui l'ouvrent au même instant", async () => {
    const { local } = await launch(newData());
    const visitor = visitorOf(local);
    for (const secret of [await visitor.createText(), await visitor.createFile()]) {
      const answers = await Promise.all(Array.from({ length: 20 }, () => visitor.open(secret, newToken())));
      expect(answers.map(({ status }) => status).toSorted()).toEqual([200, ...Array<number>(19).fill(404)]);
    }
  });

  it("ne laisse rien du contenu dans le dossier de données une fois le secret lu", async () => {
    const data = newData();
    const { local } = await launch(data);
    const visitor = visitorOf(local);
    const text = await visitor.createText();
    const reader = newToken();
    expect(await filesIn(data)).toHaveLength(1);
    await visitor.read(text, reader);
    await visitor.confirm(text, reader);

    expect(await filesIn(data)).toEqual([]);
    // Ni le contenu, ni de quoi l'ouvrir : le jeton du lien n'est jamais arrivé que par son empreinte.
    for (const name of (await readdir(data)).filter((file) => file.startsWith("objects"))) {
      const kept = await readFile(join(data, name));
      expect(kept.includes(text.content.subarray(0, 32))).toBe(false);
      expect(kept.includes(text.token)).toBe(false);
    }
  });
});

describe("limite de créations", () => {
  const forged = (index: number) => ({ "CF-Connecting-IP": `203.0.113.${index}`, "X-Forwarded-For": `203.0.113.${index}`, "X-Real-IP": `203.0.113.${index}` });
  /** L'horloge du service au début d'une minute : son compteur repart à chaque minute pleine, qui tomberait un jour au milieu du test. */
  const atNewMinute = () => ({ CLOCK_SHIFT: String(60_000 - (Date.now() % 60_000)) });

  it("repart de zéro à chaque minute pleine, et pas avant", async () => {
    const { env, objects } = await openService(newData(), { fetch: async () => new Response(null) });
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T12:00:00.000Z") });
    onTestFinished(() => {
      vi.useRealTimers();
      objects.close();
    });
    const isAllowed = async () => (await env.CREATION_LIMIT.limit({ key: "198.51.100.1" })).success;
    for (let count = 0; count < creationsPerMinute; count++) expect(await isAllowed()).toBe(true);
    vi.setSystemTime(new Date("2027-01-01T12:00:59.999Z"));
    expect(await isAllowed()).toBe(false);
    vi.setSystemTime(new Date("2027-01-01T12:01:00.000Z"));
    expect(await isAllowed()).toBe(true);
  });

  it("compte par adresse de connexion, quoi qu'en dise le visiteur", async () => {
    const { local } = await launch(newData(), atNewMinute());
    let index = 0;
    const visitor = visitorOf(local, { headers: () => forged(index++) });
    for (let count = 0; count < creationsPerMinute; count++) await visitor.createText();
    await expect(visitor.createText()).rejects.toThrow("429");
  });

  it("compte par l'adresse que donne le proxy déclaré, la dernière de l'en-tête : le visiteur a pu écrire les autres", async () => {
    const { local } = await launch(newData(), { ADDRESS_HEADER: "X-Forwarded-For", ...atNewMinute() });
    let index = 0;
    const from = (address: string) => proxiedVisitorOf(local, () => ({ ...forged(index), "X-Forwarded-For": `203.0.113.${index++}, ${address}` }));
    for (let count = 0; count < creationsPerMinute; count++) await from("198.51.100.1").createText();
    await expect(from("198.51.100.1").createText()).rejects.toThrow("429");
    await from("198.51.100.2").createText();
  });
});

describe("requêtes", () => {
  it("refuse une adresse ou un hôte qui n'ont pas de sens, et renvoie vers HTTPS tout autre nom que celui de la machine", async () => {
    const { local } = await launch(newData());
    expect((await send(local, "http://ailleurs.test/", { headers: { Host: "ailleurs.test" } })).status).toBe(400);
    expect((await send(local, "/", { headers: { Host: "ailleurs.test/chemin" } })).status).toBe(400);
    expect(await send(local, "/fr?a=1", { headers: { Host: "ailleurs.test" } })).toMatchObject({ status: 301, headers: { location: "https://ailleurs.test/fr?a=1" } });
    expect(await send(local, "/", { method: "HEAD" })).toMatchObject({ status: 200, body: Buffer.alloc(0) });
  });

  it("ne répond derrière un proxy qu'à l'adresse de ses réglages", async () => {
    const { local } = await launch(newData(), BEHIND_PROXY);
    expect((await send(local, "/legal", { headers: PROXIED })).status).toBe(200);
    for (const path of ["/legal", apiPaths.status]) {
      const refused = await send(local, path, { headers: { Host: "ailleurs.test" } });
      expect(refused.status).toBe(421);
      expect(refused.body.toString()).toBe("Ce site répond à l'adresse secrets.exemple.fr, pas à ailleurs.test. Elle se règle par SITE_DOMAIN.");
    }
  });

  it("lit jusqu'au bout un envoi refusé en route : un navigateur attend d'avoir tout envoyé pour lire la réponse", async () => {
    const { local } = await launch(newData());
    const { host, hostname, port } = new URL(local);
    const connection = connect(Number(port), hostname);
    let answers = "";
    connection.setEncoding("latin1").on("data", (text: string) => (answers += text));
    // Sans longueur annoncée, le service ne voit qu'en lisant que c'est trop.
    connection.write(`POST ${apiPaths.newText} HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${local}\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n`);
    const chunk = `10000\r\n${"a".repeat(0x10000)}\r\n`;
    connection.write(`${chunk.repeat(100)}0\r\n\r\n`);
    // La demande suivante passe par la même connexion.
    connection.write(`GET ${apiPaths.status} HTTP/1.1\r\nHost: ${host}\r\n\r\n`);
    await expect.poll(() => answers.match(/^HTTP\/1\.1 \d+/gm)).toEqual(["HTTP/1.1 413", "HTTP/1.1 400"]);
    connection.destroy();
  });

  it("n'appelle pas panne un envoi que le visiteur abandonne, et n'en garde rien", async () => {
    const data = newData();
    const service = await launch(data);
    const visitor = visitorOf(service.local);
    const file = await visitor.startFile(newFile());
    const started = service.log();
    const sending = startSending(service.local, file).on("error", () => undefined);
    await expect.poll(() => filesIn(data)).toHaveLength(1);
    sending.destroy();
    await expect.poll(() => filesIn(data)).toEqual([]);
    // Il se reprend plus tard, comme après une coupure.
    await visitor.sendFile(file);
    expect(service.log()).toBe(started);
  });

  it("reçoit et rend le plus gros fichier permis, de 100 Mo, sans le garder en mémoire", async () => {
    const service = await launch(newData());
    const visitor = visitorOf(service.local);
    const file = await visitor.createFile(newFile(FILE_CIPHERTEXT_MAX_BYTES));
    expect((await visitor.read(file, newToken()))?.equals(file.content)).toBe(true);
    expect(await service.end("SIGTERM")).toBe(0);
    // Ses tampons n'ont jamais tenu autant que le fichier : 65 Mo au plus, contre 140 à 500 s'il le gardait.
    expect(Number(/tampons: (\d+)/.exec(service.log())?.[1])).toBeLessThan(file.content.length);
  });
});

describe("réseau", () => {
  it("n'appelle personne : ni mesure d'usage, ni recherche de mise à jour", async () => {
    const service = await launch(newData());
    const visitor = visitorOf(service.local);
    for (const secret of [await visitor.createText(), await visitor.createFile()]) expect(await visitor.read(secret, newToken())).not.toBeNull();
    // L'entretien repasse chaque seconde.
    await delay(1500);
    expect(await service.end("SIGTERM")).toBe(0);
    expect(service.log()).toMatch(/^appels: 0$/m);
  });
});

describe("commandes", () => {
  it("disent à Docker si le service répond, seul ou derrière un proxy", async () => {
    for (const env of [{}, BEHIND_PROXY]) {
      const data = newData();
      const service = await launch(data, env);
      const { port: PORT } = new URL(service.local);
      const ask = () => command("health", data, "", { ...env, PORT });
      expect(await ask()).toEqual({ code: 0, printed: "" });
      await service.end("SIGTERM");
      expect(await ask()).toEqual({ code: 1, printed: "" });
    }
  });

  it("n'existent que sous leur nom : rien ne démarre pour un autre", async () => {
    const data = newData();
    const { code, printed } = await command("effacer", data);
    expect([code, printed]).toEqual([1, expect.stringContaining("«\u00a0effacer\u00a0» n'existe pas. Il y a «\u00a0erase\u00a0»")]);
    expect(await readdir(data)).toEqual([]);
  });
});

describe("dossier de données", () => {
  it("ne se lit que par le compte qui lance le service", async () => {
    const data = join(newData(), "à créer");
    const { local } = await launch(data);
    await visitorOf(local).createText();
    await visitorOf(local).startFile(newFile());
    const entries = await readdir(data, { recursive: true });
    expect(entries.length).toBeGreaterThan(5);
    for (const entry of [".", ...entries]) expect((await stat(join(data, entry))).mode & 0o077).toBe(0);
  });

  it("ne sert qu'un service à la fois : le second refuse de démarrer, et ne touche à rien", async () => {
    const data = newData();
    const first = await launch(data);
    const visitor = visitorOf(first.local);
    const file = await visitor.startFile(newFile());
    const second = await launch(data);
    expect(second.local).toBe("");
    expect(second.log()).toContain(`Un autre service se sert déjà de ${data}.`);
    await visitor.sendFile(file);
  });

  it("dit à qui il doit appartenir quand le service ne peut pas y écrire", async () => {
    const data = newData();
    await chmod(data, 0o500);
    const service = await launch(data);
    expect(service.local).toBe("");
    expect(service.log().split("\n")[0]).toBe(`Le service ne peut pas écrire dans ${data}. Ce dossier doit appartenir au compte ${process.getuid?.()}, qui le lance.`);
  });
});

describe("journaux", () => {
  it("donnent une adresse qui s'ouvre depuis cette machine, même quand le service écoute partout", () => {
    const bound = ["127.0.0.1", "0.0.0.0", "::", "::1", "127.0.0.2"];
    expect(bound.map((address) => addressToOpen(address, 8787))).toEqual([
      "http://127.0.0.1:8787",
      "http://localhost:8787",
      "http://localhost:8787",
      "http://[::1]:8787",
      "http://127.0.0.2:8787",
    ]);
  });

  it("disent où ouvrir le site, et derrière un proxy ce que celui-ci doit faire", async () => {
    const data = newData();
    const alone = await launch(data);
    expect(alone.log()).toBe(`Coffre de l'Atelier: ${alone.local} (${data})\nPour cette machine seulement. Pour les autres, il faut un proxy HTTPS\u00a0: docs/self-hosting.fr.md.\n`);
    expect(await alone.end("SIGTERM")).toBe(0);
    const proxied = await launch(data, BEHIND_PROXY);
    const { port } = new URL(proxied.local);
    expect(proxied.log()).toBe(`Coffre de l'Atelier: https://secrets.exemple.fr (${data})\nSon proxy HTTPS doit mener au port ${port}, et donner l'adresse du visiteur dans x-real-ip.\n`);
  });

  it("ne citent ni adresse, ni identifiant, ni jeton, ni chemin, même quand le disque refuse", async () => {
    const data = newData();
    const service = await launch(data, BEHIND_PROXY);
    const visitor = proxiedVisitorOf(service.local);
    const started = service.log();
    const text = await visitor.createText();
    const file = await visitor.startFile(newFile());

    await chmod(join(data, "contents"), 0o000);
    const opened = await visitor.open(text, newToken());
    const ended = await visitor.ask("POST", apiPaths.newText, { json: {} });
    const sent = await visitor.sendFile(file).catch(String);
    await chmod(join(data, "contents"), 0o700);

    expect([opened.status, ended.status, sent]).toEqual([503, 400, "Error: fin d'envoi : 503"]);
    // Rien n'a changé : le secret attend toujours.
    expect((await visitor.read(text, newToken()))?.equals(text.content)).toBe(true);
    expect(service.log().slice(started.length).trim().split("\n")).toEqual(["Erreur inattendue (open) Error", "Erreur inattendue (create) Error"]);
  });

  it("ne disent d'une panne que son nom : le message du système cite un fichier, dont le nom est celui d'un secret", async () => {
    const data = newData();
    const reported = "A".repeat(22);
    const folder = join(data, "erase");
    await mkdir(folder);
    await writeFile(join(folder, reported), "");
    // Le service l'efface, et le disque lui refuse de le dire.
    await chmod(folder, 0o500);
    const service = await launch(data);
    await expect.poll(service.log).toContain("échec");
    await chmod(folder, 0o700);
    expect(service.log().split("\n").filter((line) => line.includes("échec"))[0]).toBe("Entretien en échec Error EACCES");
    expect(service.log()).not.toContain(reported);
  });
});

describe("arrêt", () => {
  it("finit l'envoi en cours, puis ferme la base", async () => {
    const data = newData();
    const service = await launch(data);
    const visitor = visitorOf(service.local);
    const file = await visitor.startFile(newFile());
    const sending = startSending(service.local, file);
    const answered = once(sending, "response") as Promise<[IncomingMessage]>;
    await expect.poll(() => filesIn(data)).toHaveLength(1);
    // « pnpm start » répète le Ctrl+C que le terminal a déjà envoyé.
    service.process.kill("SIGINT");
    await delay(100);
    const ended = service.end("SIGINT");
    await delay(100);
    sending.end(file.content.subarray(1000));
    const [response] = await answered;
    expect(response.resume().statusCode).toBe(204);
    expect(await ended).toBe(0);
    // Le journal de SQLite a rejoint la base : le dossier peut se déplacer.
    expect((await readdir(data)).toSorted()).toEqual(["contents", "drafts", "erase", "objects.sqlite", "uploads"]);
    await visitorOf((await launch(data)).local).endFile(file);
  });
});
