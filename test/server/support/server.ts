/** Le service construit (dist/server/main.mjs), lancé dans son propre processus sur un dossier de données, et de quoi lui parler. */
import { type ChildProcess, spawn } from "node:child_process";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { type IncomingHttpHeaders, type OutgoingHttpHeaders, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { onTestFinished } from "vitest";
import { ENCRYPTED_RECORD_BYTES, INVITATION_BYTES, KEYRING_BYTES, PART_BYTES, partCountFor, TEXT_CIPHERTEXT_BYTES } from "../../../src/shared/layout";
import { apiPaths, SECRET_ID_HEADER } from "../../../src/shared/protocol";

const MAIN = fileURLToPath(new URL("../../../dist/server/main.mjs", import.meta.url));
/** Le site qu'installent ces tests. */
export const SITE = { SITE_NAME: "Coffre de l'Atelier", SITE_DOMAIN: "secrets.exemple.fr", SITE_OPERATOR: "Atelier Dupont", SITE_CONTACT: "contact@exemple.fr" };
const PRELOAD = new URL("preload.mjs", import.meta.url).href;

/** Un dossier de données vide, effacé à la fin du test. */
export function newData(): string {
  const folder = mkdtempSync(join(tmpdir(), "donnees-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

export interface Running {
  readonly process: ChildProcess;
  /** Rejette, avec l'erreur reçue, si le service tourne encore : une demande n'échoue que parce qu'il s'est arrêté net. */
  readonly mustBeDead: (error: unknown) => Promise<void>;
  /** Où il répond, sur cette machine. */
  readonly local: string;
  /** Tout ce qu'il a écrit dans ses journaux. */
  readonly log: () => string;
  /** Envoie ce signal, et rend le code de sortie ; null si le signal l'a tué. */
  readonly end: (signal: NodeJS.Signals) => Promise<number | null>;
}

/** Le port qu'il annonce dans ses journaux : dans l'adresse à ouvrir, ou, derrière un proxy, tout seul. */
const LISTENING = /(?:http:\/\/127\.0\.0\.1:| port )(\d+)/;

function listeningAt(written: string): string {
  const port = LISTENING.exec(written)?.[1];
  return port === undefined ? "" : `http://127.0.0.1:${port}`;
}

/** Le lance ; rend aussi la main s'il meurt avant d'avoir ouvert son port, et `local` est alors vide. */
export async function launch(data: string, env: Record<string, string> = {}): Promise<Running> {
  // Son environnement à lui, sans rien de celui des tests.
  const environment = { ...SITE, DATA_DIR: data, PORT: "0", LANG: "fr_FR.UTF-8", ...env };
  const child = spawn(process.execPath, ["--import", PRELOAD, MAIN], { env: environment as unknown as NodeJS.ProcessEnv });
  onTestFinished(() => void child.kill("SIGKILL"));
  let written = "";
  const exited = once(child, "exit") as Promise<[number | null]>;
  const listening = new Promise<void>((resolve) => {
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8").on("data", (text: string) => {
        written += text;
        if (LISTENING.test(written)) resolve();
      });
    }
  });
  await Promise.race([listening, exited]);
  return {
    process: child,
    async mustBeDead(error) {
      // La connexion se ferme un peu avant que la fin du processus soit connue.
      if ((await Promise.race([exited, delay(2000)])) === undefined) throw error;
    },
    local: listeningAt(written),
    log: () => written,
    async end(signal) {
      child.kill(signal);
      return (await exited)[0];
    },
  };
}

/** Lance une commande à côté du service, sur le même dossier. `typed` : ce qu'y écrit la personne, puis plus rien. */
export async function command(name: string, data: string, typed = "", env: Record<string, string> = {}): Promise<{ code: number | null; printed: string }> {
  const child = spawn(process.execPath, [MAIN, name], { env: { ...SITE, DATA_DIR: data, LANG: "fr_FR.UTF-8", ...env } as unknown as NodeJS.ProcessEnv });
  onTestFinished(() => void child.kill("SIGKILL"));
  let printed = "";
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding("utf8").on("data", (text: string) => (printed += text));
  child.stdin.end(typed);
  const [code] = (await once(child, "close")) as [number | null];
  return { code, printed };
}

/** Un jeton tiré au hasard, comme ceux que tire une page. */
export const newToken = () => randomBytes(32).toString("base64url");
const hashOf = (value: string) => createHash("sha256").update(Buffer.from(value, "base64url")).digest("base64url");

/** Un secret vu de dehors : ses jetons, son contenu, et ce que le service en a annoncé. */
export interface Secret {
  readonly token: string;
  readonly followToken: string;
  readonly content: Buffer;
  /** Null tant que rien n'est revenu. */
  id: string | null;
  /** Le service a dit que le secret était créé : le lien est parti. */
  announced: boolean;
}

const newSecret = (bytes: number): Secret => ({ token: newToken(), followToken: newToken(), content: randomBytes(bytes), id: null, announced: false });
/** Des octets au hasard passent pour chiffrés : le service ne voit pas la différence. */
export const newText = () => newSecret(TEXT_CIPHERTEXT_BYTES);
export const newFile = (bytes = ENCRYPTED_RECORD_BYTES) => newSecret(bytes);

interface Reply {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer;
}

/** Envoie une demande telle quelle, et reçoit la réponse en entier : `fetch` corrigerait l'adresse, et ne laisserait pas choisir l'hôte. */
export function send(local: string, path: string, { method = "GET", headers = {}, body }: { method?: string; headers?: OutgoingHttpHeaders; body?: Buffer | string | undefined } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const sending = request(local, { path, method, headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk)).on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }));
    });
    sending.on("error", reject).end(body);
  });
}

/** Le réglage du service placé derrière un proxy HTTPS, et l'hôte que ce proxy lui transmet : l'adresse du site. */
export const BEHIND_PROXY = { ADDRESS_HEADER: "X-Real-IP" };
export const PROXIED = { Host: SITE.SITE_DOMAIN };

/** Un visiteur vu à travers ce proxy, d'une adresse neuve à chaque demande : la limite de créations ne l'arrête pas. */
export const proxiedVisitorOf = (local: string, headers = (): OutgoingHttpHeaders => ({ "X-Real-IP": `203.0.113.${randomInt(256)}` })) =>
  visitorOf(local, { origin: `https://${SITE.SITE_DOMAIN}`, headers: () => ({ ...PROXIED, ...headers() }) });

/** Les demandes qu'enverrait une page, sans ses réessais : une connexion coupée rejette. */
export function visitorOf(local: string, { origin = local, headers = () => ({}) }: { origin?: string; headers?: () => OutgoingHttpHeaders } = {}) {
  async function ask(method: string, path: string, { id, json, body, ...more }: { id?: string | null; json?: object; body?: Buffer; Authorization?: string } = {}): Promise<Reply & { json: Record<string, unknown> }> {
    const reply = await send(local, path, {
      method,
      headers: {
        ...headers(),
        ...(method === "GET" ? {} : { Origin: origin }),
        ...(id ? { [SECRET_ID_HEADER]: id } : {}),
        ...(json === undefined ? {} : { "Content-Type": "application/json" }),
        ...more,
      },
      body: json === undefined ? body : JSON.stringify(json),
    });
    const isJson = reply.headers["content-type"]?.startsWith("application/json") === true;
    return { ...reply, json: isJson ? (JSON.parse(reply.body.toString("utf8")) as Record<string, unknown>) : {} };
  }

  const terms = (secret: Secret, ttlSeconds: number) => ({ tokenHash: hashOf(secret.token), followHash: hashOf(secret.followToken), ttlSeconds });

  return {
    ask,
    /** `secret` se remplit au fil des réponses : après une coupure, on sait ce qui avait été annoncé. */
    async createText(secret = newText(), ttlSeconds = 3600): Promise<Secret> {
      const { status, json } = await ask("POST", apiPaths.newText, { json: { ...terms(secret, ttlSeconds), ciphertext: secret.content.toString("base64url") } });
      if (status !== 201) throw new Error(`création : ${status} ${JSON.stringify(json)}`);
      return Object.assign(secret, { id: json["id"], announced: true });
    },
    async createFile(secret = newFile(), ttlSeconds = 3600): Promise<Secret> {
      return this.sendFile(await this.startFile(secret, ttlSeconds));
    },
    async startFile(secret: Secret, ttlSeconds = 3600): Promise<Secret> {
      const size = secret.content.length;
      const { status, json } = await ask("POST", apiPaths.newFile, { json: { ...terms(secret, ttlSeconds), size, partCount: partCountFor(size) } });
      if (status !== 201) throw new Error(`création : ${status}`);
      return Object.assign(secret, { id: json["id"] });
    },
    /** Envoie les morceaux d'un fichier annoncé, puis demande son assemblage. */
    async sendFile(secret: Secret): Promise<Secret> {
      const { id, content } = secret;
      for (let part = 1; part <= partCountFor(content.length); part++) {
        const { status } = await ask("PUT", apiPaths.filePart(part), { id, body: content.subarray((part - 1) * PART_BYTES, part * PART_BYTES) });
        if (status !== 204) throw new Error(`morceau : ${status}`);
      }
      return this.endFile(secret);
    },
    async endFile(secret: Secret): Promise<Secret> {
      const { status } = await ask("POST", apiPaths.fileComplete, { id: secret.id });
      if (status !== 201) throw new Error(`fin d'envoi : ${status}`);
      return Object.assign(secret, { announced: true });
    },
    /** Une demande de secret : rend son identifiant. */
    async createRequest(): Promise<string> {
      const sealed = (bytes: number) => randomBytes(bytes).toString("base64url");
      const asked = { ownerHash: hashOf(newToken()), answerHash: hashOf(newToken()), invitation: sealed(INVITATION_BYTES), keyring: sealed(KEYRING_BYTES) };
      const { status, json } = await ask("POST", apiPaths.newRequest, { json: asked });
      if (status !== 201) throw new Error(`demande : ${status}`);
      return String(json["id"]);
    },
    open: ({ id, token: opening }: Secret, readerToken: string) => ask("POST", apiPaths.open, { id, json: { token: opening, readerToken } }),
    download: ({ id }: Secret, readerToken: string) => ask("GET", apiPaths.download, { id, Authorization: `Bearer ${readerToken}` }),
    confirm: ({ id }: Secret, readerToken: string) => ask("POST", apiPaths.received, { id, json: { readerToken } }),
    /** Ouvre le secret pour cette page et reçoit son contenu, texte ou fichier ; null s'il est refusé. */
    async read(secret: Secret, readerToken: string): Promise<Buffer | null> {
      const { status, json } = await this.open(secret, readerToken);
      if (status !== 200) return null;
      return json["kind"] === "text" ? Buffer.from(String(json["ciphertext"]), "base64url") : (await this.download(secret, readerToken)).body;
    },
  };
}

/** Les fichiers que garde le dossier de données, la base mise à part : contenus, morceaux et brouillons. */
export async function filesIn(data: string): Promise<string[]> {
  const entries = await readdir(data, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && !entry.name.startsWith("objects.sqlite")).map(({ name }) => name);
}
