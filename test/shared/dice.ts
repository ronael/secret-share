/**
 * Un hasard qui se rejoue, pour les tests qui inventent leurs cas : une graine donne toujours les
 * mêmes tirages.
 *
 * `check` rejoue toujours les mêmes cas. `SEED=5000 DRAWS=2000` en joue d'autres, et `SEED=<graine>
 * DRAWS=1` un seul, celui d'un échec. Les configurations de vitest transmettent ces deux nombres,
 * parce que les tests du Worker ne voient pas l'environnement de la commande.
 */
import { inject } from "vitest";

declare module "vitest" {
  interface ProvidedContext {
    /** La première graine. */
    seed: number;
    /** Combien de cas, chacun avec la graine suivante. */
    draws: number;
  }
}

export class Dice {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Un entier de 0 à `count` − 1 (algorithme mulberry32). */
  below(count: number): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(this.state ^ (this.state >>> 15), this.state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % count;
  }

  /** Vrai une fois sur `count`, en moyenne. */
  oneIn(count: number): boolean {
    return this.below(count) === 0;
  }

  pick<T>(choices: readonly T[]): T {
    if (choices.length === 0) throw new RangeError("rien à tirer");
    return choices[this.below(choices.length)] as T;
  }

  bytes(length: number): Uint8Array<ArrayBuffer> {
    return new Uint8Array(length).map(() => this.below(256));
  }
}

/** De quoi finir tous ces cas, même sur un ordinateur très occupé. */
export const UNHURRIED = { timeout: 60_000 + 1_000 * inject("draws") };

/** Joue ce test `count` fois, chacune avec sa graine ; un échec dit la sienne. */
export async function eachSeed(first: number, count: number, play: (dice: Dice) => unknown): Promise<void> {
  for (let seed = first; seed < first + count; seed++) {
    try {
      await play(new Dice(seed));
    } catch (error) {
      if (error instanceof Error) error.message = `graine ${seed} : ${error.message}`;
      throw error;
    }
  }
}
