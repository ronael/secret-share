import { ApiError } from "../../client/core/http";
import { createFollowed } from "../../client/features/follow/usecases/follow-secret";
import type { GoneReason } from "../../shared/protocol";
import { secretState } from "../../shared/secret-state";
import { EXIT, EXIT_FOR_GONE, Failure } from "../exit";
import { sentence } from "../problems";
import type { Command, Tools } from "./command";
import { givenLink } from "./shared";

const endOf = (reason: GoneReason | "unknown", { site }: Tools["texts"]) => sentence(site.follow.end({ name: "gone", reason }));

/** Dit où en est un secret, sans l'ouvrir. Le lien du secret convient aussi : on n'envoie que son identifiant. */
export const status: Command = {
  options: [],
  takes: 1,

  async run({ args }, tools) {
    const { connect, terminal, texts } = tools;
    const { origin, link } = await givenLink(args, tools);
    const state = secretState(await connect(origin).status(link.id));
    const { lead, soft } = texts.site.follow.waiting;
    if (terminal.showsResult) {
      terminal.note(state.state === "sealed" ? `${lead} ${soft} ${texts.expires(state.info.expiresAt)}` : endOf(state.reason ?? "unknown", texts));
    }
    await terminal.result(`${state.state === "sealed" ? "waiting" : (state.reason ?? "unknown")}\n`);
    return EXIT.done;
  },
};

/** Efface un secret que personne n'a ouvert. Déjà ouvert, il est trop tard, et le code de sortie le dit. */
export const erase: Command = {
  options: [],
  takes: 1,

  async run({ args }, tools) {
    const { connect, terminal, texts } = tools;
    const found = await givenLink(args, tools);
    if (found.kind === "secret") throw new Failure(EXIT.usage, texts.link.onlyOpens);
    const state = await createFollowed(connect(found.origin), found.link)
      .withdraw()
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.code === "bad-token") throw new Failure(EXIT.damaged, texts.site.follow.problem("refused"));
        throw error;
      });
    const reason = state.state === "gone" ? (state.reason ?? "unknown") : "unknown";
    if (reason !== "withdrawn") throw new Failure(EXIT_FOR_GONE[reason], endOf(reason, texts));
    terminal.note(endOf(reason, texts));
    return EXIT.done;
  },
};
