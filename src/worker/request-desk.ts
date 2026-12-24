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
 * expirée, son lien ne sert plus à rien, sauf à qui l'a faite : une passkey ou une phrase de
 * passe peuvent lui rendre sa clé (src/crypto/spare-key.ts).
 */
import { projectConfig } from "../project/config/index";
import { fromBase64Url } from "../shared/base64url";
import type { NewRequestRequest, RequestGoneReason, SpareKey, SpareKeys } from "../shared/protocol";
import { sameBytes, sha256 } from "./digest";
import { tombstoneDeadline } from "./tombstone";

/** Les doubles de la clé du lien privé, déposés après coup par qui a fait la demande. */
interface SpareKeyRecords {
  readonly passkey?: string;
  /** « spent » : les essais sont épuisés, et ce double est effacé. Il reste à le dire à qui comptait dessus. */
  readonly passphrase?: { readonly spareKey: string; readonly tokenHash: string; readonly attemptsLeft: number } | "spent";
  /**
   * Les essais qui restaient à chaque phrase remplacée ou épuisée, sous l'empreinte de son jeton : elle en regagnerait
   * sinon cinq en revenant. `usesLeft` borne cette liste. Elle est à part pour que la version d'avant, si elle revient
   * en ligne, lise encore `passphrase`.
   */
  readonly formerPhrases?: Readonly<Record<string, number>>;
  /** Dépôts et essais encore permis ; absent tant qu'il n'y en a eu aucun. */
  readonly usesLeft?: number;
}

type LiveRequest = NewRequestRequest & SpareKeyRecords & { readonly deadline: number } & (
    | { readonly state: "waiting" }
    | { readonly state: "answered"; readonly answer: string }
  );
type RequestRecord = LiveRequest | { readonly state: "gone"; readonly reason: RequestGoneReason; readonly deadline: number };

/** Plus de demande ; la raison est null quand il n'y en a pas trace. */
type RequestGone = { status: "gone"; reason: RequestGoneReason | null };
type Refused = { status: "bad-token" } | RequestGone;
export type RequestStatusResult = (SpareKeys & ({ status: "waiting"; expiresAt: number; invitation: string } | { status: "answered" })) | RequestGone;
export type AnswerResult = { status: "answered" } | { status: "conflict" } | Refused;
export type CollectResult =
  | (SpareKeys & { expiresAt: number; keyring: string } & ({ status: "waiting" } | { status: "answered"; answer: string }))
  | Refused;
export type CancelResult = { status: "answered" } | Refused;
export type SpareKeyResult = { status: "kept" | "conflict" } | Refused;
export type UnlockResult = { status: "unlocked"; spareKey: string } | { status: "bad-token"; attemptsLeft: number } | RequestGone;

/** L'empreinte d'un jeton : le serveur n'a gardé qu'elle. */
const printOf = (token: string) => sha256(fromBase64Url(token));

/** Jetons de phrase faux avant que le double de la clé ne s'efface : autant que pour ouvrir un secret. */
const ATTEMPTS = projectConfig.limits.openAttempts;

/** Ce qu'il restera à cette demande de dépôts et d'essais, après celui-ci. */
const usesLeftAfter = ({ usesLeft = projectConfig.limits.spareKeyUses }: SpareKeyRecords): number => usesLeft - 1;

/** Les essais qui restent à chaque phrase déjà déposée, celle du moment comprise. */
function attemptsByPhrase({ passphrase, formerPhrases = {} }: SpareKeyRecords): Readonly<Record<string, number>> {
  return passphrase === undefined || passphrase === "spent" ? formerPhrases : { ...formerPhrases, [passphrase.tokenHash]: passphrase.attemptsLeft };
}

/** Clé du seul enregistrement d'une demande. */
export const REQUEST_KEY = "request";

/** Une demande attend ce temps-là ; puis sa réponse, aussi longtemps que le secret déposé. */
const LIFE_MS = projectConfig.limits.requestSeconds * 1000;

/** Par quoi on peut revenir. Le double de la phrase ne sort que contre son jeton : ici, on dit seulement s'il est là, ou s'il n'y est plus. */
function spareKeysOf({ passkey, passphrase }: SpareKeyRecords): SpareKeys {
  return { ...(passkey === undefined ? {} : { passkey }), ...(passphrase === undefined ? {} : { passphrase: passphrase !== "spent" }) };
}

export class RequestDesk {
  constructor(private readonly storage: DurableObjectStorage) {}

  /** L'échéance de la demande créée ; null si l'objet a déjà servi. */
  async create(input: NewRequestRequest): Promise<number | null> {
    if (this.load() !== null) return null;
    const deadline = Date.now() + LIFE_MS;
    await this.save({ ...input, state: "waiting", deadline });
    return deadline;
  }

  /** Ce que voit qui a reçu le lien. Lire n'écrit rien, tant que la demande court. */
  status(): RequestStatusResult {
    const found = this.current();
    if ("status" in found) return found;
    const ways = spareKeysOf(found);
    return found.state === "answered" ? { status: "answered", ...ways } : { status: "waiting", expiresAt: found.deadline, invitation: found.invitation, ...ways };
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
    const common = { expiresAt: found.deadline, keyring: found.keyring, ...spareKeysOf(found) };
    return found.state === "answered" ? { status: "answered", ...common, answer: found.answer } : { status: "waiting", ...common };
  }

  /** Annule une demande qui attend. S'il y a déjà une réponse, elle reste : la page la montre. */
  async cancel(token: string): Promise<CancelResult> {
    const found = this.allowed(await printOf(token), "ownerHash");
    if ("status" in found) return found;
    if (found.state === "answered") return { status: "answered" };
    return this.end("cancelled");
  }

  /**
   * Garde un double de la clé du lien privé, à la place de celui de la même sorte. Déjà là, ou refait pour la même
   * phrase, il n'écrit rien. Une phrase qui revient n'y regagne aucun essai. « conflict » : elle a usé les siens, ou
   * la demande, ses dépôts.
   */
  async keepSpareKey(token: string, spare: SpareKey): Promise<SpareKeyResult> {
    const found = this.allowed(await printOf(token), "ownerHash");
    if ("status" in found) return found;
    const { spareKey } = spare;
    const { passkey, passphrase } = found;
    const isKept = spare.kind === "passkey" ? passkey === spareKey : passphrase !== "spent" && passphrase?.tokenHash === spare.tokenHash;
    if (isKept) return { status: "kept" };
    const formerPhrases = attemptsByPhrase(found);
    const attemptsLeft = spare.kind === "passkey" ? ATTEMPTS : (formerPhrases[spare.tokenHash] ?? ATTEMPTS);
    const usesLeft = usesLeftAfter(found);
    // Un dépôt accepté laisse toujours de quoi faire les essais d'une phrase.
    if (attemptsLeft === 0 || usesLeft < ATTEMPTS) return { status: "conflict" };
    await this.save({
      ...found,
      usesLeft,
      ...(spare.kind === "passkey" ? { passkey: spareKey } : { passphrase: { spareKey, tokenHash: spare.tokenHash, attemptsLeft }, formerPhrases }),
    });
    return { status: "kept" };
  }

  /**
   * Rend le double de la clé contre le jeton de la phrase de passe. Le dernier jeton faux l'efface, comme
   * le dernier essai que permet la demande : cette phrase n'ouvre plus rien, mais la demande reste, avec
   * son lien privé et sa passkey.
   */
  async unlock(token: string): Promise<UnlockResult> {
    const presented = await printOf(token);
    const found = this.current();
    if ("status" in found) return found;
    const { passphrase } = found;
    if (passphrase === undefined || passphrase === "spent") return { status: "bad-token", attemptsLeft: 0 };
    const { spareKey, tokenHash } = passphrase;
    const isRight = sameBytes(presented, fromBase64Url(tokenHash));
    const usesLeft = usesLeftAfter(found);
    const attemptsLeft = Math.min(passphrase.attemptsLeft - (isRight ? 0 : 1), usesLeft);
    // Tout essai s'écrit avant d'avoir sa réponse, le bon comme un faux : un objet qui ne peut plus écrire les refuse
    // donc tous pareil. Seul le bon répondrait sinon encore, et les faux, que rien ne compterait, n'auraient plus de fin.
    const next: SpareKeyRecords = attemptsLeft > 0 ? { passphrase: { ...passphrase, attemptsLeft } } : { passphrase: "spent", formerPhrases: { ...found.formerPhrases, [tokenHash]: 0 } };
    await this.save({ ...found, usesLeft, ...next });
    return isRight ? { status: "unlocked", spareKey } : { status: "bad-token", attemptsLeft };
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

  /**
   * La demande si elle court encore, sinon pourquoi elle n'est plus là, que l'alarme ait déjà sonné ou non. Échue,
   * elle s'efface ici si l'alarme ne l'a pas fait, comme un secret (`SecretBox.gone`) : dans ce même tour, avant que
   * la réponse parte.
   */
  private current(): LiveRequest | RequestGone {
    const record = this.load();
    if (record === null) return { status: "gone", reason: null };
    const isLate = Date.now() >= record.deadline;
    if (isLate) this.alarm().catch(() => undefined);
    if (record.state === "gone") return { status: "gone", reason: record.reason };
    return isLate ? { status: "gone", reason: "expired" } : record;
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

  /**
   * L'alarme ne se remet que si l'échéance change : la remettre compte comme une écriture, et chaque
   * double déposé ou essayé en coûterait deux.
   */
  private async save(record: RequestRecord): Promise<void> {
    const before = this.load()?.deadline;
    this.storage.kv.put(REQUEST_KEY, record);
    if (record.deadline !== before) await this.storage.setAlarm(record.deadline);
  }
}
