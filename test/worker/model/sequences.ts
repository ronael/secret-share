/** Tire des suites d'actions au hasard, et réduit celles qui échouent. */
import { Dice } from "../../shared/dice";
import type { Step } from "./play";
import { type Action, type Creation, DAY, HOUR, isFile, limits, MINUTE, partSizes } from "./world";

/** Juste avant et juste à l'échéance d'une lecture, d'un envoi, d'un secret ou d'une demande ; et bien après. */
const DEADLINES = [15 * MINUTE, HOUR, DAY, 7 * DAY];
const CLOCK = [1, MINUTE, 31 * DAY, ...DEADLINES.flatMap((deadline) => [deadline - 1, deadline])].map((time): Action => `clock ${time}`);
const FAULTS = ["x", "xx", "xxx", ".x", "?", "?x", "x?", ".?"].map((plan): Action => `r2 ${plan}`);
const SECRET_ACTIONS: readonly Action[] = [
  "status",
  "open A",
  "open B",
  "open C",
  "open A wrong",
  "open B wrong",
  "download A",
  "download B",
  "received A",
  "received B",
  "withdraw",
  "withdraw wrong",
  "part 1",
  "part 2",
  "part 1 short",
  "complete",
];
const REQUEST_ACTIONS: readonly Action[] = ["look", "answer 1", "answer 2", "answer 1 wrong", "collect", "collect wrong", "cancel", "cancel wrong"];
const ANY_ACTIONS: readonly Action[] = ["neutralize", "ring", "crash"];

/** Ce qui se dispute la même chose : c'est entre ces actions que le service pourrait dire oui à deux personnes. */
const RIVALS: readonly (readonly Action[])[] = [
  ["part 1", "part 2", "complete"],
  ["open A", "open B", "open C", "withdraw"],
  ["download A", "download B", "received A", "received B"],
  ["answer 1", "answer 2", "collect", "cancel"],
];
const rivalsOf = (action: Action): readonly Action[] =>
  RIVALS.find((family) => family.some((rival) => rival.split(" ")[0] === action.split(" ")[0])) ?? [action];

function creation(dice: Dice): Creation {
  if (dice.oneIn(4)) return "create request";
  // Un fichier en deux morceaux pèse huit mégaoctets : il est rare, pour que les suites restent rapides.
  const kind = dice.oneIn(16) ? "file2" : dice.pick(["text", "file"] as const);
  const lifetime = dice.pick(["1h", "1h", "1d", "7d"] as const);
  return dice.oneIn(8) ? `create ${kind} ${lifetime} unfollowed` : `create ${kind} ${lifetime}`;
}

/** Une vie ordinaire : le secret est lu, repris ou deviné ; la demande reçoit sa réponse, ou s'annule. */
function usualLife(dice: Dice, created: Creation): Action[] {
  if (created === "create request") return dice.pick<Action[]>([["answer 1", "collect"], ["cancel"]]);
  const page = dice.pick(["A", "B", "C"] as const);
  const read: Action[] = [`open ${page}`, `download ${page}`, `received ${page}`];
  const guessed = Array.from({ length: limits.openAttempts }, () => dice.pick<Action>(["open A wrong", "open B wrong"]));
  const sending: Action[] = isFile(created) ? [...(["part 1", "part 2"] as const).slice(0, partSizes(created).length), "complete"] : [];
  return [...sending, ...dice.pick<Action[]>([read, read, ["withdraw"], guessed])];
}

/** De quoi bousculer cette vie : une partie seulement des actions, qui y reviennent alors assez pour se combiner. */
function disturbances(dice: Dice, created: Creation): readonly Action[] {
  const some = (actions: readonly Action[], rarity: number) => actions.filter(() => dice.oneIn(rarity));
  // De temps en temps, une action de l'autre sorte : un secret doit ignorer ce qui s'adresse à une demande, et l'inverse.
  const own =
    created === "create request"
      ? [...some(REQUEST_ACTIONS, 2), ...some(SECRET_ACTIONS, 12)]
      : [...some(SECRET_ACTIONS, 2), ...some(REQUEST_ACTIONS, 12), ...some(FAULTS, 6)];
  const chosen = [...own, ...some(ANY_ACTIONS, 2), ...some(CLOCK, 6)];
  return chosen.length > 0 ? chosen : ANY_ACTIONS;
}

/** Une suite de cette graine : une vie ordinaire, bousculée au hasard. */
export function randomSequence(seed: number): Step[] {
  const dice = new Dice(seed);
  const start = creation(dice);
  const usual = usualLife(dice, start);
  const repertoire = disturbances(dice, start);

  const together = (first: Action, second: Action): Step => {
    const others = Array.from({ length: dice.below(3) }, () => dice.pick(repertoire));
    // Une échéance qui passe fait souvent sonner l'alarme au même moment.
    const alarmed = (action: Action): Action[] => (action.startsWith("clock") && dice.oneIn(2) ? [action, "ring"] : [action]);
    const beside = [second, ...others].filter((action) => !action.startsWith("r2")).flatMap(alarmed);
    if (beside.length === 0) return first;
    // D'un coup, une fois sur quatre. Jamais avec un plantage, dont le runtime ne dirait pas ce qu'il a interrompu ;
    // ni avec la création, qui doit d'abord donner l'adresse aux autres.
    const atOnce = dice.oneIn(4) && !first.startsWith("create") && ![first, ...beside].includes("crash");
    return [atOnce ? 0 : 1 + dice.below(1_000_000), first, ...beside];
  };
  const steps: Step[] = [dice.oneIn(8) ? together(start, dice.pick(repertoire)) : start];
  for (let left = 4 + dice.below(12); left > 0; left--) {
    const expected = dice.oneIn(2) ? usual.shift() : undefined;
    if (expected === undefined) {
      const next = dice.pick(repertoire);
      steps.push(next.startsWith("r2") || !dice.oneIn(3) ? next : together(next, dice.pick(repertoire)));
    } else {
      // Un pas ordinaire est disputé une fois sur deux.
      steps.push(dice.oneIn(2) ? together(expected, dice.pick(rivalsOf(expected))) : expected);
    }
  }
  return steps;
}

/** Les suites sans ce groupe d'actions simultanées : les mêmes l'une après l'autre, puis avec une de moins. */
function looser(steps: readonly Step[], index: number): Step[][] {
  const step = steps[index];
  if (step === undefined || typeof step === "string") return [];
  const [turns, ...actions] = step;
  // La création reste à sa place, en tête.
  const removable = [...actions.keys()].filter((position) => index > 0 || position > 0);
  const thinner = removable.map((position): Step => {
    const [first, ...others] = actions.toSpliced(position, 1) as [Action, ...Action[]];
    return others.length === 0 ? first : [turns, first, ...others];
  });
  return [steps.toSpliced(index, 1, ...actions), ...thinner.map((thin) => steps.toSpliced(index, 1, thin))];
}

/** Les suites un peu plus courtes que celle-ci, des plus courtes aux plus proches. */
function* shorter(steps: readonly Step[]): Generator<Step[]> {
  for (let size = steps.length - 1; size >= 1; size = Math.floor(size / 2)) {
    for (let start = 1; start < steps.length; start += size) yield steps.toSpliced(start, size);
  }
  for (const index of steps.keys()) yield* looser(steps, index);
}

/** Enlève tout ce qui n'est pas nécessaire à l'échec. Rend la suite réduite, et l'erreur qu'elle donne. */
export async function shrink(steps: readonly Step[], error: Error, failure: (steps: readonly Step[]) => Promise<Error | null>) {
  let smallest = { steps, error };
  for (let progress = true; progress; ) {
    progress = false;
    for (const candidate of shorter(smallest.steps)) {
      const found = await failure(candidate);
      if (found === null) continue;
      smallest = { steps: candidate, error: found };
      progress = true;
      break;
    }
  }
  return smallest;
}
