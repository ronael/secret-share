import { type Asking, createAsking } from "../../client/features/ask/usecases/ask-secret";
import { EXIT, type ExitCode, Failure } from "../exit";
import type { SecretServer } from "../ports";
import { creationRefused, explain } from "../problems";
import { awaitAnswer } from "./await-answer";
import type { Command, Tools } from "./command";
import { createOpening, forAnswer, type Opened, type Opening } from "./opening";
import { chosenSite, giveLink } from "./shared";

/** Il n'y a plus rien à attendre de cette demande, ni de sa réponse. */
const OVER: ReadonlySet<ExitCode> = new Set([EXIT.used, EXIT.expired, EXIT.erased, EXIT.damaged]);

/** Le lien à envoyer seul sur la sortie standard ; à côté, celui qui ouvrira la réponse. */
async function announce(asking: Asking, tools: Tools): Promise<void> {
  const { terminal, texts } = tools;
  const { link, privateLink, expiresAt } = await asking.create();
  if (terminal.showsResult) terminal.note(`${texts.request.link}\n`);
  await giveLink(link, `${texts.request.linkLost}\n${privateLink}`, tools);
  if (terminal.showsResult) terminal.note("");
  terminal.say(`${texts.request.privateLink}\n${privateLink}`);
  terminal.note(texts.expires(expiresAt));
}

/**
 * Attend la réponse, et l'ouvre. La sortie standard est pour elle, comme avec « open » : le lien à
 * envoyer sort à côté. Le lien privé, lui, ne s'affiche que si l'attente s'arrête en route : tant
 * que la commande est là, il ne sert qu'à elle, et qui lirait cet écran pourrait ouvrir la réponse.
 */
async function openAnswer(asking: Asking, server: SecretServer, opening: Opening, tools: Tools): Promise<Opened> {
  const { terminal, texts } = tools;
  const { link, privateLink, expiresAt } = await asking.create();
  terminal.say(`${texts.request.link}\n${link}`);
  terminal.note(texts.expires(expiresAt));
  terminal.say(texts.request.waitingHere);
  try {
    return await opening.unseal(server, await awaitAnswer(asking, expiresAt, tools));
  } catch (error) {
    const failure = explain(error, tools);
    if (OVER.has(failure.exit)) throw failure;
    throw new Failure(failure.exit, `${failure.message}\n${texts.request.resume}\n${privateLink}`);
  }
}

/** Demander un secret à quelqu'un, qui le déposera depuis son navigateur ou son terminal. */
export const request: Command = {
  options: ["site", "wait", "output", "force"],
  takes: 0,

  async run({ options }, tools) {
    const { connect, texts } = tools;
    const origin = chosenSite(options.site, tools);
    if (!options.wait && (options.output !== undefined || options.force)) throw new Failure(EXIT.usage, texts.request.onlyWaiting);
    const { requests, secrets } = connect(origin);
    const asking = createAsking(requests, origin, null);
    const refused = creationRefused(texts.site.ask.creationProblem);
    if (!options.wait) {
      await announce(asking, tools).catch(refused);
      return EXIT.done;
    }
    const opening = createOpening(options, forAnswer(tools));
    await opening.prepare();
    return opening.handOver(await openAnswer(asking, secrets, opening, tools).catch(refused));
  },
};
