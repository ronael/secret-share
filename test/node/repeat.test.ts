/** Redemander de temps en temps, de moins en moins souvent. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REPEAT_FIRST_MS, REPEAT_LAST_MS, repeat } from "../../src/client/core/repeat";

const HOUR_MS = 3_600_000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("redemander de temps en temps", () => {
  it("espace les demandes : souvent les premières minutes, puis une toutes les cinq minutes", async () => {
    const start = Date.now();
    const times: number[] = [];
    const stop = repeat(async () => {
      times.push(Date.now() - start);
    });
    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);
    stop();
    const pauses = times.map((time, index) => time - (times[index - 1] ?? 0));
    expect(pauses[0]).toBe(REPEAT_FIRST_MS);
    expect(pauses.slice(1).every((pause, index) => pause >= (pauses[index] ?? 0))).toBe(true);
    expect(pauses.at(-1)).toBe(REPEAT_LAST_MS);
    // Qui attend devant la page depuis deux minutes apprend la réponse en moins de 40 secondes.
    expect(Math.max(...pauses.filter((_, index) => (times[index] ?? 0) <= 2 * 60_000))).toBeLessThan(40_000);
    // Les 100 000 requêtes par jour de l'offre gratuite servent à tout le monde.
    expect(times.length).toBeLessThan(310);
  });

  it("n'en lance jamais deux à la fois", async () => {
    let running = 0;
    let most = 0;
    const stop = repeat(async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 4 * REPEAT_LAST_MS));
      running -= 1;
    });
    await vi.advanceTimersByTimeAsync(2 * HOUR_MS);
    stop();
    expect(most).toBe(1);
  });

  it("s'arrête, même pendant une demande", async () => {
    let calls = 0;
    let finish = () => {};
    const stop = repeat(() => {
      calls += 1;
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    await vi.advanceTimersByTimeAsync(REPEAT_FIRST_MS);
    expect(calls).toBe(1);
    stop();
    finish();
    await vi.advanceTimersByTimeAsync(10 * REPEAT_LAST_MS);
    expect(calls).toBe(1);
  });
});
