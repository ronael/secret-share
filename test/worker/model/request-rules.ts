/** Ce que le service promet pour une demande de secret : une seule réponse, la première, et des doubles de la clé pour y revenir. */
import { become, type Box, buried, countCreated, isLate, limits, only, type Rule, why, type World } from "./world";

const LIFE = limits.requestSeconds * 1000;
type Request = Extract<Box, { is: "request" }>;

export const createRequest: Rule = (world) => {
  const until = world.now + LIFE;
  return only(`201 ${until}`, become(countCreated(world, "requests"), { is: "request", until, answer: null, passkey: null, passphrase: null, tries: {} }));
};

/** Une règle qui ne vaut que pour une demande encore là, et avec le bon jeton. Sinon, rien ne change. */
const whileThere =
  (rule: (request: Request, world: World, ...words: string[]) => readonly [reply: string, next: World]): Rule =>
  (world, _around, ...words) => {
    if (world.box.is !== "request" || isLate(world)) return only(`200 gone${why(world)}`, world);
    return words.at(-1) === "wrong" ? only("403 bad-token", world) : [rule(world.box, world, ...words)];
  };

/** Les essais qui restent à la phrase du moment. */
const triesLeft = ({ passphrase, tries }: Request): number => tries[passphrase ?? ""] ?? 0;

/** Le double de la passkey se donne à tout le monde ; de celui de la phrase, on dit seulement s'il est là, ou s'il n'a plus d'essais. */
const waysBack = (request: Request): string => (request.passkey === null ? "" : ` passkey${request.passkey}`) + (request.passphrase === null ? "" : ` ${triesLeft(request) > 0}`);

export const look = whileThere((request, world) => [(request.answer === null ? `200 waiting ${request.until} invitation` : "200 answered") + waysBack(request), world]);

export const answer = whileThere((request, world, number = "") => {
  if (request.answer !== null) return [request.answer === number ? "200 answered" : "409 conflict", world];
  return ["200 answered", become(world, { ...request, until: world.now + LIFE, answer: number })];
});

export const collect = whileThere((request, world) => {
  const common = `${request.until} keyring${waysBack(request)}`;
  return [request.answer === null ? `200 waiting ${common}` : `200 answered ${common} answer${request.answer}`, world];
});

/** Trop tard une fois la réponse là : elle reste. */
export const cancel = whileThere((request, world) => (request.answer === null ? ["200 gone cancelled", buried(world, " cancelled")] : ["200 answered", world]));

/**
 * Un double remplace le précédent de la même sorte, et ne touche à rien d'autre. Une phrase garde les essais qui lui
 * restent, même si d'autres l'ont remplacée entre-temps, et ne revient plus quand elle n'en a plus. Ces suites sont
 * trop courtes pour atteindre le nombre de dépôts et d'essais que permet une demande : test/worker/request.test.ts
 * s'en charge.
 */
export const keep = whileThere((request, world, kind, number = "") => {
  if (kind === "passkey") return ["200 kept", become(world, { ...request, passkey: number })];
  const tries = { [number]: limits.openAttempts, ...request.tries };
  return tries[number] === 0 ? ["409 conflict", world] : ["200 kept", become(world, { ...request, passphrase: number, tries })];
});

/** Le dernier jeton faux efface le double de la phrase, et lui seul. */
export const unlock = whileThere((request, world, number) => {
  const { passphrase } = request;
  const left = triesLeft(request) - 1;
  if (passphrase === null || left < 0) return ["403 bad-token 0", world];
  if (passphrase === number) return [`200 unlocked passphrase${number}`, world];
  return [`403 bad-token ${left}`, become(world, { ...request, tries: { ...request.tries, [passphrase]: left } })];
});
