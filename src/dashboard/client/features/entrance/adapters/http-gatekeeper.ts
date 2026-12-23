import { type ChallengeRequest, type ChallengeResponse, type CreatePasskeyRequest, dashboardPaths, type EnterRequest } from "../../../../protocol";
import { askWorker } from "../../../core/http";
import { refusedWith } from "../../../core/problem";
import { type Challenge, EntranceError, type Gatekeeper, type NewPasskey, type Refusal, type SignedChallenge } from "../ports";

/** Donne son sens à un refus, selon ce qu'on demandait ; tout autre échec reste ce qu'il est. */
async function refusedAs<T>(refusals: Readonly<Record<number, Refusal>>, asked: Promise<T>): Promise<T> {
  try {
    return await asked;
  } catch (error) {
    const refusal = refusals[refusedWith(error) ?? 0];
    throw refusal === undefined ? error : new EntranceError(refusal);
  }
}

export class HttpGatekeeper implements Gatekeeper {
  challenge(code?: string): Promise<Challenge> {
    const request: ChallengeRequest = code === undefined ? {} : { code };
    return refusedAs({ 404: code === undefined ? "no-passkey" : "link-over" }, askWorker<ChallengeResponse>(dashboardPaths.challenge, request));
  }

  enter(signed: SignedChallenge): Promise<void> {
    return refusedAs({ 403: "not-accepted", 404: "unknown-passkey" }, askWorker(dashboardPaths.enter, signed satisfies EnterRequest));
  }

  create(code: string, created: NewPasskey): Promise<void> {
    return refusedAs({ 403: "not-accepted", 404: "link-over" }, askWorker(dashboardPaths.passkey, { code, ...created } satisfies CreatePasskeyRequest));
  }

  leave(): Promise<void> {
    return askWorker(dashboardPaths.leave, {});
  }
}
