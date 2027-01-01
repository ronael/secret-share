/**
 * Le service tué net, puis relancé. Quoi qu'il arrive : un secret servi à une page ne va jamais à
 * une autre, un secret annoncé comme créé s'ouvre encore, et rien ne reste une fois tout expiré.
 */
import { randomInt } from "node:crypto";
import { cp, readdir } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { BEHIND_PROXY, filesIn, launch, newData, newFile, newText, newToken, proxiedVisitorOf, type Secret, visitorOf } from "./support/server";

const HOUR_MS = 60 * 60 * 1000;
const later = (hours: number) => ({ CLOCK_SHIFT: String(hours * HOUR_MS) });

type Visitor = ReturnType<typeof visitorOf>;

/** Un secret, et ce qu'en sait la page qui le lit : a-t-elle demandé, puis obtenu l'effacement ? */
interface Trip {
  readonly secret: Secret;
  readonly page: string;
  confirming: boolean;
  confirmed: boolean;
}

const trip = (secret: Secret): Trip => ({ secret, page: newToken(), confirming: false, confirmed: false });

/** Lit le secret en entier, puis le confirme. */
async function readOnce(visitor: Visitor, reading: Trip): Promise<void> {
  const { secret, page } = reading;
  expect((await visitor.read(secret, page))?.equals(secret.content)).toBe(true);
  reading.confirming = true;
  expect((await visitor.confirm(secret, page)).json).toEqual({ erased: true });
  reading.confirmed = true;
}

/** La même page revient après la panne, puis une autre : la première seule peut encore lire, tant qu'elle n'a pas confirmé. */
async function readAgain(visitor: Visitor, { secret, page, confirming, confirmed }: Trip): Promise<void> {
  if (!secret.announced) return;
  const again = await visitor.read(secret, page);
  // Coupée avant ou pendant l'ouverture, elle n'a rien perdu ; pendant qu'elle confirmait, elle avait déjà tout reçu.
  if (!confirming) expect(again?.equals(secret.content)).toBe(true);
  if (confirmed) expect(again).toBeNull();
  expect(await visitor.read(secret, newToken())).toBeNull();
}

/** Laisse tout expirer : les contenus s'effacent avant la première réponse, puis il ne reste d'eux aucune trace. */
async function letAllExpire(data: string): Promise<void> {
  // Tout secret d'ici dure une heure ; la raison de sa fin reste ensuite trente jours.
  const expired = await launch(data, later(2));
  expect(await filesIn(data)).toEqual([]);
  await expired.end("SIGKILL");

  const forgotten = await launch(data, later(40 * 24));
  // Reste au plus le dossier vide d'un envoi que rien ne désigne : le ménage l'efface, juste après l'ouverture du port.
  await expect.poll(() => readdir(join(data, "uploads"))).toEqual([]);
  expect(expired.log() + forgotten.log()).not.toContain("échec");
  await forgotten.end("SIGTERM");

  const database = new DatabaseSync(join(data, "objects.sqlite"), { readOnly: true });
  // Les totaux du jour, eux, restent 60 jours : ils ne disent rien d'aucun secret.
  expect(database.prepare("SELECT object FROM records WHERE object NOT LIKE 'DailyBudget/%'").all()).toEqual([]);
  database.close();
}

/** Un texte puis un fichier, créés, lus et effacés ; coupé juste avant l'action `step`, puis repris. Vrai s'il a fini avant elle. */
async function crashInUse(step: number): Promise<boolean> {
  const data = newData();
  const first = await launch(data, { CRASH_AT: String(step) });
  const visitor = visitorOf(first.local);
  const [text, file] = [trip(newText()), trip(newFile())];
  let survived = false;
  try {
    await visitor.createText(text.secret);
    await readOnce(visitor, text);
    await visitor.createFile(file.secret);
    await readOnce(visitor, file);
    survived = true;
  } catch (error) {
    await first.mustBeDead(error);
  }
  await first.end("SIGKILL");

  const second = await launch(data);
  const after = visitorOf(second.local);
  // Un envoi coupé en route se reprend où il en était.
  if (file.secret.id !== null && !file.secret.announced) await after.sendFile(file.secret).catch(() => after.endFile(file.secret));
  await readAgain(after, text);
  await readAgain(after, file);
  await second.end("SIGKILL");

  await letAllExpire(data);
  return survived;
}

/** Des secrets de chaque sorte, à l'arrêt : un texte et un fichier qui attendent, un texte ouvert, un envoi inachevé. */
async function leaveSecrets(): Promise<string> {
  const data = newData();
  const service = await launch(data);
  const visitor = visitorOf(service.local);
  await visitor.createText();
  await visitor.createFile();
  await visitor.read(await visitor.createText(), newToken());
  await visitor.startFile(newFile());
  await service.end("SIGKILL");
  return data;
}

/**
 * Relance le service une fois tout expiré, et le coupe juste avant l'action `step`. Vrai s'il a
 * ouvert son port avant elle. Un effacement coupé en route reprend une minute après.
 */
async function crashWhileErasing(left: string, step: number): Promise<boolean> {
  const data = newData();
  await cp(left, data, { recursive: true });
  const erasing = await launch(data, { ...later(1.5), CRASH_AT: String(step) });
  await erasing.end("SIGKILL");
  await letAllExpire(data);
  return erasing.local !== "";
}

/** Coupe à la première action, puis à la suivante, jusqu'à ce que le service finisse avant l'arrêt. Rend le nombre d'actions essayées. */
async function crashEverywhere(crashAt: (step: number) => Promise<boolean>): Promise<number> {
  const AT_ONCE = 6;
  for (let step = 1; ; step += AT_ONCE) {
    const survived = await Promise.all(Array.from({ length: AT_ONCE }, (_, index) => crashAt(step + index)));
    if (survived.includes(true)) return step + survived.indexOf(true) - 1;
  }
}

/** Un secret sous charge : toutes les pages qui ont tenté de l'ouvrir, et celles qui l'ont lu. */
interface Life {
  readonly secret: Secret;
  readonly pages: string[];
  readonly readers: Set<string>;
}

/** Un secret créé, puis ouvert par trois pages au même instant. */
async function live(visitor: Visitor, { secret, pages, readers }: Life): Promise<void> {
  await (secret.content.length === newText().content.length ? visitor.createText(secret) : visitor.createFile(secret));
  pages.push(newToken(), newToken(), newToken());
  await Promise.all(pages.map(async (page) => (await visitor.read(secret, page))?.equals(secret.content) === true && readers.add(page)));
}

describe("service tué net", () => {
  it("à chaque action d'un parcours : rien n'est donné deux fois, ni perdu, ni oublié", async () => {
    // Bien moins voudrait dire que l'arrêt ne tombe plus où il faut.
    expect(await crashEverywhere(crashInUse)).toBeGreaterThan(30);
  });

  it("pendant qu'il efface ce qui a expiré : la suite reprend au démarrage suivant", async () => {
    const left = await leaveSecrets();
    expect(await crashEverywhere((step) => crashWhileErasing(left, step))).toBeGreaterThan(10);
  });

  it("à un instant quelconque, en pleine charge, plusieurs fois de suite : chaque secret n'a qu'une page", async () => {
    const data = newData();
    const lives: Life[] = [];
    for (let round = 0; round < 8; round++) {
      const service = await launch(data, BEHIND_PROXY);
      const visitor = proxiedVisitorOf(service.local);
      const started = Array.from({ length: 6 }, (_, index): Life => ({ secret: index % 3 === 0 ? newFile() : newText(), pages: [], readers: new Set() }));
      lives.push(...started);
      const load = Promise.all(started.map((life) => live(visitor, life).catch(service.mustBeDead)));
      await delay(randomInt(100, 400));
      await service.end("SIGKILL");
      await load;
    }

    const service = await launch(data, BEHIND_PROXY);
    const visitor = proxiedVisitorOf(service.local);
    const announced = lives.filter(({ secret }) => secret.announced);
    // Sinon, l'arrêt tombe toujours trop tôt et l'épreuve ne prouve rien.
    expect(announced.length).toBeGreaterThan(5);
    for (const { secret, pages, readers } of announced) {
      for (const page of [...pages, newToken()]) if ((await visitor.read(secret, page))?.equals(secret.content) === true) readers.add(page);
      expect(readers.size).toBe(1);
    }
  });
});
