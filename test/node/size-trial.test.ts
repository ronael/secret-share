/** L'essai de l'accueil : ce que la page affirme de la taille d'un texte, mesuré comme elle le mesure. */
import { describe, expect, it } from "vitest";
import { createDemoStore, DEMO_MAX_CHARS } from "../../src/client/features/landing/store";
import { createSealPreview } from "../../src/client/features/landing/usecases/seal-preview";
import { projectConfig } from "../../src/project/config";
import { TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";

const seal = createSealPreview("https://pli.exemple");

describe("essai de la taille", () => {
  it("pèse toujours autant, du champ vide au texte le plus long qu'il accepte", async () => {
    // Trois octets par caractère : le plus lourd que puisse coûter une unité de texte en UTF-8.
    for (const text of ["", "4821B", "Bonjour à toi 👋", "漢".repeat(DEMO_MAX_CHARS)]) {
      const { bytes, ciphertext } = await seal(text);
      expect(bytes).toBe(TEXT_CIPHERTEXT_BYTES);
      expect(ciphertext).toHaveLength(Math.ceil((TEXT_CIPHERTEXT_BYTES * 4) / 3));
    }
    expect(DEMO_MAX_CHARS * 3).toBeLessThanOrEqual(projectConfig.limits.textMaxBytes);
  });

  it("dit ce qu'aurait pesé le texte sans remplissage : sa longueur, à 28 octets fixes près", async () => {
    expect((await seal("")).unpaddedBytes).toBe(28);
    expect((await seal("4821B")).unpaddedBytes).toBe(28 + 5);
    // « à » prend deux octets, la main quatre.
    expect((await seal("Bonjour à toi 👋")).unpaddedBytes).toBe(28 + 19);
  });

  it("ne montre que le dernier texte écrit, même si un chiffrement plus ancien finit après", async () => {
    const finish: (() => void)[] = [];
    const store = createDemoStore(async (text) => {
      const preview = await seal(text);
      await new Promise<void>((resolve) => finish.push(resolve));
      return preview;
    }, []);
    store.setText("a");
    store.setText("ab");
    while (finish.length < 2) await new Promise((resolve) => setTimeout(resolve, 1));
    for (const each of finish.toReversed()) each();
    await new Promise((resolve) => setTimeout(resolve, 1));
    expect(store.get()).toMatchObject({ text: "ab", revision: 1, preview: { unpaddedBytes: 28 + 2 } });
  });
});
