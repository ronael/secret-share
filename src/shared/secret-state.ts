/**
 * Ce que la réponse du serveur veut dire pour qui demande où en est un secret, sans l'ouvrir :
 * le destinataire avant de le lire, ou l'expéditeur qui le suit.
 */
import { approximatePlainBytes } from "./layout";
import type { GoneReason, StatusResponse } from "./protocol";

/** Ce qu'on sait d'un secret qui attend : sa nature, son échéance, la taille approchée d'un fichier. */
export type SecretInfo =
  | { kind: "text"; expiresAt: number }
  | {
      kind: "file";
      expiresAt: number;
      /** À 64 Kio près : la vraie taille est chiffrée avec le nom. */
      approxBytes: number;
    };

/** `reason` null : le serveur n'en a pas trace. */
export type SecretState = { state: "sealed"; info: SecretInfo } | { state: "gone"; reason: GoneReason | null };

export function secretState(status: StatusResponse): SecretState {
  if (status.state === "gone") return { state: "gone", reason: status.reason ?? null };
  const { expiresAt } = status;
  const info: SecretInfo =
    status.kind === "file" ? { kind: "file", expiresAt, approxBytes: approximatePlainBytes(status.size ?? 0) } : { kind: "text", expiresAt };
  return { state: "sealed", info };
}
