/** Joue une suite d'actions sur le vrai service, et compare chaque réponse à ce que promet le modèle. */
import { reset, runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";
import { NO_FAILURES } from "../../../src/shared/daily-totals";
import { utcDay } from "../../../src/shared/day";
import { dailyBudget } from "../../../src/worker/objects";
import { Dice } from "../../shared/dice";
import { footprint, stubFor } from "../support";
import { contentStored, outcomes } from "./rules";
import { Service } from "./service";
import { type Action, type Around, type Creation, HOUR, type World } from "./world";

/**
 * Une action seule, ou plusieurs en même temps. Le nombre en tête tire au sort leur ordre : qui
 * commence, puis quel appel à R2 avance. À 0, elles partent toutes d'un coup, et le runtime décide.
 */
export type Step = Action | readonly [turns: number, ...actions: Action[]];

/** Le service n'a pas fait ce que le modèle promet. */
export class Mismatch extends Error {}

/** Une action jouée : la réponse reçue, et ce qui se passait autour. */
interface Played {
  readonly action: Action;
  readonly reply: string;
  readonly around: Around;
}

/** Une heure et demie avant minuit UTC, des années après l'heure réelle : aucune alarme ne sonne d'elle-même. */
const START = Date.UTC(2035, 5, 10, 22, 30);
/** Une action ne peut pas rester bloquée plus longtemps que cela. */
const PATIENCE_MS = 30_000;
/** Tout ce que garde une pierre tombale ; la page qui avait ouvert le secret, seulement si elle n'a pas confirmé. */
const TOMBSTONE = ["state", "reason", "readerHash", "deadline"];

const actionsOf = (step: Step): Action[] => (typeof step === "string" ? [step] : (step.slice(1) as Action[]));
const verbOf = (action: Action): string => action.split(" ")[0] ?? "";

/**
 * L'heure la plus tardive où l'alarme peut sonner sans rien oublier : l'échéance, ou dans l'heure si
 * R2 n'a pas encore tout effacé.
 */
function latestAlarm({ box, now }: World): number {
  if (!("until" in box)) return Number.POSITIVE_INFINITY;
  return box.is === "gone" && !box.erased ? now + HOUR : Math.max(box.until, now + HOUR);
}

/** L'heure qu'il est, puis celle où mène chaque avance de l'horloge. */
function timesDuring(actions: readonly Action[]): number[] {
  const times = [Date.now()];
  for (const action of actions) if (verbOf(action) === "clock") times.push((times.at(-1) ?? 0) + Number(action.split(" ")[1]));
  return times;
}

/** Les mêmes comptes s'écrivent pareil, dans quelque ordre qu'ils aient été faits. */
const written = (counted: Readonly<Record<string, number>>) => JSON.stringify(Object.entries(counted).toSorted(([left], [right]) => (left < right ? -1 : 1)));

/**
 * Les états possibles après ces réponses : ceux où mène au moins un ordre dans lequel le modèle les
 * aurait données l'une après l'autre. Aucun : le service a fait ce qu'il ne promet pas.
 */
function explain(world: World, played: readonly Played[]): World[] {
  if (played.length === 0) return [world];
  return played.flatMap(({ action, reply, around }, index) =>
    outcomes(world, action, around)
      .filter(([expected]) => expected === reply)
      .flatMap(([, next]) => explain(next, played.toSpliced(index, 1))),
  );
}

class Game {
  /** Ce que le secret ou la demande peut être devenu. Plusieurs états, quand les réponses ne tranchent pas. */
  private worlds: readonly World[];
  private readonly days = new Set<string>();
  /** Les pages à qui le contenu a été donné, et celles à qui on a dit pourquoi il n'est plus là. */
  private readonly readers = new Set<string>();
  private readonly dismissed = new Set<string>();

  constructor(
    private readonly service: Service,
    creation: Creation,
  ) {
    vi.setSystemTime(START);
    this.worlds = [{ now: START, creation, box: { is: "nothing" }, counted: {} }];
  }

  async step(step: Step): Promise<void> {
    const { bucket } = this.service;
    const actions = actionsOf(step);
    const verbs = actions.map(verbOf);
    const times = timesDuring(actions);
    // Le temps qui passe, seul, ne fait rien compter.
    if (verbs.some((verb) => verb !== "clock")) for (const time of times) this.days.add(utcDay(time));

    bucket.broken = false;
    const turns = typeof step === "string" ? 0 : step[0];
    const replies = turns === 0 ? await Promise.all(actions.map((action) => this.service.perform(action))) : await this.inTurns(new Dice(turns), actions);
    const around = { broken: bucket.broken, crashed: verbs.includes("crash"), times };
    const played = actions.map((action, index) => ({ action, reply: replies[index] ?? "", around: { ...around, beside: verbs.toSpliced(index, 1) } }));

    this.witness(played);
    const explained = this.worlds.flatMap((world) => explain(world, played));
    if (explained.length === 0) throw new Mismatch(this.surprise(played));
    this.worlds = [...new Map(explained.map((world) => [JSON.stringify(world), world])).values()];
    await this.checkContent();
  }

  /** Plus personne n'agit : les alarmes sonnent à leur heure, jusqu'à ce qu'il ne reste rien. */
  async settle(): Promise<void> {
    const { service } = this;
    const { id } = service;
    if (id === null) throw new Mismatch("la création n'a donné aucune adresse");
    service.bucket.plan = "";
    for (let rings = 0; rings < 8; rings++) {
      const { fields, alarm } = await service.kept(id);
      if (alarm === null) return this.checkNothingLeft(id);
      this.checkKept(fields, alarm);
      if (alarm > Date.now()) await this.step(`clock ${alarm - Date.now()}`);
      await this.step("ring");
    }
    throw new Mismatch("les alarmes n'en finissent pas");
  }

  /** Joue ces actions en faisant avancer une seule chose à la fois, tirée au sort. */
  private async inTurns(dice: Dice, actions: readonly Action[]): Promise<string[]> {
    const { bucket } = this.service;
    const replies: Promise<string>[] = [];
    let finished = 0;
    bucket.takesTurns = true;
    while (replies.length < actions.length || finished < actions.length - 1) {
      const patience = performance.now() + PATIENCE_MS;
      // Chacune a fini, ou attend son tour devant R2.
      while (finished + bucket.waiting.length < replies.length) {
        if (performance.now() > patience) throw new Mismatch("une action ne finit pas");
        await scheduler.wait(0);
      }
      const next = actions[replies.length];
      const choice = dice.below(bucket.waiting.length + (next === undefined ? 0 : 1));
      if (choice < bucket.waiting.length) bucket.release(choice);
      else if (next !== undefined) {
        const reply = this.service.perform(next).finally(() => {
          finished++;
        });
        replies.push(reply);
      }
    }
    // La dernière n'a plus personne à laisser passer.
    bucket.releaseAll();
    return Promise.all(replies);
  }

  /** Sans l'aide du modèle : une seule page reçoit le contenu, et jamais après avoir appris qu'il n'est plus là. */
  private witness(played: readonly Played[]): void {
    const asked = played.filter(({ action }) => /^(?:open|download)/.test(action)).map(({ action, reply }) => ({ page: action.split(" ")[1] ?? "", reply }));
    for (const { page } of asked.filter(({ reply }) => reply.startsWith("200"))) {
      this.readers.add(page);
      if (this.readers.size > 1) throw new Mismatch(`le contenu a été donné à deux pages : ${[...this.readers].join(" et ")}`);
      if (this.dismissed.has(page)) throw new Mismatch(`le contenu a été donné à la page ${page} après sa fin`);
    }
    for (const { page, reply } of asked) if (/^404 gone \w/.test(reply)) this.dismissed.add(page);
  }

  private surprise(played: readonly Played[]): string {
    const states = `  état : ${JSON.stringify(this.worlds.map(({ box }) => box))}`;
    const received = played.map(({ action, reply }) => `${action} → ${reply}`).join("\n           ");
    if (played.length > 1) return `aucun ordre n'explique ces réponses :\n           ${received}\n${states}`;
    const expected = this.worlds.flatMap((world) => played.flatMap(({ action, around }) => outcomes(world, action, around).map(([reply]) => reply)));
    return `reçu :    ${received}\n  attendu : ${[...new Set(expected)].join(" | ")}\n${states}`;
  }

  /** Le contenu est dans R2 tant qu'il peut être lu, et n'y est plus après. */
  private async checkContent(): Promise<void> {
    const stored = await this.service.bucket.storesContent();
    this.worlds = this.worlds.filter((world) => (contentStored(world) ?? stored) === stored);
    if (this.worlds.length === 0) throw new Mismatch(stored ? "le contenu est resté dans R2" : "le contenu n'est plus dans R2");
  }

  /** L'alarme n'oublie personne, et rien ne reste d'un secret terminé, sauf pourquoi. */
  private checkKept(fields: readonly string[], alarm: number): void {
    const ended = this.worlds.every(({ box }) => box.is === "closed" || (box.is === "gone" && box.erased));
    const extra = fields.filter((name) => !TOMBSTONE.includes(name));
    if (ended && extra.length > 0) throw new Mismatch(`l'objet garde encore : ${extra.join(", ")}`);
    this.worlds = this.worlds.filter((world) => alarm <= latestAlarm(world));
    if (this.worlds.length === 0) throw new Mismatch("l'alarme sonnera trop tard");
  }

  /** Tout est fini : l'objet est vide, R2 aussi, et les totaux de chaque jour disent ce qui s'est passé. */
  private async checkNothingLeft(id: string): Promise<void> {
    if (!this.worlds.some(({ box }) => box.is === "nothing")) throw new Mismatch("plus aucune alarme n'est prévue");
    if ((await footprint(stubFor(id))).tables.length > 0) throw new Mismatch("il reste des données que plus rien n'effacera");
    const leftovers = await this.service.bucket.leftovers();
    if (leftovers.length > 0) throw new Mismatch(`il reste dans R2 : ${leftovers.join(", ")}`);
    const counted: Record<string, number> = {};
    for (const day of this.days) {
      const budget = dailyBudget(env, day);
      const totals = await budget.totals();
      if (totals === null) continue;
      const { creations, bytes, endings, failures = NO_FAILURES } = totals;
      const failed = Object.entries(failures).map(([wanted, amount]) => [`failed ${wanted}`, amount]);
      const amounts = { creations, bytes, ...endings, ...(Object.fromEntries(failed) as Record<string, number>) };
      for (const [what, amount] of Object.entries(amounts)) if (amount !== 0) counted[`${day} ${what}`] = amount;
      // La suite suivante recommence le même jour.
      await runDurableObjectAlarm(budget);
    }
    const said = written(counted);
    const expected = this.worlds.map((world) => written(world.counted));
    if (!expected.includes(said)) throw new Mismatch(`les totaux du jour ne tombent pas juste\n  comptés :  ${said}\n  attendus : ${[...new Set(expected)].join(" | ")}`);
  }
}

/** Joue une suite entière, dont la première action crée le secret ou la demande. Lance `Mismatch` si le modèle promettait autre chose. */
export async function play(steps: readonly Step[]): Promise<void> {
  const creation = steps.flatMap(actionsOf)[0] as Creation;
  const game = new Game(await Service.open(creation), creation);
  let index = 0;
  try {
    for (; index < steps.length; index++) await game.step(steps[index] as Step);
    await game.settle();
  } catch (error) {
    const when = index < steps.length ? `étape ${index + 1}` : "une fois tout terminé";
    if (error instanceof Mismatch) error.message = `${when}, ${error.message}`;
    // Rien de cette suite ne doit gêner la suivante.
    await reset();
    throw error;
  }
}
