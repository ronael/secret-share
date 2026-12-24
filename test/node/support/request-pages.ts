/** Un serveur en mémoire, et de quoi y ouvrir les deux pages d'une demande : celle qui demande, celle qui répond. */
import { type AnswerStore, createAnswerStore } from "../../../src/client/features/answer/store";
import { createAnswering } from "../../../src/client/features/answer/usecases/answer-request";
import { createRecovering } from "../../../src/client/features/answer/usecases/recover-request";
import { type AskStore, createAskStore } from "../../../src/client/features/ask/store";
import { createAsking, type OpenRequest } from "../../../src/client/features/ask/usecases/ask-secret";
import { createReturning } from "../../../src/client/features/ask/usecases/prepare-return";
import { createSecret } from "../../../src/client/features/create/usecases/create-secret";
import { createUnsealer } from "../../../src/client/features/open/usecases/open-secret";
import { type OwnerLink, parseLinkFragment, parseOwnerFragment, parseRequestFragment } from "../../../src/crypto";
import { projectConfig } from "../../../src/project/config";
import { MemoryPasskeys } from "./memory-passkeys";
import { MemoryRequestServer } from "./memory-requests";
import { MemorySecretServer } from "./memory-server";

export const ORIGIN = "https://pli.exemple";
const { requestSeconds } = projectConfig.limits;

export function parsed<T>(link: T | null): T {
  if (link === null) throw new Error("lien illisible");
  return link;
}
export const hashOf = (link: string) => new URL(link).hash;

export function service() {
  const secrets = new MemorySecretServer();
  const requests = new MemoryRequestServer(secrets);
  /** Celles de la personne qui demande. */
  const passkeys = new MemoryPasskeys();
  const answerPage = async (link: string, reader = passkeys): Promise<AnswerStore> => {
    const request = parsed(parseRequestFragment(hashOf(link)));
    const store = createAnswerStore({ answering: createAnswering(requests, request), recovering: createRecovering(requests, reader, request) });
    await store.check();
    return store;
  };
  const actions = (link: OwnerLink | null) => ({ asking: createAsking(requests, ORIGIN, link), returning: createReturning(requests, passkeys) });
  /** Sans `copied`, on vient par ce lien. Avec, c'est l'onglet qui se souvient de la demande, et de l'avoir mis de côté ou non. */
  const askPage = async (privateLink: string, copied?: boolean): Promise<AskStore> => {
    const owned = actions(parsed(parseOwnerFragment(hashOf(privateLink))));
    const store = copied === undefined ? createAskStore(owned, "link") : createAskStore(owned, "return", copied);
    await store.check();
    return store;
  };
  const newPage = (arrival: "start" | "damaged" | "exposed" = "start") => createAskStore(actions(null), arrival);
  const deposit = (secret: string | File) =>
    createSecret(secrets, typeof secret === "string" ? { kind: "text", text: secret } : { kind: "files", files: [secret] }, { origin: ORIGIN, archiveName: String, ttlSeconds: requestSeconds, passphrase: null });
  const read = async (fragment: string) => createUnsealer(secrets, parsed(parseLinkFragment(fragment)))(null);
  return { secrets, requests, passkeys, answerPage, askPage, newPage, deposit, read };
}

export function requestOn(store: AskStore): OpenRequest {
  const { phase } = store.get();
  if (phase.name !== "waiting") throw new Error(`demande « ${phase.name} »`);
  return phase.info;
}

/** Une demande qu'on vient de créer. */
export async function asked() {
  const desk = service();
  const store = desk.newPage();
  await store.create();
  return { ...desk, store, ...requestOn(store) };
}
