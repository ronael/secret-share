/** Ce que le service promet pour une demande de secret : une seule réponse, la première, et des doubles de la clé pour y revenir. */
import { become, type Box, buried, count, isLate, limits, only, type Rule, why, type World } from "./world";

const LIFE = limits.requestSeconds * 1000;
type Request = Extract<Box, { is: "request" }>;

export const createRequest: Rule = (world) => {
  const until = world.now + LIFE;
  return only(`201 ${until}`, become(count(world, "requests"), { is: "request", until, answer: null, passkey: null, passphrase: null }));
};

/** Une règle qui ne vaut que pour une demande encore là, et avec le bon jeton. Sinon, rien ne change. */
const whileThere =
  (rule: (request: Request, world: World, ...words: string[]) => readonly [reply: string, next: World]): Rule =>
  (world, _around, ...words) => {
    if (world.box.is !== "request" || isLate(world)) return only(`200 gone${why(world)}`, world);
    return words.at(-1) === "wrong" ? only("403 bad-token", world) : [rule(world.box, world, ...words)];
  };

/** Le double de la passkey se donne à tout le monde ; de celui de la phrase, on dit seulement s'il est là, ou s'il n'a plus d'essais. */
const waysBack = ({ passkey, passphrase }: Request): string => (passkey === null ? "" : ` passkey${passkey}`) + (passphrase === null ? "" : ` ${passphrase.tries > 0}`);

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
 * Un double remplace le précédent de la même sorte, et ne touche à rien d'autre. La même phrase garde les essais qui
 * lui restent, et ne revient plus quand elle n'en a plus. Ces suites sont trop courtes pour atteindre le nombre de
 * dépôts et d'essais que permet une demande : test/worker/request.test.ts s'en charge.
 */
export const keep = whileThere((request, world, kind, number = "") => {
  if (kind === "passkey") return ["200 kept", become(world, { ...request, passkey: number })];
  if (request.passphrase?.number === number) return [request.passphrase.tries > 0 ? "200 kept" : "409 conflict", world];
  return ["200 kept", become(world, { ...request, passphrase: { number, tries: limits.openAttempts } })];
});

/** Le dernier jeton faux efface le double de la phrase, et lui seul. */
export const unlock = whileThere((request, world, number) => {
  const { passphrase } = request;
  if (passphrase === null || passphrase.tries === 0) return ["403 bad-token 0", world];
  if (passphrase.number === number) return [`200 unlocked passphrase${number}`, world];
  const tries = passphrase.tries - 1;
  return [`403 bad-token ${tries}`, become(world, { ...request, passphrase: { ...passphrase, tries } })];
});
