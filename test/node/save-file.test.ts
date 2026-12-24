import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveFile } from "../../src/client/core/save-file";

const content = new Blob(["contenu"]);

/** Un téléphone dont la feuille de partage se termine ainsi. Rend les téléchargements lancés. */
function phone(share: () => Promise<void>): string[] {
  const downloads: string[] = [];
  const link = { download: "", click: () => downloads.push(link.download), remove: () => undefined };
  vi.stubGlobal("navigator", { share, canShare: () => true });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
  vi.stubGlobal("document", { createElement: () => link, body: { append: () => undefined } });
  return downloads;
}

const refusal = (name: string) => () => Promise.reject(new DOMException("", name));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("confie le fichier à la feuille de partage du téléphone", async () => {
  const downloads = phone(() => Promise.resolve());
  await expect(saveFile(content, "contrat.pdf")).resolves.toBe("shared");
  expect(downloads).toEqual([]);
});

it("n'enregistre rien quand la feuille est refermée", async () => {
  const downloads = phone(refusal("AbortError"));
  await expect(saveFile(content, "contrat.pdf")).resolves.toBe("cancelled");
  expect(downloads).toEqual([]);
});

it("n'ajoute pas un téléchargement quand on appuie deux fois, la feuille s'ouvrant déjà", async () => {
  const downloads = phone(refusal("InvalidStateError"));
  await expect(saveFile(content, "contrat.pdf")).resolves.toBe("cancelled");
  expect(downloads).toEqual([]);
});

it("télécharge quand le navigateur refuse la feuille", async () => {
  const downloads = phone(refusal("NotAllowedError"));
  await expect(saveFile(content, "contrat.pdf")).resolves.toBe("downloaded");
  expect(downloads).toEqual(["contrat.pdf"]);
});
