/** Ce que le service tire de l'adresse IP d'un visiteur : assez pour partager la journée, trop peu pour le reconnaître. */
import { describe, expect, it } from "vitest";
import { LINE_NUMBERS, lineNumber, TOR_NUMBERS } from "../../src/worker/line";

const TODAY = "2026-12-24";

/** Mille adresses différentes. */
const ADDRESSES = Array.from({ length: 1000 }, (_, index) => `198.51.${index >> 8}.${index & 255}`);

describe("numéro d'une connexion", () => {
  it("est le même pour tout un bloc IPv6 /48, et pour une adresse IPv4 quelle que soit son écriture", async () => {
    const block = await lineNumber("2001:db8:7:1::1", TODAY);
    for (const same of ["2001:db8:7::", "2001:0DB8:0007:ff00:1:2:3:4"]) expect(await lineNumber(same, TODAY), same).toBe(block);
    expect(await lineNumber("2001:db8:8:1::1", TODAY)).not.toBe(block);
    expect(await lineNumber("::ffff:203.0.113.7", TODAY)).toBe(await lineNumber("203.0.113.7", TODAY));
  });

  it("change chaque jour, et des milliers d'adresses partagent chacun", async () => {
    expect(await lineNumber("203.0.113.7", "2026-12-25")).not.toBe(await lineNumber("203.0.113.7", TODAY));
    const numbers = await Promise.all(ADDRESSES.map((address) => lineNumber(address, TODAY)));
    expect(numbers.every((number) => Number.isInteger(number) && number >= 0 && number < LINE_NUMBERS)).toBe(true);
    expect(2 ** 32 / LINE_NUMBERS).toBeGreaterThan(200_000);
  });

  it("n'en a que quelques-uns pour tous les visiteurs de Tor, qui changent d'adresse à volonté", async () => {
    const numbersOf = async (day: string) => new Set(await Promise.all(ADDRESSES.map((address) => lineNumber(address, day, true))));
    const today = await numbersOf(TODAY);
    expect(today.size).toBe(TOR_NUMBERS);
    expect([...today].every((number) => Number.isInteger(number) && number >= 0 && number < LINE_NUMBERS)).toBe(true);
    expect(await numbersOf("2026-12-25")).not.toEqual(today);
  });
});
