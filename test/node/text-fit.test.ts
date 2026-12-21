/** À quelle taille montrer un secret ouvert : ce qui décide entre un code, une clé et une lettre. */
import { describe, expect, it } from "vitest";
import { fitText } from "../../src/client/features/open/text-fit";

describe("taille d'un secret à l'écran", () => {
  it("montre un code en grand, et plus petit à mesure que les lignes s'ajoutent", () => {
    const code = fitText("4721");
    const list = fitText(Array.from({ length: 10 }, (_, index) => `accès ${index}`).join("\n"));
    expect(code).toMatchObject({ where: "any" });
    expect(code?.size).toMatch(/, 1\.75rem\)$/);
    expect(list?.size).toMatch(/, 0\.9375rem\)$/);
  });

  it("garde entières les lignes d'une clé, si la place le permet", () => {
    expect(fitText(`-----BEGIN KEY-----\n${"A".repeat(70)}`)).toMatchObject({ where: "wide" });
  });

  it("laisse une longue lettre à la taille d'un texte", () => {
    expect(fitText("mot ".repeat(40))).toBeNull();
  });

  it("compte double les idéogrammes, et ne compte pas les espaces de la fin", () => {
    expect(fitText("漢".repeat(19))?.where).toBe("any");
    expect(fitText("漢".repeat(20))?.where).toBe("wide");
    expect(fitText(`4721${" ".repeat(80)}\n`)).toEqual(fitText("4721"));
  });
});
