/**
 * Le portier du tableau de bord : un seul Durable Object, qui connaît la passkey et décide qui entre.
 *
 * Il garde la moitié publique de la passkey, les empreintes des sessions ouvertes et la clé qui
 * marque ses défis : rien de tout cela ne permet d'entrer à sa place. Qui n'a ni la passkey, ni un
 * lien de création ne lui fait rien écrire.
 *
 * Il n'y a qu'une passkey à la fois. En créer une autre, avec un nouveau lien, remplace la première
 * et ferme les sessions ouvertes : c'est aussi ce qu'il faut faire quand un appareil est perdu.
 *
 * Concurrence : une autre demande peut s'intercaler pendant un calcul de WebCrypto. Ce qui ne doit
 * servir qu'une fois (un défi, un lien) est donc revérifié après, juste avant d'écrire.
 */
import { DurableObject } from "cloudflare:workers";
import { dashboardConfig } from "../../project/config/index";
import { fromBase64Url, toBase64Url } from "../../shared/base64url";
import { sameBytes, sha256 } from "../../worker/digest";
import { CLOCK_SKEW_MS, type Setup } from "../setup-link";
import { challengeDate, newChallenge, newChallengeKey } from "./challenge";
import { createdPasskey, type NewPasskey, type Passkey, type Place, type SignedChallenge, signedChallenge } from "./passkey";

type Bytes = Uint8Array<ArrayBuffer>;

interface Session {
  /** Empreinte du jeton que garde le navigateur. */
  readonly hash: Bytes;
  readonly endsAt: number;
}

export type EnterResult =
  | { readonly status: "open"; readonly token: string }
  /** Cette passkey n'est pas, ou n'est plus, celle du tableau. */
  | { readonly status: "unknown" }
  /** La signature ne tient pas, ou le défi a déjà servi ou trop attendu. */
  | { readonly status: "refused" };

export type CreateResult =
  | { readonly status: "open"; readonly token: string }
  /** Le lien n'est pas le bon, a déjà servi ou a expiré. */
  | { readonly status: "link-over" }
  | { readonly status: "refused" };

const PASSKEY = "passkey";
const SESSIONS = "sessions";
const CHALLENGE_KEY = "challenge-key";
/** Quand a été posé le dernier défi qui a ouvert : aucun d'avant, ni lui, n'ouvrira plus. */
const LAST_CHALLENGE = "last-challenge";
/** Empreinte du code du dernier lien qui a créé une passkey. */
const USED_CODE = "used-code";
/** Quand ce lien expire : aucun plus ancien ne créera plus de passkey. Un tableau déjà en ligne a pu n'en garder que l'empreinte. */
const USED_EXPIRES_AT = "used-expires-at";

export class Doorkeeper extends DurableObject {
  /** Un défi à signer pour entrer ; null tant que le tableau n'a aucune passkey. */
  async challengeToEnter(): Promise<string | null> {
    return this.passkey() === undefined ? null : newChallenge(this.challengeKey(), Date.now());
  }

  /** Un défi à signer pour créer la passkey ; null si ce lien ne le permet pas, ou plus. */
  async challengeToCreate(code: string, setup: Setup | null): Promise<string | null> {
    return (await this.accepts(code, setup)) ? newChallenge(this.challengeKey(), Date.now()) : null;
  }

  async enter(signed: SignedChallenge, place: Place): Promise<EnterResult> {
    const passkey = this.passkey();
    if (passkey?.id !== signed.id) return { status: "unknown" };
    const date = await this.dateOf(await signedChallenge(signed, passkey, place));
    const session = await this.newSession();
    const { kv } = this.ctx.storage;
    // Rien d'asynchrone d'ici à l'écriture : deux demandes ne se servent pas du même défi, et une
    // passkey remplacée entre-temps n'ouvre plus rien.
    if (date === null || date <= (kv.get<number>(LAST_CHALLENGE) ?? 0) || this.passkey()?.id !== passkey.id) return { status: "refused" };
    kv.put(LAST_CHALLENGE, date);
    kv.put(SESSIONS, [...this.sessions(), session.kept]);
    return { status: "open", token: session.token };
  }

  /** Enregistre la passkey à la place de la précédente, et ouvre une session à qui vient de la créer. */
  async create(code: string, setup: Setup | null, created: NewPasskey, place: Place): Promise<CreateResult> {
    if (setup === null || !(await this.accepts(code, setup))) return { status: "link-over" };
    const answer = await createdPasskey(created, place);
    if (answer === null || (await this.dateOf(answer.challenge)) === null) return { status: "refused" };
    const session = await this.newSession();
    // Rien d'asynchrone d'ici à l'écriture : un lien ne crée qu'une passkey, même ouvert deux fois.
    if (this.isUsed(setup)) return { status: "link-over" };
    const { kv } = this.ctx.storage;
    kv.put(USED_CODE, setup.codeHash);
    kv.put(USED_EXPIRES_AT, setup.expiresAt);
    kv.put(PASSKEY, answer.passkey);
    kv.put(SESSIONS, [session.kept]);
    return { status: "open", token: session.token };
  }

  async isOpen(token: string): Promise<boolean> {
    const hash = await sha256(token);
    return this.sessions().some((session) => sameBytes(session.hash, hash));
  }

  /** Ferme la session de ce navigateur, et elle seule. */
  async leave(token: string): Promise<void> {
    const hash = await sha256(token);
    const sessions = this.sessions();
    const others = sessions.filter((session) => !sameBytes(session.hash, hash));
    if (others.length < sessions.length) this.ctx.storage.kv.put(SESSIONS, others);
  }

  private passkey(): Passkey | undefined {
    return this.ctx.storage.kv.get<Passkey>(PASSKEY);
  }

  /** Celles qui durent encore : les autres disparaissent à la prochaine entrée. */
  private sessions(): readonly Session[] {
    return (this.ctx.storage.kv.get<readonly Session[]>(SESSIONS) ?? []).filter(({ endsAt }) => endsAt > Date.now());
  }

  private async newSession(): Promise<{ token: string; kept: Session }> {
    const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    return { token, kept: { hash: await sha256(token), endsAt: Date.now() + dashboardConfig.sessionSeconds * 1000 } };
  }

  /** La clé qui marque les défis, tirée au premier qui sert. */
  private challengeKey(): Bytes {
    const { kv } = this.ctx.storage;
    const known = kv.get<Bytes>(CHALLENGE_KEY);
    if (known !== undefined) return known;
    const key = newChallengeKey();
    kv.put(CHALLENGE_KEY, key);
    return key;
  }

  /** Quand ce défi a été posé ; null s'il manque, n'est pas de nous ou a trop attendu. */
  private async dateOf(challenge: string | null): Promise<number | null> {
    return challenge === null ? null : challengeDate(this.challengeKey(), challenge, Date.now());
  }

  /** Ce lien a servi, ou un plus récent que lui : une demande reçue avant que le réglage change porte encore l'ancien. */
  private isUsed({ codeHash, expiresAt }: Setup): boolean {
    const { kv } = this.ctx.storage;
    return kv.get(USED_CODE) === codeHash || expiresAt < (kv.get<number>(USED_EXPIRES_AT) ?? 0);
  }

  /**
   * Le bon code, dans l'heure. Le réglage dit lui-même quand il expire : écrit avec un jeton Cloudflare volé, et non
   * par `pnpm passkey`, il dirait « dans des années », et servirait encore une fois ce jeton révoqué.
   */
  private async accepts(code: string, setup: Setup | null): Promise<boolean> {
    const now = Date.now();
    const latest = now + dashboardConfig.setupLinkSeconds * 1000 + CLOCK_SKEW_MS;
    if (setup === null || now > setup.expiresAt || setup.expiresAt > latest || this.isUsed(setup)) return false;
    return sameBytes(await sha256(code), fromBase64Url(setup.codeHash));
  }
}
