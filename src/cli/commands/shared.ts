/** Ce que plusieurs commandes demandent de la même façon : une instance, un lien, une phrase de passe. */
import { normalizePassphrase } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import { EXIT, Failure } from "../exit";
import { type Link, type LinkKind, parseGivenLink, secureOrigin } from "../links";
import type { Messages } from "../messages/index";
import { explain, sentence } from "../problems";
import type { Tools } from "./command";

/** Un lien tient en une centaine de caractères : ce qui dépasse n'en est pas un. */
const LINK_MAX_BYTES = 4096;

/** L'instance dont on se sert : celle de l'option, sinon celle de la variable, sinon le site. */
export function chosenSite(option: string | undefined, { env, texts }: Tools): string {
  const origin = secureOrigin(option ?? env.site ?? `https://${projectConfig.domain}`);
  if (origin === null) throw new Failure(EXIT.usage, option === undefined ? texts.badSiteVariable : texts.badSite);
  return origin;
}

/** Ce lien, seul sur la sortie standard. Si elle n'en veut pas, `otherwise` dit ce qui existe déjà, et comment y revenir. */
export async function giveLink(link: string, otherwise: string, tools: Tools): Promise<void> {
  await tools.terminal.result(`${link}\n`).catch((error: unknown) => {
    const { exit, message } = explain(error, tools);
    throw new Failure(exit, `${message}\n${otherwise}`);
  });
}

/** Le lien mène où il veut : on le dit quand ce n'est pas là qu'on s'attendait à aller. */
function sayWhereItLeads({ origin }: Link, tools: Tools): void {
  const site = chosenSite(undefined, tools);
  if (origin !== site) tools.terminal.say(tools.texts.link.elsewhere(new URL(origin).host, new URL(site).host));
}

function damagedLink(kind: LinkKind, { site }: Messages): string {
  switch (kind) {
    case "secret":
      return sentence(site.open.end({ name: "invalid-link", reason: "damaged" }));
    case "follow":
      return sentence(site.follow.end({ name: "damaged" }));
    case "request":
      return sentence(site.answer.end({ name: "damaged" }));
    case "owner":
      return sentence(site.ask.end({ name: "damaged" }));
  }
}

/**
 * Le lien donné, ou demandé si `text` est null. Il est entier, mène à une adresse sûre, et sert à
 * ce que fait la commande : `others` dit ce qu'est un lien d'une autre sorte, et quoi en faire.
 * S'il mène à une autre instance, la personne le sait avant que rien n'y parte.
 */
export async function wantedLink<Other extends LinkKind = never>(
  text: string | null,
  others: Readonly<Record<Other, string>>,
  tools: Tools,
): Promise<Exclude<Link, { kind: Other }>> {
  const { terminal, texts } = tools;
  const given = text ?? (await terminal.askHidden(texts.link.ask)) ?? "";
  if (given.trim() === "") throw new Failure(EXIT.usage, texts.link.missing);
  const found = parseGivenLink(given);
  switch (found.kind) {
    case "damaged":
      throw new Failure(EXIT.damaged, damagedLink(found.as, texts));
    case "newer":
      throw new Failure(EXIT.damaged, texts.link.newer);
    case "insecure":
      throw new Failure(EXIT.usage, texts.link.insecure);
    default: {
      const other = (others as Partial<Record<LinkKind, string>>)[found.kind];
      if (other !== undefined) throw new Failure(EXIT.usage, other);
      sayWhereItLeads(found, tools);
      return found as Exclude<Link, { kind: Other }>;
    }
  }
}

/** Le lien en argument, sinon dans un tube ; null s'il reste à le demander. */
export async function linkFrom([given]: readonly string[], { terminal }: Tools): Promise<string | null> {
  if (given !== undefined) return given;
  const bytes = await terminal.input(LINK_MAX_BYTES);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

/**
 * La phrase de passe d'un script ne part que vers l'instance qu'il a choisie. Qui a fabriqué un
 * lien en connaît la clé : sur un serveur à lui, ce qu'il recevrait suffirait à essayer des phrases
 * jusqu'à trouver celle-ci, qui protège sans doute d'autres liens.
 */
export function keepPassphraseHome({ origin }: Link, tools: Tools): void {
  const { env, texts } = tools;
  if (env.passphrase !== undefined && origin !== chosenSite(undefined, tools)) throw new Failure(EXIT.usage, texts.passphrase.elsewhere);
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
