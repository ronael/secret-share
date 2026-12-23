/**
 * Les passkeys, par le navigateur (WebAuthn). La fenêtre qui s'ouvre est la sienne, ou celle d'un
 * gestionnaire de mots de passe qui répond à sa place. La page ne voit que des signatures.
 *
 * Un visage, une empreinte ou un code sont préférés, jamais exigés : un gestionnaire déjà déverrouillé
 * réclamerait sinon son mot de passe maître à chaque entrée.
 */
import { projectConfig } from "../../../../../project/config/index";
import { fromBase64Url, toBase64Url } from "../../../../../shared/base64url";
import { PASSKEY_ALGORITHMS } from "../../../../protocol";
import { type Challenge, EntranceError, type NewPasskey, type PasskeyDevice, type SignedChallenge } from "../ports";

/** Toujours le même : là où on le garde, une nouvelle passkey du tableau peut donc remplacer l'ancienne. */
const OWNER = new TextEncoder().encode("dashboard");

/** Les refus que ne changera aucun nouvel essai. Les autres viennent de la personne, ou du temps passé. */
const LASTING = new Set(["NotSupportedError", "SecurityError", "ConstraintError"]);

async function fromDevice(asked: () => Promise<Credential | null>): Promise<PublicKeyCredential> {
  if (!("PublicKeyCredential" in window)) throw new EntranceError("unsupported");
  try {
    return (await asked()) as PublicKeyCredential;
  } catch (error) {
    throw new EntranceError(error instanceof DOMException && LASTING.has(error.name) ? "unsupported" : "cancelled");
  }
}

const written = (bytes: ArrayBuffer) => toBase64Url(new Uint8Array(bytes));

export class BrowserPasskeys implements PasskeyDevice {
  async sign({ challenge, rpId }: Challenge): Promise<SignedChallenge> {
    // Sans liste de passkeys connues, c'est celle de cette adresse qui est proposée.
    const publicKey: PublicKeyCredentialRequestOptions = { challenge: fromBase64Url(challenge), rpId, userVerification: "preferred" };
    const { id, response } = await fromDevice(() => navigator.credentials.get({ publicKey }));
    const { authenticatorData, clientDataJSON, signature } = response as AuthenticatorAssertionResponse;
    return { id, authenticatorData: written(authenticatorData), clientData: written(clientDataJSON), signature: written(signature) };
  }

  async create({ challenge, rpId }: Challenge, name: string): Promise<NewPasskey> {
    const publicKey: PublicKeyCredentialCreationOptions = {
      challenge: fromBase64Url(challenge),
      rp: { id: rpId, name: projectConfig.name.display },
      user: { id: OWNER, name, displayName: name },
      pubKeyCredParams: PASSKEY_ALGORITHMS.map((alg) => ({ type: "public-key", alg })),
      // Gardée chez la personne : elle entrera sans rien taper, pas même un nom.
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    };
    const { response } = await fromDevice(() => navigator.credentials.create({ publicKey }));
    const { attestationObject, clientDataJSON } = response as AuthenticatorAttestationResponse;
    return { attestation: written(attestationObject), clientData: written(clientDataJSON) };
  }

  forget(rpId: string, credentialId: string): void {
    // Un service rendu à qui la garde : s'il ne sait pas, ou refuse, rien ne change ici.
    PublicKeyCredential.signalUnknownCredential?.({ rpId, credentialId }).catch(() => undefined);
  }
}
