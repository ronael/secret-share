/**
 * Les passkeys de ce site, par le navigateur (WebAuthn). Aucun compte ne s'ouvre, et personne ne
 * vérifie leur signature : la page ne leur demande que la valeur gardée avec elles, qui rend la clé
 * d'une demande (src/crypto/spare-key.ts). La fenêtre qui s'ouvre est celle du navigateur, ou d'un
 * gestionnaire de mots de passe qui répond à sa place.
 */
import { type Bytes, PASSKEY_VALUE_BYTES } from "../../../../crypto";
import { projectConfig } from "../../../../project/config/index";
import { PasskeyError } from "../../../core/passkey";
import type { PasskeyMaker } from "../ports";

/** Les signatures que savent faire les passkeys d'Apple et de Google (ES256), et d'anciens PC sous Windows (RS256). */
const ALGORITHMS = [-7, -257];

/** Les refus que ne changera aucun nouvel essai. Les autres viennent de la personne, ou du temps passé. */
const LASTING = new Set(["NotSupportedError", "SecurityError", "ConstraintError"]);

/** Une passkey de ce site a déjà servi dans ce navigateur : rien d'autre n'en est gardé. */
const USED_KEY = `${projectConfig.id}.passkey`;

const random = (): Bytes => crypto.getRandomValues(new Uint8Array(PASSKEY_VALUE_BYTES));

function hasOne(): boolean {
  try {
    return localStorage.getItem(USED_KEY) !== null;
  } catch {
    return false; // Stockage refusé par le navigateur : la personne en créera une autre.
  }
}

function remember(used: boolean): void {
  try {
    if (used) localStorage.setItem(USED_KEY, "1");
    else localStorage.removeItem(USED_KEY);
  } catch {
    // Tant pis : il lui sera proposé d'en créer une autre.
  }
}

/** Ouvre la fenêtre, et attend que la personne ait choisi. */
async function fromDevice(asked: () => Promise<Credential | null>): Promise<PublicKeyCredential> {
  let credential: Credential | null;
  try {
    credential = await asked();
  } catch (error) {
    throw new PasskeyError(error instanceof DOMException && LASTING.has(error.name) ? "unsupported" : "cancelled");
  }
  if (credential === null) throw new PasskeyError("cancelled");
  // Un gestionnaire peut répondre par un objet ordinaire : on n'en lit que ce dont on a besoin.
  return credential as PublicKeyCredential;
}

/** Les deux pages d'une demande s'en servent : `own` pour qui la fait, `read` pour qui la retrouve (answer/ports.ts). */
export class BrowserPasskeys implements PasskeyMaker {
  /** `nameNew` : le nom sous lequel le gestionnaire montrera une nouvelle passkey. */
  constructor(private readonly nameNew: () => string) {}

  readonly available = "PublicKeyCredential" in window;

  async own(): Promise<Bytes> {
    if (!hasOne()) return this.create();
    try {
      return await this.read();
    } catch (error) {
      // Elle a peut-être été supprimée depuis : au prochain essai, une neuve sera proposée.
      remember(false);
      throw error;
    }
  }

  /** Celle que la personne choisit parmi ses passkeys de ce site. */
  async read(): Promise<Bytes> {
    // Sans liste de passkeys connues : la norme oblige alors à rendre la valeur gardée avec elle.
    const publicKey: PublicKeyCredentialRequestOptions = { challenge: random(), rpId: window.location.hostname, userVerification: "preferred" };
    const { response } = await fromDevice(() => navigator.credentials.get({ publicKey }));
    const { userHandle } = response as AuthenticatorAssertionResponse;
    if (userHandle?.byteLength !== PASSKEY_VALUE_BYTES) throw new PasskeyError("unsupported");
    remember(true);
    return new Uint8Array(userHandle);
  }

  private async create(): Promise<Bytes> {
    // Tirée à chaque fois : la même remplacerait la passkey d'avant, et perdrait ses demandes.
    const value = random();
    const name = this.nameNew();
    const publicKey: PublicKeyCredentialCreationOptions = {
      challenge: random(),
      rp: { id: window.location.hostname, name: projectConfig.name.display },
      user: { id: value, name, displayName: name },
      pubKeyCredParams: ALGORITHMS.map((alg) => ({ type: "public-key", alg })),
      // Gardée chez la personne, avec sa valeur. Un gestionnaire déjà déverrouillé réclamerait
      // sinon son mot de passe maître : visage, empreinte ou code sont préférés, jamais exigés.
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "preferred" },
    };
    await fromDevice(() => navigator.credentials.create({ publicKey }));
    remember(true);
    return value;
  }
}
