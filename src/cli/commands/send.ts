import { isShortPassphrase } from "../../client/features/create/problems";
import { suggestPassphrase } from "../../client/features/create/passphrase";
import type { CreatedSecret } from "../../client/features/create/usecases/create-secret";
import { normalizePassphrase } from "../../crypto";
import { EXIT, Failure } from "../exit";
import { DEFAULT_TTL, TTL_SECONDS } from "../ttl";
import type { Command, Tools } from "./command";
import { contentToSend, deposit } from "./sending";
import { chosenSite, passphraseFromEnv } from "./shared";

interface Chosen {
  passphrase: string;
  /** Tirée au hasard : la personne ne l'a pas encore vue. */
  suggested: boolean;
}

async function choosePassphrase({ terminal, texts }: Tools): Promise<Chosen> {
  for (;;) {
    const passphrase = await terminal.askHidden(texts.passphrase.choose);
    if (passphrase === null) throw new Failure(EXIT.passphrase, texts.passphrase.nobody);
    if (normalizePassphrase(passphrase) === "") return { passphrase: suggestPassphrase(), suggested: true };
    if (isShortPassphrase(passphrase)) terminal.say(texts.site.create.composer.passphraseShort);
    const again = await terminal.askHidden(texts.passphrase.again);
    if (again !== null && normalizePassphrase(again) === normalizePassphrase(passphrase)) return { passphrase, suggested: false };
    terminal.say(texts.passphrase.different);
  }
}

/** Le lien seul sur la sortie standard ; le reste à côté, pour qui l'envoie. */
async function announce(created: CreatedSecret, chosen: Chosen | null, { terminal, texts }: Tools): Promise<void> {
  if (terminal.showsResult) terminal.note(`${texts.send.link}\n`);
  await terminal.result(`${created.link}\n`);
  if (terminal.showsResult) terminal.note("");
  if (chosen !== null) terminal.say((chosen.suggested ? `${texts.passphrase.suggested(chosen.passphrase)}\n` : "") + texts.passphrase.apart);
  terminal.say(`${texts.send.follow}\n${created.followLink}`);
  terminal.note(texts.expires(created.expiresAt));
}

export const send: Command = {
  options: ["expires", "passphrase", "site"],
  takes: Number.POSITIVE_INFINITY,

  async run({ args, options }, tools) {
    const { connect, texts } = tools;
    const origin = chosenSite(options.site, tools);
    const ttlSeconds = TTL_SECONDS.get(options.expires ?? DEFAULT_TTL);
    if (ttlSeconds === undefined) throw new Failure(EXIT.usage, texts.badExpiry);
    const fromEnv = passphraseFromEnv(tools);

    const content = await contentToSend(args, { passphrase: options.passphrase === true }, tools);
    const chosen = options.passphrase && fromEnv === null ? await choosePassphrase(tools) : null;
    const passphrase = fromEnv ?? chosen?.passphrase ?? null;
    await announce(await deposit(connect(origin).secrets, content, { origin, ttlSeconds, passphrase }, tools), chosen, tools);
    return EXIT.done;
  },
};
