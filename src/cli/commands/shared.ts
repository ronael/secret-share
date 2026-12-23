/** Ce que plusieurs commandes demandent de la même façon : une instance, un lien, une phrase de passe. */
import { normalizePassphrase } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import { EXIT, Failure } from "../exit";
import { type GivenLink, parseGivenLink, secureOrigin } from "../links";
import { sentence } from "../problems";
import type { Tools } from "./command";

/** Un lien tient en une centaine de caractères : ce qui dépasse n'en est pas un. */
const LINK_MAX_BYTES = 4096;

export type Link = Extract<GivenLink, { kind: "secret" | "follow" }>;

/** L'instance dont on se sert : celle de l'option, sinon celle de la variable, sinon le site. */
export function chosenSite(option: string | undefined, { env, texts }: Tools): string {
  const origin = secureOrigin(option ?? env.site ?? `https://${projectConfig.domain}`);
  if (origin === null) throw new Failure(EXIT.usage, texts.badSite);
  return origin;
}

async function pipedLink({ terminal }: Tools): Promise<string | null> {
  const bytes = await terminal.input(LINK_MAX_BYTES);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

/** Le lien donné en argument, sinon dans un tube, sinon demandé. Il est entier, et mène à une adresse sûre. */
export async function givenLink(argument: string | null, tools: Tools): Promise<Link> {
  const { terminal, texts } = tools;
  const text = argument ?? (await pipedLink(tools)) ?? (await terminal.askHidden(texts.link.ask)) ?? "";
  if (text.trim() === "") throw new Failure(EXIT.usage, texts.link.missing);
  const found = parseGivenLink(text);
  switch (found.kind) {
    case "damaged":
      throw new Failure(EXIT.damaged, sentence(found.follow ? texts.site.follow.end({ name: "damaged" }) : texts.site.open.end({ name: "invalid-link", reason: "damaged" })));
    case "newer":
      throw new Failure(EXIT.damaged, texts.link.newer);
    case "insecure":
      throw new Failure(EXIT.usage, texts.link.insecure);
    default:
      return found;
  }
}

/**
 * La phrase de passe que donne la variable d'environnement ; null si elle n'existe pas. Vide, elle
 * est refusée : c'est un script qui se trompe, et le secret partirait sans sa protection.
 */
export function passphraseFromEnv({ env, texts }: Tools): string | null {
  if (env.passphrase === undefined) return null;
  if (normalizePassphrase(env.passphrase) === "") throw new Failure(EXIT.passphrase, texts.passphrase.emptyVariable);
  return env.passphrase;
}
