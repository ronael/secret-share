import { describe, expect, it } from "vitest";
import { isShortPassphrase } from "../../src/client/features/create/problems";
import { projectConfig } from "../../src/project/config";

describe("conseil sur la phrase de passe", () => {
  const advised = projectConfig.crypto.passphraseAdvisedLength;

  it("ne dit rien tant que rien n'est saisi", () => {
    expect(isShortPassphrase("")).toBe(false);
    expect(isShortPassphrase("   ")).toBe(false);
  });

  it("conseille d'allonger une phrase courte, espaces des bouts non comptées", () => {
    expect(isShortPassphrase("a")).toBe(true);
    expect(isShortPassphrase(` ${"x".repeat(advised - 1)} `)).toBe(true);
    expect(isShortPassphrase("x".repeat(advised))).toBe(false);
  });

  it("compte les caractères, pas les unités de code : un emoji vaut un caractère", () => {
    expect(isShortPassphrase("🔑".repeat(advised - 1))).toBe(true);
    expect(isShortPassphrase("🔑".repeat(advised))).toBe(false);
  });
});
