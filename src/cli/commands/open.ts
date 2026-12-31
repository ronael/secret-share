import { createAsking } from "../../client/features/ask/usecases/ask-secret";
import type { SecretLink } from "../../crypto";
import { EXIT, Failure } from "../exit";
import type { Link } from "../links";
import { awaitAnswer, currentAnswer } from "./await-answer";
import type { Command, Tools } from "./command";
import { createOpening, forAnswer, type Opening } from "./opening";
import { keepPassphraseHome, linkFrom, wantedLink } from "./shared";

/** Le secret déposé en réponse à la demande dont voici le lien privé. `patient` : on veut bien l'attendre. */
function answeredSecret({ origin, link }: Extract<Link, { kind: "owner" }>, patient: boolean, opening: Opening, tools: Tools): Promise<SecretLink> {
  const asking = createAsking(tools.connect(origin).requests, origin, link);
  const notYet = async (expiresAt: number) => {
    if (!patient) throw new Failure(EXIT.unanswered, tools.texts.request.notYet(expiresAt));
    await opening.prepare();
    tools.terminal.say(tools.texts.request.waiting);
    return awaitAnswer(asking, expiresAt, tools);
  };
  return currentAnswer(asking, notYet, tools);
}

export const open: Command = {
  options: ["output", "force", "wait"],
  takes: 1,

  async run({ args, options }, tools) {
    const found = await wantedLink(await linkFrom(args, tools), tools.texts.wrongLink.open, tools);
    if (found.kind === "secret" && found.link.hasPassphrase) keepPassphraseHome(found, tools);
    const opening = createOpening(options, found.kind === "secret" ? tools : forAnswer(tools));
    const link = found.kind === "secret" ? found.link : await answeredSecret(found, options.wait === true, opening, tools);
    return opening.handOver(await opening.unseal(tools.connect(found.origin).secrets, link));
  },
};
