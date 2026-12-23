/**
 * Le vrai service, aux ordres du modèle : joue une action sur le Worker et ses objets, comme une
 * page, le tableau de bord ou l'horloge, et rend la réponse dans les mots du modèle.
 */
import { createExecutionContext, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";
import { toBase64Url } from "../../../src/shared/base64url";
import { ANSWER_BYTES, INVITATION_BYTES, KEYRING_BYTES, TEXT_CIPHERTEXT_BYTES } from "../../../src/shared/layout";
import { apiPaths } from "../../../src/shared/protocol";
import { sameBytes, sha256 } from "../../../src/worker/digest";
import { Operations } from "../../../src/worker/index";
import { REQUEST_KEY } from "../../../src/worker/request-desk";
import { RECORD_KEY } from "../../../src/worker/secret-box";
import { call, type CallResult, postJson, randomToken, stubFor } from "../support";
import { ObedientBucket, OUTAGE } from "./bucket";
import { type Action, type Creation, fileSize, isFile, lifetime, partSizes } from "./world";

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

/**
 * Le service ne lit pas ce qu'il transporte : n'importe quels octets passent pour chiffrés. Ceux-ci
 * ne se répètent pas d'un bloc à l'autre, et chaque suite change les premiers.
 */
const CONTENT = new Uint8Array(fileSize("create file2 1h")).map((_, index) => index % 251);
const TEXT = toBase64Url(CONTENT.subarray(0, TEXT_CIPHERTEXT_BYTES));

interface Token {
  readonly token: string;
  readonly hash: string;
}

async function newToken(): Promise<Token> {
  const bytes = random(32);
  return { token: toBase64Url(bytes), hash: toBase64Url(await sha256(bytes)) };
}

export class Service {
  readonly bucket = new ObedientBucket();
  private givenId: string | null = null;
  private readonly pages: Readonly<Record<string, string>> = { A: randomToken(), B: randomToken(), C: randomToken() };
  private readonly text = toBase64Url(random(30)) + TEXT.slice(40);
  private readonly file: Uint8Array<ArrayBuffer>;
  private readonly sealed = { invitation: toBase64Url(random(INVITATION_BYTES)), keyring: toBase64Url(random(KEYRING_BYTES)) };
  private readonly answers: Readonly<Record<string, string>> = { 1: toBase64Url(random(ANSWER_BYTES)), 2: toBase64Url(random(ANSWER_BYTES)) };
  /** Comment dire dans une réponse les longues valeurs tirées au hasard. */
  private readonly names = new Map<unknown, string>([
    [this.text, "content"],
    [this.sealed.invitation, "invitation"],
    [this.sealed.keyring, "keyring"],
    [this.answers["1"], "answer1"],
    [this.answers["2"], "answer2"],
  ]);

  /** `owner` : la page qui a créé le secret ou la demande. `guest` : celle qui en a reçu le lien. */
  private constructor(
    private readonly creation: Creation,
    private readonly owner: Token,
    private readonly guest: Token,
  ) {
    this.file = CONTENT.subarray(0, isFile(creation) ? fileSize(creation) : 0);
    crypto.getRandomValues(this.file.subarray(0, 16));
  }

  static async open(creation: Creation): Promise<Service> {
    return new Service(creation, await newToken(), await newToken());
  }

  /** L'identifiant du secret ou de la demande : R2 le reçoit dans sa clé, avant même que la page l'apprenne. */
  get id(): string | null {
    return this.givenId ?? this.bucket.key?.slice(2) ?? null;
  }

  /** Joue une action et dit la réponse en quelques mots. */
  async perform(action: Action): Promise<string> {
    const [verb = "", first = "", second = ""] = action.split(" ");
    if (verb === "clock") {
      vi.setSystemTime(Date.now() + Number(first));
      return "";
    }
    if (verb === "r2") {
      this.bucket.plan = first;
      return "";
    }
    if (verb === "create") return this.create(first);
    const { id } = this;
    if (id === null) return "";
    const right = ({ token }: Token) => (action.endsWith(" wrong") ? randomToken() : token);
    switch (verb) {
      case "part":
        return this.say(this.sendPart(id, Number(first), second === "short"));
      case "complete":
        return this.say(call(apiPaths.fileComplete, { id, method: "POST" }));
      case "status":
        return this.say(call(apiPaths.status, { id, origin: null }));
      case "open":
        return this.say(postJson(apiPaths.open, { token: right(this.guest), readerToken: this.pages[first] }, { id }));
      case "download":
        return this.say(call(apiPaths.download, { id, headers: { Authorization: `Bearer ${this.pages[first]}` } }));
      case "received":
        return this.say(postJson(apiPaths.received, { readerToken: this.pages[first] }, { id }));
      case "withdraw":
        return this.say(postJson(apiPaths.withdraw, { followToken: right(this.owner) }, { id }));
      case "look":
        return this.say(call(apiPaths.requestStatus, { id, origin: null }));
      case "answer":
        return this.say(postJson(apiPaths.requestAnswer, { token: right(this.guest), answer: this.answers[first] }, { id }));
      case "collect":
        return this.say(postJson(apiPaths.requestCollect, { token: right(this.owner) }, { id }));
      case "cancel":
        return this.say(postJson(apiPaths.requestCancel, { token: right(this.owner) }, { id }));
      case "neutralize":
        return new Operations(createExecutionContext(), env).neutralize(id).then(({ erased, reason }) => `${erased} ${reason}`, () => "threw");
      case "ring":
        return runDurableObjectAlarm(stubFor(id)).then((rang) => (rang ? "rang" : "silent"), () => "threw");
      case "crash":
        await runInDurableObject(stubFor(id), (_instance, state) => state.abort(OUTAGE)).catch(() => undefined);
        this.bucket.forgetObject();
        return "";
      default:
        throw new Error(`action inconnue : ${action}`);
    }
  }

  /** Ce que garde l'objet à cette adresse : l'heure de son alarme, et le nom de chaque donnée. */
  kept(id: string): Promise<{ alarm: number | null; fields: string[] }> {
    return runInDurableObject(stubFor(id), async (_instance, { storage }) => {
      const records = [RECORD_KEY, REQUEST_KEY].flatMap((key) => Object.entries(storage.kv.get<object>(key) ?? {}));
      return { alarm: await storage.getAlarm(), fields: records.flatMap(([name, value]) => (value === null ? [] : [name])) };
    });
  }

  private async create(kind: string): Promise<string> {
    if (kind === "request") return this.say(postJson(apiPaths.newRequest, { ownerHash: this.owner.hash, answerHash: this.guest.hash, ...this.sealed }));
    const common = { tokenHash: this.guest.hash, ttlSeconds: lifetime(this.creation) / 1000, followHash: this.creation.endsWith("unfollowed") ? null : this.owner.hash };
    if (kind === "text") return this.say(postJson(apiPaths.newText, { ...common, ciphertext: this.text }));
    return this.say(postJson(apiPaths.newFile, { ...common, size: this.file.byteLength, partCount: partSizes(this.creation).length }));
  }

  private sendPart(id: string, number: number, short: boolean): Promise<CallResult> {
    const sizes = partSizes(this.creation);
    const start = sizes.slice(0, number - 1).reduce((total, size) => total + size, 0);
    const body = short ? new Uint8Array(100) : this.file.subarray(start, start + (sizes[number - 1] ?? 100));
    return call(apiPaths.filePart(number), { id, method: "PUT", headers: { "Content-Length": String(body.byteLength) }, body });
  }

  private async say(calling: Promise<CallResult>): Promise<string> {
    const { response, body, json } = await calling;
    if (response.status === 204) return "204";
    if (response.headers.get("Content-Type") === "application/octet-stream") {
      return `${response.status} ${sameBytes(body as Uint8Array<ArrayBuffer>, this.file) ? "content" : "other bytes"}`;
    }
    const { id, ...rest } = json() as { id?: string };
    if (id !== undefined) this.givenId = id;
    return [response.status, ...Object.values(rest).map((value) => this.names.get(value) ?? String(value))].join(" ");
  }
}
