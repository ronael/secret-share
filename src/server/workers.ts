/**
 * Ce que Cloudflare fournit au code du Worker et que Node n'a pas. La construction met ce fichier à
 * la place de « cloudflare:workers » (scripts/build-server.mjs) : src/worker/ ne change pas.
 */
import { timingSafeEqual } from "node:crypto";

/** Un objet reçoit son contexte et les services auxquels il est relié. */
class Bound {
  constructor(
    protected readonly ctx: unknown,
    protected readonly env: unknown,
  ) {}
}

export { Bound as DurableObject, Bound as WorkerEntrypoint };

// Cloudflare ajoute cette comparaison à WebCrypto.
Object.assign(crypto.subtle, { timingSafeEqual });
