/**
 * Revenir à sa demande par le lien qu'on a envoyé, avec sa passkey : ce que l'onglet en retient, et ce qu'il reprend
 * une fois rechargé. On est peut-être chez quelqu'un d'autre, qui rouvrira cet onglet.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OpenStore } from "../../src/client/features/open/store";
import type { MemorySecretServer } from "./support/memory-server";
import { asked } from "./support/request-pages";
import { openTab, until } from "./support/tab";

const TEXT = "le mot de passe du wifi";
const FILE = new File([new Uint8Array(200_000)], "contrat.pdf");

/** Une demande que la passkey de la personne fait retrouver, et la réponse déposée par quelqu'un. */
async function answered(secret: string | File) {
  const request = await asked();
  await request.store.addPasskey();
  await (await request.answerPage(request.link)).deliver(await request.deposit(secret));
  return request;
}

/** La personne montre sa passkey : la page lui présente la réponse, à ouvrir. */
async function recognized(tab: Awaited<ReturnType<typeof openTab>>): Promise<OpenStore> {
  const request = await tab.screen("answer");
  await until(request, ({ ways }) => ways.passkey === true);
  await request.claimWithPasskey();
  const answer = await tab.screen("open");
  await until(answer, ({ phase }) => phase.name !== "checking");
  return answer;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("l'onglet rechargé avant d'avoir tout reçu", () => {
  /** Chaque fois, le serveur a déjà ouvert la réponse, pour cette page seule. `left` : où elle en est alors. */
  const cuts: { what: string; secret: string | File; cut: (server: MemorySecretServer) => void; left: string; received: object }[] = [
    {
      what: "un texte dont l'ouverture s'est perdue en route",
      secret: TEXT,
      cut: (server) => (server.loseNextAnswer = "open"),
      left: "sealed",
      received: { name: "text", text: TEXT },
    },
    {
      what: "un fichier dont le téléchargement a coupé",
      secret: FILE,
      cut: (server) => (server.failNextDownload = true),
      left: "file-failed",
      received: { name: "file-ready", file: { header: { name: "contrat.pdf" } } },
    },
    {
      what: "un fichier prêt, mais pas encore enregistré",
      secret: FILE,
      cut: () => undefined,
      left: "file-ready",
      received: { name: "file-ready", file: { header: { name: "contrat.pdf" } } },
    },
  ];

  it.each(cuts)("reprend $what", async ({ secret, cut, left, received }) => {
    const request = await answered(secret);
    const tab = await openTab(request, request.link);
    const answer = await recognized(tab);
    cut(request.secrets);
    await answer.open();
    expect(answer.get().phase.name).toBe(left);
    expect([...request.secrets.secrets.values()].map(({ state }) => state)).toEqual(["opened"]);

    await tab.reload();
    const again = await recognized(tab);
    await again.open();
    expect(again.get().phase).toMatchObject(received);
  });

  it.each(cuts)("ne retient que le lien envoyé et un jeton de lecture, pour $what", async ({ secret, cut }) => {
    const request = await answered(secret);
    const tab = await openTab(request, request.link);
    const answer = await recognized(tab);
    const nothing = { address: request.link, state: null };
    expect(tab.left()).toStrictEqual(nothing);

    // Ni la clé du secret, ni son identifiant : qui rouvrirait l'onglet ne pourrait rien demander au serveur.
    const reader = { address: request.link, state: { reader: expect.stringMatching(/^[\w-]{43}$/) } };
    cut(request.secrets);
    const opening = answer.open();
    expect(tab.left()).toStrictEqual(reader);
    await opening;
    expect(tab.left()).toStrictEqual(reader);

    await tab.reload();
    const again = await recognized(tab);
    expect(tab.left()).toStrictEqual(reader);
    await again.open();
    await again.fileSaved();
    expect(tab.left()).toStrictEqual(nothing);
  });
});

it("n'ouvre la réponse qu'une fois, même si une vérification plus lente que la passkey finit après elle", async () => {
  const request = await asked();
  await request.store.addPasskey();
  const tab = await openTab(request, request.link);
  const page = await tab.screen("answer");
  await until(page, ({ phase }) => phase.name === "waiting");
  await (await request.answerPage(request.link)).deliver(await request.deposit(TEXT));

  // On revient sur l'onglet : la page redemande où en est la demande, et le serveur tarde.
  const status = request.requests.status.bind(request.requests);
  let answerNow = () => {};
  const slow = new Promise<void>((resolve) => (answerNow = resolve));
  vi.spyOn(request.requests, "status").mockImplementationOnce((id) => slow.then(() => status(id)));
  const checking = page.comeBack();
  const answer = await recognized(tab);
  await answer.open();
  answerNow();
  await checking;
  // Le temps qu'il faudrait à la page pour retrouver la réponse une seconde fois.
  await request.askPage(request.privateLink);
  await request.askPage(request.privateLink);

  // Ouverte de nouveau, elle laisserait place à « déjà ouvert », et le serveur n'a déjà plus rien.
  expect((await tab.screen("open")).get().phase).toMatchObject({ name: "text", text: TEXT });
});
