/** Joue une suite d'actions sur le vrai service, et compare chaque réponse à ce que promet le modèle. */
import { reset, runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";
import { utcDay } from "../../../src/shared/day";
import { dailyBudget } from "../../../src/worker/objects";
import { afterAnswers } from "../after-answers";
import { footprint, stubFor } from "../support";
import { Dice } from "./dice";
import { contentStored, outcomes } from "./rules";
import { Service } from "./service";
import { type Action, type Around, type Creation, HOUR, type World } from "./world";

/** Une action seule, ou plusieurs en même temps : le nombre en tête tire au sort qui commence, puis quel appel à R2 avance. */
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
/** Ces nombres, sous leur nom et ce qui le précède : « failed open ». */
const named = (before: string, amounts: object): [string, number][] => Object.entries<number>({ ...amounts }).map(([what, amount]) => [before + what, amount]);

/** L'heure la plus tardive où l'alarme peut sonner sans rien oublier : l'échéance, ou dans l'heure si R2 n'a pas tout effacé. */
function latestAlarm({ box, now }: World): number {
  if (box.is === "nothing") return Number.POSITIVE_INFINITY;
  return box.is === "gone" && !box.erased ? now + HOUR : box.until;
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
  private readonly service: Service;
  /** Ce que le secret ou la demande peut être devenu. Plusieurs états, quand les réponses ne tranchent pas. */
  private worlds: readonly World[];
  private readonly days = new Set<string>();

  constructor(creation: Creation) {
    vi.setSystemTime(START);
    this.service = new Service(creation);
    this.worlds = [{ now: START, creation, check: false, box: { is: "nothing" }, counted: {} }];
  }

  async step(step: Step): Promise<void> {
    const { bucket } = this.service;
    const actions = actionsOf(step);
    const verbs = actions.map(verbOf);
    const times = timesDuring(actions);
    // Le temps qui passe, seul, ne fait rien compter.
    if (verbs.some((verb) => verb !== "clock")) for (const time of times) this.days.add(utcDay(time));

    bucket.broken = false;
    const replies = typeof step === "string" ? [await this.service.perform(step)] : await this.inTurns(new Dice(step[0]), actions);
    await afterAnswers.done();
    const { broken } = bucket;
    const played = actions.map((action, index) => ({ action, reply: replies[index] ?? "", around: { broken, times, beside: verbs.toSpliced(index, 1) } }));

    const explained = this.worlds.flatMap((world) => explain(world, played));
    if (explained.length === 0) throw new Mismatch(this.surprise(played));
    this.worlds = [...new Map(explained.map((world) => [JSON.stringify(world), world])).values()];
    // Le contenu est dans R2 tant qu'il peut être lu, et n'y est plus après.
    const stored = await bucket.storesContent();
    this.keep((world) => (contentStored(world) ?? stored) === stored, stored ? "le contenu est resté dans R2" : "le contenu n'est plus dans R2");
  }

  /** Plus personne n'agit : les alarmes sonnent à leur heure, jusqu'à ce qu'il ne reste rien. */
  async settle(): Promise<void> {
    this.service.bucket.plan = "";
    for (let rings = 0; rings < 8; rings++) {
      const { fields, alarm } = await this.service.kept();
      if (alarm === null) return this.checkNothingLeft();
      const extra = fields.filter((name) => !TOMBSTONE.includes(name));
      if (extra.length > 0 && this.worlds.every(({ box }) => box.is === "gone" && box.erased)) throw new Mismatch(`l'objet garde encore : ${extra.join(", ")}`);
      this.keep((world) => alarm <= latestAlarm(world), "l'alarme sonnera trop tard");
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
    for (;;) {
      const patience = performance.now() + PATIENCE_MS;
      // Chacune a fini, ou attend son tour devant R2, avec ce que l'objet finit après avoir répondu.
      while (finished + bucket.waiting.length < replies.length + afterAnswers.running) {
        if (performance.now() > patience) throw new Mismatch("une action ne finit pas");
        await scheduler.wait(0);
      }
      const next = actions[replies.length];
      const choices = bucket.waiting.length + (next === undefined ? 0 : 1);
      if (choices === 0) break;
      const choice = dice.below(choices);
      if (choice < bucket.waiting.length) bucket.release(choice);
      else if (next !== undefined) replies.push(this.service.perform(next).finally(() => finished++));
    }
    bucket.takesTurns = false;
    return Promise.all(replies);
  }

  /** Écarte les états que ce constat contredit. S'il n'en reste aucun, le service n'a pas tenu sa promesse. */
  private keep(agrees: (world: World) => boolean, otherwise: string): void {
    this.worlds = this.worlds.filter(agrees);
    if (this.worlds.length === 0) throw new Mismatch(otherwise);
  }

  private surprise(played: readonly Played[]): string {
    const states = `  état : ${JSON.stringify(this.worlds.map(({ box }) => box))}`;
    const received = played.map(({ action, reply }) => `${action} → ${reply}`).join("\n           ");
    if (played.length > 1) return `aucun ordre n'explique ces réponses :\n           ${received}\n${states}`;
    const expected = this.worlds.flatMap((world) => played.flatMap(({ action, around }) => outcomes(world, action, around).map(([reply]) => reply)));
    return `reçu :    ${received}\n  attendu : ${[...new Set(expected)].join(" | ")}\n${states}`;
  }

  /** Tout est fini : l'objet est vide, R2 aussi, et les totaux de chaque jour disent ce qui s'est passé. */
  private async checkNothingLeft(): Promise<void> {
    this.keep(({ box }) => box.is === "nothing", "plus aucune alarme n'est prévue");
    if ((await footprint(stubFor(this.service.id))).tables.length > 0) throw new Mismatch("il reste des données que plus rien n'effacera");
    if (await this.service.bucket.hasUnfinishedUpload()) throw new Mismatch("il reste dans R2 un envoi en plusieurs morceaux");
    const counted: Record<string, number> = {};
    for (const day of this.days) {
      const budget = dailyBudget(env, day);
      const { endings, failures = {}, checks, countries = {}, ...usage } = (await budget.totals()) ?? { endings: {} };
      const { endings: checkEndings = {}, ...checkUsage } = checks ?? {};
      const amounts = [
        ...named("", usage),
        ...named("", endings),
        ...named("failed ", failures),
        ...named("check ", checkUsage),
        ...named("check ", checkEndings),
        ...named("from ", countries),
      ];
      for (const [what, amount] of amounts) if (amount !== 0) counted[`${day} ${what}`] = amount;
      // La suite suivante recommence le même jour.
      await runDurableObjectAlarm(budget);
    }
    const expected = [...new Set(this.worlds.map((world) => written(world.counted)))].join(" | ");
    this.keep((world) => written(world.counted) === written(counted), `les totaux du jour ne tombent pas juste\n  comptés :  ${written(counted)}\n  attendus : ${expected}`);
  }
}

/** Joue une suite entière. Lance `Mismatch` si le modèle promettait autre chose. */
export async function play(steps: readonly Step[]): Promise<void> {
  const created = steps.flatMap(actionsOf).find((action) => verbOf(action) === "create");
  const game = new Game(created?.replace(" check", "") as Creation);
  let index = 0;
  try {
    for (; index < steps.length; index++) await game.step(steps[index] as Step);
    await game.settle();
  } catch (error) {
    const when = index < steps.length ? `étape ${index + 1}` : "une fois tout terminé";
    if (error instanceof Mismatch) error.message = `${when}, ${error.message}`;
    // Rien de cette suite ne doit gêner la suivante, pas même ce que ses objets n'ont pas fini.
    await reset();
    afterAnswers.running = 0;
    throw error;
  }
}
