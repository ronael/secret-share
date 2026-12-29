/**
 * Les contrastes des couleurs de app.css, calculés comme WCAG 2 : un bord de commande
 * à 3:1 au moins (1.4.11), un texte secondaire à 4,5:1 (1.4.3), et davantage quand le
 * système demande un contraste renforcé. Un jeton retouché à l'œil casse ici.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(new URL("../../src/client/styles/app.css", import.meta.url), "utf8");
/** Le tableau de bord reprend cette feuille, et n'y ajoute que la couleur de ses graphiques. */
const BOARD = readFileSync(new URL("../../src/dashboard/client/styles/dashboard.css", import.meta.url), "utf8");

/** Les variables d'un bloc `:root { … }`, le premier qui suit `after` dans la feuille. */
function block(after: string, css = CSS): Map<string, string> {
  const start = css.indexOf(after);
  expect(start, `bloc introuvable : ${after}`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf(":root {", start);
  const body = css.slice(open, css.indexOf("}", open));
  return new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name = "", value = ""]) => [name, value.trim()]));
}

const LIGHT = block("/* ---- Couleurs");
const DARK = new Map([...LIGHT, ...block("@media (prefers-color-scheme: dark)")]);
const MORE = new Map([...LIGHT, ...block("@media (prefers-contrast: more) {")]);
const MORE_DARK = new Map([...DARK, ...block("@media (prefers-contrast: more) and (prefers-color-scheme: dark)")]);
const BOARD_LIGHT = new Map([...LIGHT, ...block("@source", BOARD)]);
const BOARD_DARK = new Map([...DARK, ...block("@media (prefers-color-scheme: dark)", BOARD)]);

/** Luminance relative d'une couleur oklch() opaque, par OKLab puis sRGB linéaire. */
function luminance(value: string): number {
  const match = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value);
  if (match === null) throw new Error(`couleur opaque attendue : ${value}`);
  const [L, C, h] = match.slice(1).map(Number) as [number, number, number];
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (x: number) => Math.min(Math.max(x, 0), 1);
  const r = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

/** Le plus faible contraste de `color` contre chacun des fonds. */
function worst(theme: Map<string, string>, color: string, backgrounds: string[]): number {
  const read = (name: string) => luminance(theme.get(name) ?? `manque ${name}`);
  const fore = read(color);
  return Math.min(
    ...backgrounds.map((name) => {
      const back = read(name);
      return (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05);
    }),
  );
}

/** Les surfaces sur lesquelles une commande ou un texte se pose. */
const PAPER = ["--background", "--card", "--muted", "--raised"];
const INK = ["--ink", "--ink-raised"];

describe("contrastes", () => {
  for (const [name, theme] of [
    ["clair", LIGHT],
    ["sombre", DARK],
  ] as const) {
    it(`détache les bords des commandes de leur surface, en ${name}`, () => {
      expect(worst(theme, "--control", PAPER)).toBeGreaterThanOrEqual(3);
      expect(worst(theme, "--control-hover", PAPER)).toBeGreaterThanOrEqual(3);
      expect(worst(theme, "--ink-control", INK)).toBeGreaterThanOrEqual(3);
    });

    it(`détache le point du voyant de service, vert comme rouge, en ${name}`, () => {
      expect(worst(theme, "--ok", PAPER)).toBeGreaterThanOrEqual(3);
      expect(worst(theme, "--danger", PAPER)).toBeGreaterThanOrEqual(3);
    });

    it(`laisse lire les textes, secondaires compris, en ${name}`, () => {
      expect(worst(theme, "--foreground", PAPER)).toBeGreaterThanOrEqual(7);
      expect(worst(theme, "--muted-foreground", PAPER)).toBeGreaterThanOrEqual(4.5);
      expect(worst(theme, "--ink-foreground", INK)).toBeGreaterThanOrEqual(7);
      expect(worst(theme, "--ink-muted", INK)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("détache les barres du tableau de bord de leur carte, en clair comme en sombre", () => {
    expect(worst(BOARD_LIGHT, "--bar", ["--card"])).toBeGreaterThanOrEqual(3);
    expect(worst(BOARD_DARK, "--bar", ["--card"])).toBeGreaterThanOrEqual(3);
    expect(BOARD_DARK.get("--bar")).not.toBe(BOARD_LIGHT.get("--bar"));
  });

  for (const [name, theme] of [
    ["clair", MORE],
    ["sombre", MORE_DARK],
  ] as const) {
    it(`renforce le contraste quand le système le demande, en ${name}`, () => {
      expect(worst(theme, "--control", PAPER)).toBeGreaterThanOrEqual(4.5);
      expect(worst(theme, "--ink-control", INK)).toBeGreaterThanOrEqual(4.5);
      expect(worst(theme, "--muted-foreground", PAPER)).toBeGreaterThanOrEqual(7);
    });
  }
});
