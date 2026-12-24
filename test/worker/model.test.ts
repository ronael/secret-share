/**
 * Des suites d'actions tirées au hasard, dans des ordres auxquels personne n'a pensé, jouées sur le
 * vrai service et comparées à un modèle tout simple (model/rules.ts) : ouvrir ou reprendre un secret,
 * à plusieurs en même temps, pendant que R2 tombe en panne, que l'objet redémarre ou que l'échéance
 * passe ; répondre à une demande, l'annuler, y laisser un double de sa clé.
 *
 * `check` rejoue toujours les mêmes. Pour en essayer d'autres, ou rejouer une graine avec `DRAWS=1` :
 *
 *   SEED=5000 DRAWS=2000 pnpm vitest run --config vitest.worker.config.ts test/worker/model.test.ts
 */
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { Mismatch, play, type Step } from "./model/play";
import { randomSequence, shrink } from "./model/sequences";

declare module "vitest" {
  /** Transmis par vitest.worker.config.ts : un test du Worker ne voit pas l'environnement de la commande. */
  interface ProvidedContext {
    seed: number;
    draws: number;
  }
}

const SEED = inject("seed");
const SEQUENCES = inject("draws");
/** De quoi tout jouer, même sur un ordinateur très occupé. */
const UNHURRIED = { timeout: 60_000 + 1_000 * SEQUENCES };

beforeAll(() => {
  // Le temps n'avance que sur ordre. Les pannes provoquées ne remplissent pas l'écran.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "error").mockReturnValue();
});

afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Joue cette suite : null si tout s'est passé comme promis. */
async function failure(steps: readonly Step[]): Promise<Error | null> {
  try {
    await play(steps);
    return null;
  } catch (error) {
    if (error instanceof Mismatch) return error;
    throw error;
  }
}

describe("n'importe quelle suite d'actions", () => {
  it(`se déroule comme promis (${SEQUENCES} suites, à partir de la graine ${SEED})`, UNHURRIED, async () => {
    for (let seed = SEED; seed < SEED + SEQUENCES; seed++) {
      const steps = randomSequence(seed);
      const error = await failure(steps);
      if (error === null) continue;
      const smallest = await shrink(steps, error, failure);
      expect.fail(`graine ${seed}, réduite à ${JSON.stringify(smallest.steps)}\n${smallest.error.message}`);
    }
  });
});
