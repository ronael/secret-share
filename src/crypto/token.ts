/** Un jeton : 32 octets que seul son détenteur connaît, et que le serveur reconnaît à leur empreinte. */
import { toBase64Url } from "../shared/base64url";
import type { Bytes } from "./bytes";

export interface Token {
  /** En base64url. Envoyé seulement au moment de s'en servir. */
  readonly token: string;
  /** SHA-256 du jeton, en base64url : tout ce que le serveur en garde. */
  readonly tokenHash: string;
}

export async function tokenOf(bytes: Bytes): Promise<Token> {
  return { token: toBase64Url(bytes), tokenHash: toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))) };
}
