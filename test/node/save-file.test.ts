import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveFile } from "../../src/client/core/save-file";

const content = new Blob(["contenu"]);

/** Un téléphone dont la feuille de partage se termine ainsi. Rend les téléchargements lancés. */
function phone(share: (data: ShareData) => Promise<void>): string[] {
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
  vi.restoreAllMocks();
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

/** Un téléphone qui refuse une seconde feuille tant que la première n'a pas répondu ; `close` la referme. */
function phoneWithSheet() {
  let close = () => {};
  const share = vi
    .fn<() => Promise<void>>(refusal("InvalidStateError"))
    .mockReturnValueOnce(new Promise((resolve) => (close = resolve)));
  return { downloads: phone(share), close: () => close() };
}

it("n'ajoute pas un téléchargement quand on appuie deux fois, la feuille s'ouvrant déjà", async () => {
  const { downloads, close } = phoneWithSheet();
  const first = saveFile(content, "contrat.pdf");
  await expect(saveFile(content, "contrat.pdf")).resolves.toBe("cancelled");
  close();
  await expect(first).resolves.toBe("shared");
  expect(downloads).toEqual([]);
});

it("télécharge quand la feuille demandée plus tôt n'a jamais répondu", async () => {
  const { downloads } = phoneWithSheet();
  void saveFile(content, "contrat.pdf");
  vi.advanceTimersByTime(5000);
  await expect(saveFile(content, "contrat.pdf")).resolves.toBe("downloaded");
  expect(downloads).toEqual(["contrat.pdf"]);
});

it("télécharge quand le navigateur refuse la feuille", async () => {
  const downloads = phone(refusal("NotAllowedError"));
  await expect(saveFile(content, "contrat.pdf")).resolves.toBe("downloaded");
  expect(downloads).toEqual(["contrat.pdf"]);
});

it("ne dit jamais au navigateur le type choisi par l'expéditeur : il ouvrirait une page web, au lieu de l'enregistrer", async () => {
  const given: (string | undefined)[] = [];
  phone(({ files }) => {
    given.push(files?.[0]?.type);
    return refusal("NotAllowedError")();
  });
  const address = vi.spyOn(URL, "createObjectURL");
  await saveFile(new Blob(["<script>"], { type: "text/html" }), "facture.html");
  given.push((address.mock.calls[0]?.[0] as Blob | undefined)?.type);
  // À la feuille de partage, puis au téléchargement qui la remplace.
  expect(given).toEqual(["application/octet-stream", "application/octet-stream"]);
});
