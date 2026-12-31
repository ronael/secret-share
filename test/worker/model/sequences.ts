/** Tire des suites d'actions au hasard, et réduit celles qui échouent. */
import { Dice } from "./dice";
import type { Step } from "./play";
import { type Action, type Creation, DAY, HOUR, isFile, limits, MINUTE, partSizes } from "./world";

/** Juste avant et juste à l'échéance d'une lecture, d'un envoi, d'un secret ou d'une demande ; et bien après. */
const DEADLINES = [15 * MINUTE, HOUR, DAY, 7 * DAY];
const CLOCK = [1, MINUTE, 31 * DAY, ...DEADLINES.flatMap((deadline) => [deadline - 1, deadline])].map((time): Action => `clock ${time}`);
const FAULTS = ["x", "xx", "xxx", ".x", "?", "x?", ".?"].map((plan): Action => `r2 ${plan}`);
const ANY_ACTIONS: readonly Action[] = ["neutralize", "ring", "restart"];
const SENDING: readonly Action[] = ["part 1", "part 2", "part 1 short", "complete"];
/** Dans chaque famille, on se dispute la même chose : c'est là que le service pourrait dire oui à deux personnes. */
const READING: readonly (readonly Action[])[] = [
  ["open A", "open B", "open C", "withdraw"],
  ["open A wrong", "open B wrong", "open A other", "withdraw wrong", "status"],
  ["download A", "download B", "received A", "received B"],
];
const REQUEST_ACTIONS: readonly Action[] = [
  "look", "answer 1", "answer 2", "answer 1 wrong", "collect", "collect wrong", "cancel", "cancel wrong",
  "keep passkey 1", "keep passkey 2", "keep passkey 1 wrong", "keep passphrase 1", "keep passphrase 2", "keep passphrase 2 wrong", "unlock 1", "unlock 2",
];

/** Se fait toujours seul : ce que fera R2 ensuite, et un redémarrage. */
const isLonely = (action: Action): boolean => action.startsWith("r2") || action === "restart";

/** Une vie ordinaire : le secret est lu, repris ou deviné ; la demande reçoit sa réponse, change de phrase, se fait deviner la sienne ou s'annule. */
function usualLife(dice: Dice, created: Creation): Action[] {
  const guesses = Array.from({ length: limits.openAttempts });
  if (created === "create request") {
    const guessed = guesses.map((): Action => "unlock 2");
    const newPhrase: Action[] = ["unlock 2", "keep passphrase 2", "unlock 1", "unlock 2", "keep passphrase 1", "unlock 2"];
    return ["keep passkey 1", "keep passphrase 1", ...dice.pick<Action[]>([["answer 1", "collect", "unlock 1"], newPhrase, [...guessed, "look"], ["cancel"]])];
  }
  const page = dice.pick(["A", "B", "C"] as const);
  const read: Action[] = [`open ${page}`, `download ${page}`, `received ${page}`];
  // Assez de jetons faux différents pour épuiser les essais ; une page qui en redonne un n'en coûte pas un de plus.
  const guessed = (["A", "B", "C"] as const).flatMap((from): Action[] => [`open ${from} wrong`, `open ${from} other`]).slice(0, limits.openAttempts);
  const sending: Action[] = isFile(created) ? [...(["part 1", "part 2"] as const).slice(0, partSizes(created).length), "complete"] : [];
  return [...sending, ...dice.pick<Action[]>([read, read, ["withdraw"], guessed])];
}

/** Une suite de cette graine : une vie ordinaire, bousculée au hasard. */
export function randomSequence(seed: number): Step[] {
  const dice = new Dice(seed);
  // Un fichier en deux morceaux pèse huit mégaoctets : il est rare, pour que les suites restent rapides.
  const start = dice.oneIn(20) ? "create file2" : dice.pick<Creation>(["create text", "create text", "create file", "create request", "create request"]);
  const created: Action = dice.oneIn(3) ? `${start} check` : start;
  const isRequest = start === "create request";
  const families = isFile(start) ? [SENDING, ...READING] : READING;
  // Une partie seulement des actions, qui reviennent alors assez pour se combiner.
  const some = (actions: readonly Action[], rarity: number) => actions.filter(() => dice.oneIn(rarity));
  const repertoire = [...ANY_ACTIONS, ...some(CLOCK, 6), ...some(isRequest ? REQUEST_ACTIONS : families.flat(), 2), ...some(isRequest ? [] : FAULTS, 6)];

  const life = usualLife(dice, start);
  for (let left = 1 + dice.below(7); left > 0; left--) life.splice(dice.below(life.length + 1), 0, dice.pick(repertoire));

  // Seul R2 fait attendre un objet : il répond aux actions d'une demande l'une après l'autre.
  if (isRequest) return [created, ...life];
  const steps = life.map((action): Step => {
    if (isLonely(action) || dice.oneIn(3)) return action;
    // Une autre action la dispute, et quelques-unes de plus. Une échéance qui passe fait souvent sonner l'alarme au même moment.
    const rival = dice.pick(families.find((family) => family.includes(action)) ?? repertoire);
    const others = Array.from({ length: dice.below(3) }, () => dice.pick(repertoire));
    const beside = [rival, ...others].filter((other) => !isLonely(other)).flatMap((other): Action[] => (other.startsWith("clock") && dice.oneIn(2) ? [other, "ring"] : [other]));
    return beside.length === 0 ? action : [dice.below(1_000_000), action, ...beside];
  });
  return dice.oneIn(8) ? [dice.pick(FAULTS), created, ...steps] : [created, ...steps];
}

/** Cette suite avec une action de moins, puis avec un groupe d'actions simultanées défait. */
function* shorter(steps: readonly Step[]): Generator<Step[]> {
  for (const [index, step] of steps.entries()) {
    if (typeof step === "string") {
      if (!step.startsWith("create")) yield steps.toSpliced(index, 1);
      continue;
    }
    const [turns, ...actions] = step;
    yield steps.toSpliced(index, 1);
    yield steps.toSpliced(index, 1, ...actions);
    for (const position of actions.keys()) yield steps.toSpliced(index, 1, [turns, ...actions.toSpliced(position, 1)]);
  }
}

/** Enlève tout ce qui n'est pas nécessaire à l'échec. Rend la suite réduite, et l'erreur qu'elle donne. */
export async function shrink(steps: readonly Step[], error: Error, failure: (steps: readonly Step[]) => Promise<Error | null>): Promise<{ steps: readonly Step[]; error: Error }> {
  for (const candidate of shorter(steps)) {
    const found = await failure(candidate);
    if (found !== null) return shrink(candidate, found, failure);
  }
  return { steps, error };
}
