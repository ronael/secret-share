/** Effacer un lien qu'on a signalé, sans arrêter le service, et sans jamais se servir de sa clé. */
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { apiPaths } from "../../src/shared/protocol";
import { command, launch, newData, newFile, newToken, type Secret, SITE, visitorOf } from "./support/server";

/** Le lien tel qu'on le signale, avec sa clé, au milieu d'une phrase. */
const reported = (id: string | null, letter = "v") => `On m'a envoyé https://${SITE.SITE_DOMAIN}/#${letter}1.${id}.${newToken()}, est-ce normal ?\n`;
const erase = (data: string, { id }: Pick<Secret, "id">, letter?: string) => command("erase", data, reported(id, letter));

describe("lien signalé", () => {
  it("s'efface sans être ouvert, pendant que le service tourne : un texte, un fichier encore en route, une demande", async () => {
    const data = newData();
    const { local, log } = await launch(data);
    const visitor = visitorOf(local);
    const started = log();

    for (const secret of [await visitor.createText(), await visitor.startFile(newFile())]) {
      const { code, printed } = await erase(data, secret);
      expect(printed).toContain("Effacé sans avoir été lu\u00a0: ce lien ne mène plus à rien.");
      expect(code).toBe(0);
      expect((await visitor.ask("GET", apiPaths.status, { id: secret.id })).json).toEqual({ state: "gone", reason: "attempts" });
      expect(await visitor.read(secret, newToken())).toBeNull();
    }

    const id = await visitor.createRequest();
    const { code, printed } = await erase(data, { id }, "d");
    expect(printed).toContain("Demande effacée\u00a0: plus personne ne peut y répondre. Un secret déjà envoyé en réponse peut encore s'ouvrir.");
    expect(code).toBe(0);
    expect((await visitor.ask("GET", apiPaths.requestStatus, { id })).json).toEqual({ state: "gone", reason: "cancelled" });

    // Aucune trace du lien : ni dans le dossier des demandes, ni dans les journaux.
    expect(await readdir(join(data, "erase"))).toEqual([]);
    expect(log()).toBe(started);
  });

  it("dit ce qu'il en est quand il n'y a plus rien à effacer", async () => {
    const data = newData();
    const visitor = visitorOf((await launch(data)).local);
    const [opened, erased] = [await visitor.createText(), await visitor.createText()];
    await visitor.open(opened, newToken());
    await erase(data, erased);

    expect((await erase(data, opened)).printed).toContain("Trop tard, il a déjà été ouvert. Personne d'autre ne peut plus le lire.");
    expect((await erase(data, erased)).printed).toContain("Rien à faire, ce lien ne mène déjà plus à rien.");
    expect((await erase(data, { id: "A".repeat(22) })).printed).toContain("Aucun secret ni aucune demande à ce lien\u00a0: il vient d'un autre site, ou tout a disparu depuis plus de 30\u00a0jours.");
  });

  it("refuse un texte sans lien, et un dossier dont aucun service ne se sert", async () => {
    const data = newData();
    const { code, printed } = await command("erase", data, "bonjour\n");
    expect([code, printed]).toEqual([1, expect.stringContaining("Aucun lien de ce genre dans ce texte.")]);
    const nowhere = await command("erase", data, reported("A".repeat(22)));
    expect([nowhere.code, nowhere.printed]).toEqual([1, expect.stringContaining(`Aucun service ne se sert de ${data}.`)]);
    // Rien à lire du tout : la commande s'arrête, elle n'attend pas pour toujours.
    expect((await command("erase", data)).code).toBe(1);
  });

  it("attend un service arrêté, qui l'efface en démarrant", async () => {
    const data = newData();
    const first = await launch(data);
    const secret = await visitorOf(first.local).createText();
    await first.end("SIGTERM");

    const { code, printed } = await erase(data, secret);
    expect([code, printed]).toEqual([1, expect.stringContaining("Le service ne répond pas. S'il est arrêté, il effacera ce lien en démarrant.")]);

    const visitor = visitorOf((await launch(data)).local);
    await expect.poll(async () => (await visitor.ask("GET", apiPaths.status, { id: secret.id })).json).toEqual({ state: "gone", reason: "attempts" });
    // Personne ne lira plus la réponse : elle ne reste pas, l'identifiant non plus.
    await expect.poll(() => readdir(join(data, "erase"))).toEqual([]);
  });

  it("n'efface que ce que désigne un identifiant, quoi qu'on range là", async () => {
    const data = newData();
    const { local, log } = await launch(data);
    const secret = await visitorOf(local).createText();
    const foreign = ["notes", "notes.txt", `${secret.id}.txt`].toSorted();
    for (const name of foreign) await writeFile(join(data, "erase", name), String(secret.id));
    expect((await erase(data, { id: "A".repeat(22) })).printed).toContain("Aucun secret ni aucune demande à ce lien");
    // Il ne les prend pas non plus pour des demandes sans réponse, qu'il retirerait.
    expect((await readdir(join(data, "erase"))).toSorted()).toEqual(foreign);
    expect((await visitorOf(local).ask("GET", apiPaths.status, { id: secret.id })).json).toMatchObject({ state: "sealed" });
    expect(log()).not.toContain("échec");
  });
});
