/** Ce que l'outil demande au serveur, et ce qu'il fait quand la connexion lâche : contre un vrai serveur HTTP, sur ce poste. */
import { generateKeyPairSync, sign } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as createSecureServer, globalAgent } from "node:https";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Http, type HttpOptions } from "../../../src/cli/adapters/http";
import { HttpRequestServer } from "../../../src/cli/adapters/http-requests";
import { HttpSecretServer } from "../../../src/cli/adapters/http-secrets";
import { ApiError } from "../../../src/client/core/http";
import { createSecret } from "../../../src/client/features/create/usecases/create-secret";
import { cliConfig } from "../../../src/project/config";
import { apiPaths, newReaderToken, newSecretId, SECRET_ID_HEADER } from "../../../src/shared/protocol";
import { SITE, texts, typeOn } from "../support/command-line";
import { MemorySecretServer } from "../support/memory-server";

interface Asked {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
  body: Buffer;
}
type Answer = (response: ServerResponse, request: IncomingMessage) => void;

const answers = (body: unknown, status = 200): Answer => (response) => {
  response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
};
const cut: Answer = (_, request) => request.socket.destroy();
const silent: Answer = () => undefined;
const FILE = { "Content-Type": "application/octet-stream" };
/** Annonce tout le contenu, puis coupe la connexion après ces octets. */
const cutAfter = (content: Uint8Array, bytes: number): Answer => (response) => {
  response.writeHead(200, { ...FILE, "Content-Length": content.length });
  response.write(content.subarray(0, bytes), () => response.destroy());
};
const whole = (content: Uint8Array): Answer => (response) => void response.writeHead(200, FILE).end(content);
/** Ce qu'un intermédiaire répond à la place du service : l'accueil d'un Wi-Fi, un filtre d'entreprise, en page, par un renvoi ou par un refus. */
const WEB_PAGE = { "Content-Type": "text/html" };
const page: Answer = (response) => void response.writeHead(200, WEB_PAGE).end("\n<!doctype html><title>Bienvenue</title>");
const signIn: Answer = (response) => void response.writeHead(302, { Location: "https://portail.exemple/" }).end();
const filtered: Answer = (response) => void response.writeHead(403, WEB_PAGE).end("<html>Accès refusé</html>");
const missing: Answer = (response) => void response.writeHead(404, WEB_PAGE).end("<html>Introuvable</html>");
/** Cloudflare, quand les requêtes du jour sont épuisées. */
const quota: Answer = (response) => void response.writeHead(429).end("error code: 1027");
/** De quoi ne pas prendre une machine occupée pour un serveur qui se tait. */
const PATIENT = { silenceMs: 30_000 };
/** Une réponse de cette taille : JSON ne tient pas compte des espaces de la fin. */
const padded = (body: unknown, bytes: number, status = 200): Answer => (response) => void response.writeHead(status).end(JSON.stringify(body).padEnd(bytes));

const PROBE = "/robots.txt";
const id = newSecretId();
const created = { id, expiresAt: 1 };

let web: Server;
let origin: string;
/** Les demandes reçues, sondes comprises ; les réponses, dans l'ordre, sans les sondes : elles, réussissent. */
let asked: Asked[];
let script: Answer[];

beforeEach(async () => {
  asked = [];
  script = [];
  web = createServer(async (request, response) => {
    const { method = "", url: path = "", headers } = request;
    asked.push({ method, path, headers, body: await buffer(request).catch(() => Buffer.alloc(0)) });
    if (path === PROBE) return void response.writeHead(404).end();
    (script.shift() ?? cut)(response, request);
  });
  await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
});
afterEach(() => {
  web.closeAllConnections();
  return new Promise((resolve) => web.close(resolve));
});

const waits: boolean[] = [];
function network(options: Partial<HttpOptions> = {}) {
  waits.length = 0;
  const { signal } = new AbortController();
  return new Http(origin, { signal, onWaiting: (seconds) => waits.push(seconds !== null), pauseMs: 1, silenceMs: 300, ...options });
}
const connect = (options?: Partial<HttpOptions>) => new HttpSecretServer(network(options));
const paths = () => asked.map(({ path }) => path);

describe("demandes au serveur", () => {
  it("se présente comme une page de l'instance pour écrire, et seulement pour écrire", async () => {
    script = [answers(created, 201), answers({ state: "unknown" })];
    const request = { tokenHash: "a", followHash: "b", ttlSeconds: 3600, ciphertext: "é" };
    expect(await connect().createText(request)).toEqual(created);
    await connect().status(id);
    const [write, read] = asked;
    expect(write).toMatchObject({ method: "POST", path: apiPaths.newText });
    expect(JSON.parse(write?.body.toString() ?? "")).toEqual(request);
    expect(write?.headers).toMatchObject({ origin, "content-type": "application/json", "content-length": String(write?.body.length) });
    expect(write?.headers["user-agent"]).toBe(`${cliConfig.command}/${cliConfig.version}`);
    expect(read?.headers.origin).toBeUndefined();
    // L'identifiant n'est jamais dans l'adresse, qui finit dans des journaux.
    expect(read).toMatchObject({ method: "GET", path: apiPaths.status });
    expect(read?.headers[SECRET_ID_HEADER.toLowerCase()]).toBe(id);
  });

  it("envoie un morceau entier, avec sa taille, en disant où il en est", async () => {
    script = [answers({})];
    const part = new Uint8Array(1_000_000).map((_, index) => index % 251);
    const sent: number[] = [];
    await connect().uploadPart(id, 3, part, undefined, { onSent: (bytes) => sent.push(bytes) });
    expect(asked[0]).toMatchObject({ method: "PUT", path: apiPaths.filePart(3) });
    expect(asked[0]?.headers["content-length"]).toBe("1000000");
    expect(Buffer.compare(asked[0]?.body ?? Buffer.alloc(0), Buffer.from(part))).toBe(0);
    expect(sent.length).toBeGreaterThan(1);
    expect(sent).toEqual(sent.toSorted((a, b) => a - b));
    expect(sent.at(-1)).toBe(part.length);
  });

  it("rend l'erreur du serveur, et ne suit pas une redirection", async () => {
    script = [answers({ error: "gone", reason: "opened" }, 410), (response) => void response.writeHead(502).end("<html>"), (response) => void response.writeHead(302, { Location: "/ailleurs" }).end(), answers({}, 300), answers({ error: "invalid-request" }, 400)];
    const server = connect();
    await expect(server.withdraw(id, "t")).rejects.toMatchObject({ code: "gone", reason: "opened" });
    await expect(server.withdraw(id, "t")).rejects.toMatchObject({ code: "unavailable" });
    await expect(server.withdraw(id, "t")).rejects.toMatchObject({ code: "session-expired" });
    await expect(server.withdraw(id, "t")).rejects.toMatchObject({ code: "session-expired" });
    await expect(server.withdraw(id, "t")).rejects.toMatchObject({ code: "invalid-request", status: 400 });
    expect(asked).toHaveLength(5);
  });
});

describe("une instance piégée", () => {
  it("ne remplit pas la mémoire d'une réponse sans fin : 256 Kio au plus, refus compris", async () => {
    script = [padded({ state: "gone" }, 262_144), padded({ state: "gone" }, 262_145), padded({ error: "gone" }, 262_145, 500)];
    const server = connect(PATIENT);
    expect(await server.status(id)).toEqual({ state: "gone" });
    await expect(server.status(id)).rejects.toMatchObject({ code: "too-large" });
    // Trop longue, l'explication d'un refus n'est pas lue : il ne reste que son numéro.
    await expect(server.status(id)).rejects.toMatchObject({ code: "unavailable" });
  });

  it("n'impose pas un fichier sans fin : l'outil s'arrête à la taille annoncée, et en refuse une que le service n'admet pas", async () => {
    const download = (size: number) => connect(PATIENT).download(id, "lecteur", size, async () => undefined);
    script = [whole(new Uint8Array(65_553)), answers({ error: "gone" }, 404)];
    await expect(download(65_552)).rejects.toMatchObject({ code: "too-large" });
    // Un bloc de plus que le plus gros fichier : rien n'est même demandé.
    await expect(download(100_097_904)).rejects.toMatchObject({ code: "too-large" });
    expect(asked).toHaveLength(1);
  });
});

/** Un certificat que son serveur s'est fait lui-même, à ce nom : ce que présente qui se met à la place du service. */
function selfSigned(name: string) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const der = (tag: number, ...content: Uint8Array[]) => {
    const body = Buffer.concat(content);
    return Buffer.concat([Buffer.from([tag, 0x82, body.length >> 8, body.length & 0xff]), body]);
  };
  const sequence = (...content: Uint8Array[]) => der(0x30, ...content);
  const ecdsaWithSha256 = sequence(Buffer.from("06082a8648ce3d040302", "hex"));
  const commonName = sequence(der(0x31, sequence(Buffer.from("0603550403", "hex"), der(0x0c, Buffer.from(name)))));
  const validity = sequence(der(0x17, Buffer.from("200101000000Z")), der(0x17, Buffer.from("491231235959Z")));
  const body = sequence(der(0x02, Buffer.from([1])), ecdsaWithSha256, commonName, validity, commonName, publicKey.export({ type: "spki", format: "der" }));
  const signed = sequence(body, ecdsaWithSha256, der(0x03, Buffer.from([0]), sign("sha256", body, privateKey)));
  return { key: privateKey.export({ type: "pkcs8", format: "pem" }), cert: `-----BEGIN CERTIFICATE-----\n${signed.toString("base64")}\n-----END CERTIFICATE-----` };
}

describe("en https", () => {
  it("ne dit rien à un serveur dont le certificat ne prouve pas qui il est", async ({ onTestFinished }) => {
    const certificate = selfSigned("localhost");
    let reached = 0;
    const secure = createSecureServer(certificate, (request, response) => {
      reached += 1;
      answers({ state: "gone" })(response, request);
    });
    await new Promise<void>((resolve) => secure.listen(0, "127.0.0.1", resolve));
    onTestFinished(() => {
      vi.unstubAllEnvs();
      delete globalAgent.options.ca;
      secure.closeAllConnections();
      secure.close();
    });
    const ask = (host: string) => {
      origin = `https://${host}:${(secure.address() as AddressInfo).port}`;
      return connect(PATIENT).status(id);
    };
    // Souvent posée pour un autre outil, cette variable dit à Node d'accepter n'importe quel certificat.
    vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
    await expect(ask("localhost")).rejects.toMatchObject({ code: "network", cause: { code: "DEPTH_ZERO_SELF_SIGNED_CERT" } });
    // Ce poste le reconnaît maintenant, mais il ne vaut que pour son nom.
    globalAgent.options.ca = certificate.cert;
    await expect(ask("127.0.0.1")).rejects.toMatchObject({ code: "network", cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } });
    expect(reached).toBe(0);
    expect(await ask("localhost")).toEqual({ state: "gone" });
  });
});

describe("un serveur plus récent que l'outil", () => {
  it("peut donner une raison que l'outil ne connaît pas : c'est comme s'il n'en disait aucune", async () => {
    script = ["opened", "archived", "cancelled", "archived"].map((reason) => answers({ state: "gone", reason }));
    const [secrets, requests] = [connect(), new HttpRequestServer(network())];
    expect([await secrets.status(id), await secrets.status(id)]).toEqual([{ state: "gone", reason: "opened" }, { state: "gone" }]);
    expect([await requests.status(id), await requests.status(id)]).toEqual([{ state: "gone", reason: "cancelled" }, { state: "gone" }]);
  });
});

describe("connexion qui lâche", () => {
  it("ne crée jamais deux fois un secret", async () => {
    await expect(connect().createText({ tokenHash: "a", followHash: "b", ttlSeconds: 3600, ciphertext: "c" })).rejects.toMatchObject({ code: "network" });
    await expect(connect().startFile({ tokenHash: "a", followHash: "b", ttlSeconds: 3600, size: 1, partCount: 1 })).rejects.toMatchObject({ code: "network" });
    expect(asked).toHaveLength(2);
  });

  it("renvoie un morceau quand le serveur répond de nouveau, trois fois au plus", async () => {
    script = [cut, answers({ error: "unavailable" }, 503), answers({})];
    await connect().uploadPart(id, 1, new Uint8Array(10));
    expect(paths()).toEqual([apiPaths.filePart(1), PROBE, apiPaths.filePart(1), PROBE, apiPaths.filePart(1)]);
    expect(waits).toEqual([true, false, true, false]);

    asked = [];
    script = [cut, cut, cut, answers(created)];
    await expect(connect().completeFile(id)).rejects.toMatchObject({ code: "network" });
    expect(paths().filter((path) => path !== PROBE)).toHaveLength(3);
  });

  it("dit combien de temps il attend le retour du serveur : une minute pour un envoi, un quart d'heure pour un secret déjà ouvert", async ({ onTestFinished }) => {
    // L'horloge avance d'un millième chaque fois qu'on la lit : la minute ne doit pas en devenir deux.
    let now = Date.UTC(2026, 11, 24, 12);
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now++);
    onTestFinished(() => void clock.mockRestore());
    const told: (number | null)[] = [];
    const server = connect({ onWaiting: (seconds) => told.push(seconds) });
    script = [cut, answers({}), cut, answers(created), cut, answers({ kind: "text", ciphertext: "c" })];
    await server.uploadPart(id, 1, new Uint8Array(1));
    await server.completeFile(id);
    await server.open(id, "jeton", newReaderToken());
    expect(told).toEqual([60, null, 60, null, 900, null]);
    expect(texts.server.waitingUpTo(60)).toBe("The server stopped responding. This will resume if it is back within 1\u00a0minute (Ctrl+C to give up).");
    expect(texts.server.waitingUpTo(841)).toContain("within 15\u00a0minutes (Ctrl+C");
  });

  it("laisse passer un frein de Cloudflare, sans perdre un secret déjà ouvert", async () => {
    script = [(response) => void response.writeHead(429).end("error code: 1015"), answers({ kind: "text", ciphertext: "c" })];
    expect(await connect().open(id, "jeton", newReaderToken())).toEqual({ kind: "text", ciphertext: "c" });
    script = [quota];
    await expect(connect().open(id, "jeton", newReaderToken())).rejects.toMatchObject({ code: "quota" });
  });

  it("attend minuit UTC, où les requêtes du jour reviennent, si le serveur garde encore le secret ouvert à cette heure-là", async ({ onTestFinished }) => {
    const midnight = Date.UTC(2026, 11, 25);
    onTestFinished(() => void vi.useRealTimers());
    for (const [now, received] of [[midnight - 899_000, true], [midnight - 900_000, false]] as const) {
      vi.useFakeTimers({ toFake: ["Date"], now });
      asked = [];
      script = [cut, quota, quota, answers({ kind: "text", ciphertext: "c" })];
      const opening = connect().open(id, "jeton", newReaderToken()).catch((error: unknown) => error);
      expect(await opening).toMatchObject(received ? { kind: "text", ciphertext: "c" } : { code: "quota" });
      expect(asked.filter(({ path }) => path === apiPaths.open)).toHaveLength(received ? 4 : 2);
    }
  });

  it("dit que c'est autre chose qui répond, et quoi faire, plutôt que d'accuser le serveur", async () => {
    const told: [number | null, boolean][] = [];
    script = [page, signIn, filtered, cut, answers({ kind: "text", ciphertext: "c" })];
    await connect({ onWaiting: (seconds, stray) => told.push([seconds === null ? null : 900, stray]) }).open(id, "jeton", newReaderToken());
    expect(told.map(([seconds, stray]) => `${seconds === null ? "reprend" : "attend"} ${stray ? "autre chose" : "le serveur"}`)).toEqual([
      "attend autre chose",
      "reprend autre chose",
      "attend autre chose",
      "reprend autre chose",
      "attend autre chose",
      "reprend autre chose",
      "attend le serveur",
      "reprend le serveur",
    ]);
    expect(texts.server.waitingBehind(841)).toBe(
      "Something else is answering instead of the server, such as a Wi-Fi sign-in page or a filter. Sign in to that Wi-Fi in a browser, or switch networks. This will resume if the server answers within 15\u00a0minutes (Ctrl+C to give up).",
    );
  });

  it("ne dit que rien n'a été ouvert, quand Cloudflare refuse, que si aucun essai n'est resté sans réponse", async ({ onTestFinished }) => {
    const { link } = await createSecret(new MemorySecretServer(), { kind: "text", text: "a" }, { origin: SITE, archiveName: String, ttlSeconds: 3600, passphrase: null });
    const waiting = answers({ state: "sealed", kind: "text", expiresAt: Date.UTC(2026, 11, 27, 12), size: null });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 24, 12) });
    onTestFinished(() => void vi.useRealTimers());
    const blocked: Answer = (response) => void response.writeHead(403).end("Sorry, you have been blocked");
    /** Le même refus, à la seconde où le serveur ne garde plus le secret : ce n'est plus la peine d'insister. */
    const tooLate = (refusal: Answer): Answer => (response, request) => {
      vi.setSystemTime(Date.now() + 900_000);
      refusal(response, request);
    };
    const open = async (...tries: Answer[]) => {
      script = [waiting, ...tries];
      return typeOn({ secrets: connect(), requests: new HttpRequestServer(network()) }, ["open", link]);
    };
    for (const refusal of [blocked, quota]) {
      const atOnce = await open(refusal);
      expect(atOnce.exit).toBe(9);
      expect(atOnce.said).toMatch(/Nothing was opened|The secret is still there/);
      expect(atOnce.said).not.toContain("may have been opened");
      for (const lost of [cut, answers({ error: "unavailable" }, 503)]) {
        const later = await open(lost, tooLate(refusal));
        expect(later.exit).toBe(9);
        expect(later.said).toContain("The secret may have been opened. If the link no longer works, ask the person to send it to you again.");
        expect(later.said).not.toMatch(/Nothing was opened|still there/);
      }
    }
  });

  it("n'accuse pas la connexion quand une page web répond à la place du service", async () => {
    const cutShort: Answer = (response) => void response.writeHead(200).end('{"state":"sea');
    const elsewhere: Answer = (response) => void response.writeHead(203).end("null");
    const command = (args: string[]) => typeOn({ secrets: connect(), requests: new HttpRequestServer(network()) }, args, { piped: "a" });
    for (const args of [["send"], ["request"]]) {
      script = [page, elsewhere, cutShort];
      // Le code reste celui d'un service qui n'a pas répondu, comme dans la 0.1.0 : un script réessaiera.
      expect(await command(args)).toMatchObject({ exit: 8, said: "Unexpected answer from the server (200). Check the address, or update readonce." });
      expect(await command(args)).toMatchObject({ exit: 8, said: "Unexpected answer from the server (203). Check the address, or update readonce." });
      expect(await command(args)).toMatchObject({ exit: 8, said: "The server isn't responding. Check your connection, then try again." });
    }
    // Reçue à la place d'un fichier, elle garde aussi son numéro, que l'outil dira.
    script = [page];
    await expect(network().askFile({ method: "GET", path: apiPaths.download }, 65_552)).rejects.toMatchObject({ code: "network", status: 200 });
  });

  it.each([
    ["une page web", page],
    ["un renvoi vers une page de connexion", signIn],
    ["un refus", filtered],
    ["une page introuvable", missing],
  ])("ne perd pas un secret ouvert quand un intermédiaire répond à la place du service par %s", async (_, inTheWay) => {
    // La réponse à l'ouverture s'est perdue : le secret est peut-être ouvert, à ce seul programme.
    script = [cut, inTheWay, inTheWay, answers({ kind: "text", ciphertext: "c" })];
    expect(await connect().open(id, "jeton", newReaderToken())).toEqual({ kind: "text", ciphertext: "c" });
    // Un fichier qu'on télécharge est ouvert à coup sûr, dès le premier essai.
    const content = new Uint8Array(65_552).fill(7);
    script = [inTheWay, inTheWay, whole(content)];
    const received: Uint8Array[] = [];
    await connect().download(id, "lecteur", content.length, async (chunk) => void received.push(chunk));
    expect(Buffer.compare(Buffer.concat(received), Buffer.from(content))).toBe(0);
    expect(asked.filter(({ path }) => path === apiPaths.download)).toHaveLength(3);
  });

  it("n'insiste pas quand un intermédiaire refuse avant que rien ne soit ouvert", async () => {
    for (const inTheWay of [signIn, filtered, missing]) {
      asked = [];
      script = [inTheWay, answers({ kind: "text", ciphertext: "c" })];
      await expect(connect().open(id, "jeton", newReaderToken())).rejects.toBeInstanceOf(ApiError);
      expect(asked).toHaveLength(1);
    }
  });

  it("ne recommence pas ce que le serveur refuse", async () => {
    script = [answers({ error: "bad-token", attemptsLeft: 4 }, 403)];
    await expect(connect().open(id, "jeton", newReaderToken())).rejects.toMatchObject({ code: "bad-token", attemptsLeft: 4 });
    expect(asked).toHaveLength(1);
  });

  it("redemande un secret ouvert avec le même jeton de lecture, tant que la réponse n'arrive pas", async () => {
    const readerToken = newReaderToken();
    script = [cut, cut, cut, cut, (response) => void response.writeHead(200).end('{"kind":"te'), answers({ kind: "text", ciphertext: "c" })];
    expect(await connect().open(id, "jeton", readerToken)).toEqual({ kind: "text", ciphertext: "c" });
    const opens = asked.filter(({ path }) => path === apiPaths.open);
    expect(opens).toHaveLength(6);
    for (const { body } of opens) expect(JSON.parse(body.toString())).toEqual({ token: "jeton", readerToken });
  });

  it("tient pour coupé un serveur qui veut parler autre chose que HTTP", async () => {
    script = [(_, request) => void request.socket.end("HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n")];
    await expect(connect().status(id)).rejects.toMatchObject({ code: "network" });
  });

  it("tient un serveur qui se tait pour coupé", async () => {
    script = [silent, answers({ kind: "text", ciphertext: "c" })];
    expect(await connect().open(id, "jeton", newReaderToken())).toEqual({ kind: "text", ciphertext: "c" });
  });

  it("reprend un téléchargement sans redonner ce qui est déjà arrivé", async () => {
    // Cinq blocs chiffrés.
    const content = new Uint8Array(327_760).map((_, index) => index % 251);
    // Coupé tôt, plus tard, puis fermé sans erreur avant la fin.
    script = [cutAfter(content, 100_000), cutAfter(content, 50_000), cutAfter(content, 200_000), whole(content.subarray(0, 250_000)), whole(content)];
    const received: Uint8Array[] = [];
    await connect().download(id, "lecteur", content.length, async (chunk) => void received.push(chunk));
    expect(Buffer.compare(Buffer.concat(received), Buffer.from(content))).toBe(0);
    const downloads = asked.filter(({ path }) => path === apiPaths.download);
    expect(downloads).toHaveLength(5);
    for (const { headers } of downloads) expect(headers.authorization).toBe("Bearer lecteur");
  });

  it("s'arrête à Ctrl+C, même quand il attend le retour du réseau", async () => {
    const stopping = new AbortController();
    script = [silent];
    const opening = connect({ signal: stopping.signal }).open(id, "jeton", newReaderToken());
    setTimeout(() => stopping.abort(), 50);
    await expect(opening).rejects.toBeDefined();
    expect(asked).toHaveLength(1);
    // Ni ne dit que le serveur ne répond plus : c'est la personne qui arrête.
    expect(waits).toEqual([]);

    const again = new AbortController();
    const server = connect({ signal: again.signal, onWaiting: () => again.abort(), pauseMs: 60_000 });
    await expect(server.open(id, "jeton", newReaderToken())).rejects.toBeDefined();
    expect(asked).toHaveLength(2);
  });
});

describe("demandes de secret", () => {
  const reply = { token: "jeton", answer: "chiffré" };

  it("désigne la demande dans un en-tête, et donne la clé de qui l'a faite dans le corps", async () => {
    // Un serveur plus récent en dira plus (`passkey`, `passphrase`) : cela n'empêche pas de lire le reste.
    const added = { passkey: "AAAA", passphrase: "AAAA" };
    script = [
      answers({ state: "answered", ...added }),
      answers({ state: "waiting", expiresAt: 1, keyring: "d", ...added }),
      answers({ state: "gone", reason: "cancelled" }),
    ];
    const server = new HttpRequestServer(network());
    expect(await server.status(id)).toMatchObject({ state: "answered" });
    expect(await server.collect(id, "clé")).toMatchObject({ state: "waiting", expiresAt: 1, keyring: "d" });
    expect(await server.cancel(id, "clé")).toEqual({ state: "gone", reason: "cancelled" });
    expect(asked.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `GET ${apiPaths.requestStatus}`,
      `POST ${apiPaths.requestCollect}`,
      `POST ${apiPaths.requestCancel}`,
    ]);
    for (const { headers } of asked) expect(headers[SECRET_ID_HEADER.toLowerCase()]).toBe(id);
    for (const { body } of asked.slice(1)) expect(JSON.parse(body.toString())).toEqual({ token: "clé" });
  });

  it("renvoie la même réponse quand la connexion lâche : le serveur la reconnaît", async () => {
    script = [cut, cut, answers({ state: "answered" })];
    expect(await new HttpRequestServer(network()).answer(id, reply)).toEqual({ state: "answered" });
    const sent = asked.filter(({ path }) => path === apiPaths.requestAnswer);
    expect(sent.map(({ body }) => JSON.parse(body.toString()))).toEqual([reply, reply, reply]);
    expect(waits).toEqual([true, false, true, false]);
  });

  it("dit que quelqu'un d'autre a répondu, sans insister", async () => {
    script = [answers({ error: "conflict" }, 409)];
    expect(await new HttpRequestServer(network()).answer(id, reply)).toEqual({ state: "taken" });
    expect(asked).toHaveLength(1);
  });

  it("ne crée jamais deux demandes, et ne redemande pas de lui-même où elles en sont", async () => {
    const server = new HttpRequestServer(network());
    await expect(server.create({ ownerHash: "a", answerHash: "b", invitation: "c", keyring: "d" })).rejects.toMatchObject({ code: "network" });
    await expect(server.collect(id, "clé")).rejects.toMatchObject({ code: "network" });
    expect(asked).toHaveLength(2);
  });
});
