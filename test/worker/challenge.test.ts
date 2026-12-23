/** Le portier reconnaît ses défis à leur marque, sans en garder la liste. */
import { expect, it } from "vitest";
import { challengeDate, newChallenge, newChallengeKey } from "../../src/dashboard/worker/challenge";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";

const NOW = Date.UTC(2026, 11, 24, 9, 30);
const FIVE_MINUTES = 5 * 60_000;

it("dit quand il a posé un défi, pendant cinq minutes", async () => {
  const key = newChallengeKey();
  const challenge = await newChallenge(key, NOW);
  expect(challenge).not.toBe(await newChallenge(key, NOW));
  expect(await challengeDate(key, challenge, NOW)).toBe(NOW);
  expect(await challengeDate(key, challenge, NOW + FIVE_MINUTES)).toBe(NOW);
  expect(await challengeDate(key, challenge, NOW + FIVE_MINUTES + 1)).toBeNull();
});

it("ne reconnaît ni un défi d'un autre, ni l'un des siens retouché", async () => {
  const key = newChallengeKey();
  const challenge = await newChallenge(key, NOW);
  expect(await challengeDate(newChallengeKey(), challenge, NOW)).toBeNull();
  const bytes = fromBase64Url(challenge);
  // Un bit de la date, un du hasard, un de la marque.
  for (const at of [7, 12, 40]) expect(await challengeDate(key, toBase64Url(bytes.with(at, (bytes[at] ?? 0) ^ 1)), NOW), String(at)).toBeNull();
  for (const other of ["", "é", challenge.slice(0, 32), challenge.slice(0, -4), `${challenge}AAAA`]) expect(await challengeDate(key, other, NOW), other).toBeNull();
});
