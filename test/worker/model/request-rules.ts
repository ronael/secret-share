/** Ce que le service promet pour une demande de secret : une seule réponse, la première. */
import { become, type Box, buried, count, isLate, limits, only, type Rule, why, type World } from "./world";

const LIFE = limits.requestSeconds * 1000;
type Request = Extract<Box, { is: "request" }>;

export const createRequest: Rule = (world) => {
  const until = world.now + LIFE;
  return only(`201 ${until}`, become(count(world, "requests"), { is: "request", until, answer: null }));
};

/** Une règle qui ne vaut que pour une demande encore là, et avec le bon jeton. Sinon, rien ne change. */
const whileThere =
  (rule: (request: Request, world: World, ...words: string[]) => readonly [reply: string, next: World]): Rule =>
  (world, _around, ...words) => {
    if (world.box.is !== "request" || isLate(world)) return only(`200 gone${why(world)}`, world);
    return words.at(-1) === "wrong" ? only("403 bad-token", world) : [rule(world.box, world, ...words)];
  };

export const look = whileThere((request, world) => [request.answer === null ? `200 waiting ${request.until} invitation` : "200 answered", world]);

export const answer = whileThere((request, world, number = "") => {
  if (request.answer !== null) return [request.answer === number ? "200 answered" : "409 conflict", world];
  return ["200 answered", become(world, { ...request, until: world.now + LIFE, answer: number })];
});

export const collect = whileThere((request, world) => {
  const common = `${request.until} keyring`;
  return [request.answer === null ? `200 waiting ${common}` : `200 answered ${common} answer${request.answer}`, world];
});

/** Trop tard une fois la réponse là : elle reste. */
export const cancel = whileThere((request, world) => (request.answer === null ? ["200 gone cancelled", buried(world, " cancelled")] : ["200 answered", world]));
