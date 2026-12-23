/**
 * Une demande de secret : quelqu'un attend qu'une autre personne y dépose une réponse, le lien
 * chiffré d'un secret ordinaire, qui vit de son côté comme les autres. Le serveur n'en garde
 * que des données chiffrées et des empreintes (src/crypto/request.ts) : il ne sait ni qui
 * demande, ni qui répond, ni quel secret est la réponse.
 *
 * Elle occupe seule l'objet qui porte son identifiant, tiré au hasard comme celui d'un secret,
 * et sous une autre clé : chacun ignore l'autre. Ce n'est pas une classe de plus de Durable
 * Object, parce que Cloudflare interdirait alors de revenir à une version d'avant son ajout,
 * ce que fait le script de mise en ligne quand le site ne passe pas son contrôle.
 *
 * Une seule réponse est acceptée, la première. Ensuite, ou une fois la demande annulée ou
 * expirée, son lien ne sert plus à rien.
 */
import { projectConfig } from "../project/config/index";
import { fromBase64Url } from "../shared/base64url";
import type { RequestGoneReason } from "../shared/protocol";
import { sameBytes, sha256 } from "./digest";
import { tombstoneDeadline } from "./tombstone";

/** Ce que la page envoie, en base64url et déjà vérifié : des tailles fixes, et rien de lisible. */
export interface NewRequestInput {
  readonly ownerHash: string;
  readonly answerHash: string;
  readonly invitation: string;
  readonly keyring: string;
}

type LiveRequest = NewRequestInput & { readonly deadline: number } & (
    | { readonly state: "waiting" }
    | { readonly state: "answered"; readonly answer: string }
  );
type RequestRecord = LiveRequest | { readonly state: "gone"; readonly reason: RequestGoneReason; readonly deadline: number };

/** Plus de demande ; la raison est null quand il n'y en a pas trace. */
type RequestGone = { status: "gone"; reason: RequestGoneReason | null };
type Refused = { status: "bad-token" } | RequestGone;
export type RequestStatusResult = { status: "waiting"; expiresAt: number; invitation: string } | { status: "answered" } | RequestGone;
export type AnswerResult = { status: "answered" } | { status: "conflict" } | Refused;
export type CollectResult = ({ expiresAt: number; keyring: string } & ({ status: "waiting" } | { status: "answered"; answer: string })) | Refused;
export type CancelResult = { status: "answered" } | Refused;

/** L'empreinte d'un jeton : le serveur n'a gardé qu'elle. */
const printOf = (token: string) => sha256(fromBase64Url(token));

/** Clé du seul enregistrement d'une demande. */
export const REQUEST_KEY = "request";

/** Une demande attend ce temps-là ; puis sa réponse, aussi longtemps que le secret déposé. */
const LIFE_MS = projectConfig.limits.requestSeconds * 1000;

export class RequestDesk {
  constructor(private readonly storage: DurableObjectStorage) {}

  /** L'échéance de la demande créée ; null si l'objet a déjà servi. */
  async create(input: NewRequestInput): Promise<number | null> {
    if (this.load() !== null) return null;
    const deadline = Date.now() + LIFE_MS;
    await this.save({ ...input, state: "waiting", deadline });
    return deadline;
  }

  /** Ce que voit qui a reçu le lien. Lire n'écrit rien. */
  status(): RequestStatusResult {
    const found = this.current();
    if ("status" in found) return found;
    return found.state === "answered" ? { status: "answered" } : { status: "waiting", expiresAt: found.deadline, invitation: found.invitation };
  }

  /**
   * Dépose la réponse, une seule fois. La même, redéposée, est acceptée : la confirmation
   * s'était perdue en route. Un jeton faux ne coûte rien à personne.
   */
  async answer(token: string, answer: string): Promise<AnswerResult> {
    const found = this.allowed(await printOf(token), "answerHash");
    if ("status" in found) return found;
    if (found.state === "answered") return { status: found.answer === answer ? "answered" : "conflict" };
    await this.save({ ...found, state: "answered", answer, deadline: Date.now() + LIFE_MS });
    return { status: "answered" };
  }

  /** Ce que voit qui a demandé : de quoi refaire le lien à envoyer, et la réponse quand elle est là. */
  async collect(token: string): Promise<CollectResult> {
    const found = this.allowed(await printOf(token), "ownerHash");
    if ("status" in found) return found;
    const common = { expiresAt: found.deadline, keyring: found.keyring };
    return found.state === "answered" ? { status: "answered", ...common, answer: found.answer } : { status: "waiting", ...common };
  }

  /** Annule une demande qui attend. S'il y a déjà une réponse, elle reste : la page la montre. */
  async cancel(token: string): Promise<CancelResult> {
    const found = this.allowed(await printOf(token), "ownerHash");
    if ("status" in found) return found;
    if (found.state === "answered") return { status: "answered" };
    return this.end("cancelled");
  }

  /** Un lien signalé : la demande s'efface, réponse comprise. Null s'il n'y en a jamais eu ici. */
  async neutralize(): Promise<{ erased: boolean; reason: RequestGoneReason | null } | null> {
    if (this.load() === null) return null;
    const found = this.current();
    if ("status" in found) return { erased: false, reason: found.reason };
    return { erased: true, reason: (await this.end("cancelled")).reason };
  }

  /** L'échéance sonne. Faux s'il n'y a pas de demande ici : c'est celle d'un secret. */
  async alarm(): Promise<boolean> {
    const record = this.load();
    if (record === null) return false;
    if (Date.now() < record.deadline) await this.storage.setAlarm(record.deadline);
    // Fin de la pierre tombale : l'objet n'a plus rien en stockage, il cesse d'exister.
    else if (record.state === "gone") await this.storage.deleteAll();
    else await this.end("expired");
    return true;
  }

  /** La demande si elle court encore, sinon pourquoi elle n'est plus là, que l'alarme ait déjà sonné ou non. */
  private current(): LiveRequest | RequestGone {
    const record = this.load();
    if (record === null) return { status: "gone", reason: null };
    if (record.state === "gone") return { status: "gone", reason: record.reason };
    return Date.now() < record.deadline ? record : { status: "gone", reason: "expired" };
  }

  /**
   * La demande si le jeton de cette empreinte y donne droit, sinon la réponse à faire. Rien
   * d'asynchrone, de cette lecture à l'écriture qui suit : deux réponses arrivées ensemble
   * trouveraient sinon toutes deux la demande libre, et la seconde remplacerait la première.
   */
  private allowed(presented: Uint8Array<ArrayBuffer>, hash: "ownerHash" | "answerHash"): LiveRequest | Refused {
    const found = this.current();
    if ("status" in found || sameBytes(presented, fromBase64Url(found[hash]))) return found;
    return { status: "bad-token" };
  }

  /** Il n'en reste que la raison, le temps de la dire à qui arrive trop tard. */
  private async end(reason: RequestGoneReason): Promise<RequestGone> {
    await this.save({ state: "gone", reason, deadline: tombstoneDeadline(Date.now()) });
    return { status: "gone", reason };
  }

  private load(): RequestRecord | null {
    return this.storage.kv.get<RequestRecord>(REQUEST_KEY) ?? null;
  }

  private async save(record: RequestRecord): Promise<void> {
    this.storage.kv.put(REQUEST_KEY, record);
    await this.storage.setAlarm(record.deadline);
  }
}
