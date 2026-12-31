/**
 * Ce qui bouge tout seul se pose avant cinq secondes : au-delà, on lit mal à côté (WCAG 2.2.2). Sur un vieux
 * téléphone aussi, qui fait bien moins de pas par seconde qu'un ordinateur.
 */
import { describe, expect, it } from "vitest";
import { calmAfter } from "../../src/client/design-system/calm";
import { fade, TWINKLE_GLOW, TWINKLE_MS } from "../../src/client/features/landing/twinkle";

describe("Le fond de l'accueil", () => {
  it.each([30, 12, 5])("se pose avant cinq secondes sur un écran qui peint %i images par seconde", (perSecond) => {
    const frame = 1000 / perSecond;
    // La dernière lueur s'allume quand le scintillement s'arrête.
    let glow = TWINKLE_GLOW;
    let now = TWINKLE_MS;
    while (glow > 0 && now < 60_000) {
      now += frame;
      glow = fade(glow, frame);
    }
    expect(now).toBeLessThan(5000);
  });

  it("laisse voir chaque lueur s'éteindre peu à peu", () => {
    expect(fade(TWINKLE_GLOW, 200)).toBeCloseTo(0.0478, 4);
    expect(fade(TWINKLE_GLOW, 600)).toBeCloseTo(0.0135, 4);
  });
});

describe("Le bruit derrière un secret fermé", () => {
  /** L'heure du dernier changement, pour un bruit qui change tous les `step` millisecondes et qu'on voit à partir de `from`. */
  const lastChange = (step: number, from = 0): number => {
    const calmed = calmAfter(0);
    let now = 0;
    for (let next = step; next < 60_000; next += step) {
      if (calmed(next, next > from)) break;
      now = next;
    }
    return now;
  };

  it.each([150, 400, 900])("se pose avant cinq secondes quand il change toutes les %i millisecondes", (step) => {
    expect(lastChange(step)).toBeLessThan(5000);
    expect(lastChange(step)).toBeGreaterThan(3500);
  });

  it("ne compte pas le temps où il est hors de l'écran", () => {
    expect(lastChange(150, 9000)).toBe(13_500);
  });
});
