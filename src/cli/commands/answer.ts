import { type Answering, createAnswering } from "../../client/features/answer/usecases/answer-request";
import type { CreatedSecret } from "../../client/features/create/usecases/create-secret";
import { projectConfig } from "../../project/config/index";
import { EXIT, Failure } from "../exit";
import { looksLikeLink } from "../links";
import { closedFailure, explain, sentence } from "../problems";
import type { Command, Tools } from "./command";
import { contentToSend, deposit } from "./sending";
import { giveLink, wantedLink } from "./shared";

/** La demande attend-elle encore, et est-ce bien la personne du lien qui lira la réponse ? */
async function checkRequest(answering: Answering, { texts }: Tools): Promise<void> {
  const found = await answering.check();
  if (found.state === "unsafe") throw new Failure(EXIT.damaged, sentence(texts.site.answer.end({ name: "unsafe" })));
  if (found.state === "closed") throw closedFailure(found.reason, false, texts);
}

async function deliver(answering: Answering, created: CreatedSecret, tools: Tools): Promise<void> {
  const { texts } = tools;
  const outcome = await answering.deliver(created).catch((error: unknown) => {
    const { exit, message } = explain(error, tools);
    throw new Failure(exit, `${message}\n${texts.answer.unsure}\n${texts.send.follow}\n${created.followLink}`);
  });
  if (outcome !== "delivered") throw closedFailure(outcome, true, texts);
}

/** Répondre à une demande de secret : comme « send », mais une seule personne pourra l'ouvrir. */
export const answer: Command = {
  options: [],
  takes: Number.POSITIVE_INFINITY,

  async run({ args: [given = null, ...paths] }, tools) {
    const { connect, terminal, texts } = tools;
    if (given !== null && !looksLikeLink(given)) throw new Failure(EXIT.usage, `${texts.answer.linkFirst} ${texts.send.ifSecret}`);
    // Un tube donne ici le secret, pas le lien.
    const found = await wantedLink(given, texts.wrongLink.answer, tools);
    const { requests, secrets } = connect(found.origin);
    const answering = createAnswering(requests, found.link);
    await checkRequest(answering, tools);

    const { title, body } = texts.site.answer.caution;
    terminal.say(`${title} ${body}`);
    const content = await contentToSend(paths, { passphrase: false }, tools);
    const created = await deposit(secrets, content, { origin: found.origin, ttlSeconds: projectConfig.limits.requestSeconds, passphrase: null }, tools);
    await deliver(answering, created, tools);
    terminal.say(`${texts.answer.delivered}\n${texts.send.follow}`);
    await giveLink(created.followLink, created.followLink, tools);
    return EXIT.done;
  },
};
