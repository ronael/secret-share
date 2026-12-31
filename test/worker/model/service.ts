/**
 * Le vrai service, aux ordres du modèle : joue une action sur le Worker et ses objets, comme une
 * page, le tableau de bord ou l'horloge, et rend la réponse dans les mots du modèle.
 */
import { createExecutionContext, evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";
import { fromBase64Url, toBase64Url } from "../../../src/shared/base64url";
import { CHECK_HEADER } from "../../../src/shared/daily-totals";
import { ANSWER_BYTES, INVITATION_BYTES, KEYRING_BYTES, SPARE_KEY_BYTES, TEXT_CIPHERTEXT_BYTES } from "../../../src/shared/layout";
import { apiPaths } from "../../../src/shared/protocol";
import { sameBytes, sha256 } from "../../../src/worker/digest";
import { Operations } from "../../../src/worker/index";
import { REQUEST_KEY } from "../../../src/worker/request-desk";
import { RECORD_KEY } from "../../../src/worker/secret-box";
import { call, type CallResult, JSON_HEADERS, postJson, randomToken, stubFor } from "../support";
import { ObedientBucket } from "./bucket";
import { type Action, COUNTRY, type Creation, fileSize, LIFETIME, partSizes } from "./world";

const random = (length: number) => toBase64Url(crypto.getRandomValues(new Uint8Array(length)));
const hashOf = async (token: string) => toBase64Url(await sha256(fromBase64Url(token)));

/**
 * Le service ne lit pas ce qu'il transporte : n'importe quels octets passent pour chiffrés. Ceux-ci
 * ne se répètent pas d'un bloc à l'autre, et chaque suite change les premiers.
 */
const CONTENT = new Uint8Array(fileSize("create file2")).map((_, index) => index % 251);
const TEXT = toBase64Url(CONTENT.subarray(0, TEXT_CIPHERTEXT_BYTES));

export class Service {
  readonly bucket = new ObedientBucket();
  private givenId: string | null = null;
  /** Le jeton de la page qui a créé le secret ou la demande, et celui que porte le lien envoyé. */
  private readonly owner = randomToken();
  private readonly guest = randomToken();
  /** Un jeton faux, qui n'est celui de personne. */
  private readonly other = randomToken();
  private readonly pages: Readonly<Record<string, string>> = { A: randomToken(), B: randomToken(), C: randomToken() };
  /** Le jeton de chaque phrase de passe. */
  private readonly phrases: Readonly<Record<string, string>> = { 1: randomToken(), 2: randomToken() };
  private readonly file: Uint8Array<ArrayBuffer>;
  /** De longues valeurs tirées au hasard, et comment les dire dans une réponse. */
  private readonly values: Readonly<Record<string, string>> = {
    content: random(30) + TEXT.slice(40),
    invitation: random(INVITATION_BYTES),
    keyring: random(KEYRING_BYTES),
    answer1: random(ANSWER_BYTES),
    answer2: random(ANSWER_BYTES),
    passkey1: random(SPARE_KEY_BYTES),
    passkey2: random(SPARE_KEY_BYTES),
    passphrase1: random(SPARE_KEY_BYTES),
    passphrase2: random(SPARE_KEY_BYTES),
  };
  private readonly names = new Map<unknown, string>(Object.entries(this.values).map(([name, value]) => [value, name]));

  constructor(private readonly creation: Creation) {
    this.file = CONTENT.subarray(0, fileSize(creation));
    crypto.getRandomValues(this.file.subarray(0, 16));
  }

  /** L'identifiant du secret ou de la demande. R2 le reçoit dans sa clé, même quand la page n'a pas eu de réponse. */
  get id(): string {
    const id = this.givenId ?? this.bucket.key?.slice(2);
    if (id === undefined) throw new Error("une suite commence par une création");
    return id;
  }

  /** Joue une action et dit la réponse en quelques mots. */
  async perform(action: Action): Promise<string> {
    const [verb = "", first = "", second = ""] = action.split(" ");
    switch (verb) {
      case "clock":
        vi.setSystemTime(Date.now() + Number(first));
        return "";
      case "r2":
        this.bucket.plan = first;
        return "";
      case "restart":
        // Refusé s'il ne tourne pas : il redémarrera de toute façon à l'action suivante.
        await evictDurableObject(stubFor(this.id)).catch(() => undefined);
        return "";
      case "ring":
        return (await runDurableObjectAlarm(stubFor(this.id))) ? "rang" : "silent";
      case "neutralize":
        return new Operations(createExecutionContext(), env).neutralize(this.id).then(({ erased, reason }) => `${erased} ${reason}`);
      case "create":
        return this.say(await this.create(first, second === "check"));
      default:
        return this.say(await this.ask(verb, first, second, action.endsWith(" wrong")));
    }
  }

  /** Ce que garde l'objet à cette adresse : l'heure de son alarme, et le nom de chaque donnée, rangée à part ou dans un enregistrement. */
  kept(): Promise<{ alarm: number | null; fields: string[] }> {
    return runInDurableObject(stubFor(this.id), async (_instance, { storage }) => {
      const entries = [...storage.kv.list<object>()].flatMap(([key, value]): [string, unknown][] => ([RECORD_KEY, REQUEST_KEY].includes(key) ? Object.entries(value) : [[key, value]]));
      return { alarm: await storage.getAlarm(), fields: entries.flatMap(([name, value]) => (value === null ? [] : [name])) };
    });
  }

  private async create(kind: string, check: boolean): Promise<CallResult> {
    const { content, invitation, keyring } = this.values;
    const [owner, guest] = [await hashOf(this.owner), await hashOf(this.guest)];
    // Seule la création le déclare : la suite, morceaux du fichier compris, ne le redit pas.
    const headers = check ? { ...JSON_HEADERS, [CHECK_HEADER]: "1" } : JSON_HEADERS;
    const post = (path: string, body: object) => postJson(path, body, { headers, cf: { country: COUNTRY } });
    if (kind === "request") return post(apiPaths.newRequest, { ownerHash: owner, answerHash: guest, invitation, keyring });
    const common = { tokenHash: guest, followHash: owner, ttlSeconds: LIFETIME / 1000 };
    if (kind === "text") return post(apiPaths.newText, { ...common, ciphertext: content });
    return post(apiPaths.newFile, { ...common, size: this.file.byteLength, partCount: partSizes(this.creation).length });
  }

  /** Ce qu'envoie une page qui a déjà l'adresse du secret ou de la demande. */
  private ask(verb: string, first: string, second: string, wrong: boolean): Promise<CallResult> {
    const { id, values } = this;
    const [owner, guest] = wrong ? [this.guest, this.owner] : [this.owner, this.guest];
    const readerToken = this.pages[first];
    const post = (path: string, body: object) => postJson(path, body, { id });
    const requests: Readonly<Record<string, () => Promise<CallResult>>> = {
      part: () => this.sendPart(Number(first), second === "short"),
      complete: () => call(apiPaths.fileComplete, { id, method: "POST" }),
      status: () => call(apiPaths.status, { id, origin: null }),
      open: () => post(apiPaths.open, { token: second === "other" ? this.other : guest, readerToken }),
      download: () => call(apiPaths.download, { id, headers: { Authorization: `Bearer ${readerToken}` } }),
      received: () => post(apiPaths.received, { readerToken }),
      withdraw: () => post(apiPaths.withdraw, { followToken: owner }),
      look: () => call(apiPaths.requestStatus, { id, origin: null }),
      answer: () => post(apiPaths.requestAnswer, { token: guest, answer: values[`answer${first}`] }),
      collect: () => post(apiPaths.requestCollect, { token: owner }),
      cancel: () => post(apiPaths.requestCancel, { token: owner }),
      keep: async () => {
        const tokenHash = first === "passphrase" ? await hashOf(this.phrases[second] ?? "") : undefined;
        return post(apiPaths.requestSpareKey, { token: owner, kind: first, spareKey: values[first + second], tokenHash });
      },
      unlock: () => post(apiPaths.requestUnlock, { token: this.phrases[first] }),
    };
    const request = requests[verb];
    if (request === undefined) throw new Error(`action inconnue : ${verb}`);
    return request();
  }

  private sendPart(number: number, short: boolean): Promise<CallResult> {
    const sizes = partSizes(this.creation);
    const start = sizes.slice(0, number - 1).reduce((total, size) => total + size, 0);
    const body = short ? new Uint8Array(100) : this.file.subarray(start, start + (sizes[number - 1] ?? 100));
    return call(apiPaths.filePart(number), { id: this.id, method: "PUT", headers: { "Content-Length": String(body.byteLength) }, body });
  }

  private say({ response, body, json }: CallResult): string {
    if (response.status === 204) return "204";
    if (response.headers.get("Content-Type") === "application/octet-stream") {
      return `${response.status} ${sameBytes(body as Uint8Array<ArrayBuffer>, this.file) ? "content" : "other bytes"}`;
    }
    const { id = null, ...rest } = json() as { id?: string };
    this.givenId ??= id;
    return [response.status, ...Object.values(rest).map((value) => this.names.get(value) ?? String(value))].join(" ");
  }
}
