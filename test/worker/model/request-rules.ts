/** Ce que le service promet pour une demande de secret : une seule réponse, la première. */
import { become, count, forgottenAt, isLate, limits, only, type Rule, type World } from "./world";

const LIFE = limits.requestSeconds * 1000;

export const createRequest: Rule = (world) => {
  const until = world.now + LIFE;
  return only(`201 ${until}`, become(count(world, "creations"), { is: "waiting", until }));
};

/** Ce qu'on dit d'une demande qui n'est pas ou plus là ; null si elle attend, ou si sa réponse est là. */
function closed(world: World): string | null {
  const { box } = world;
  if (box.is === "closed") return `200 gone${box.why}`;
  if (box.is !== "waiting" && box.is !== "answered") return "200 gone";
  return isLate(world) ? "200 gone expired" : null;
}

const refusal = (world: World, token: string | undefined) => closed(world) ?? (token === undefined ? null : "403 bad-token");

/** Il n'en reste que la raison. */
export const close = (world: World, reason: string): World => become(world, { is: "closed", until: forgottenAt(world.now), why: reason });

export const look: Rule = (world) => {
  const { box } = world;
  return only(closed(world) ?? (box.is === "waiting" ? `200 waiting ${box.until} invitation` : "200 answered"), world);
};

export const answer: Rule = (world, _around, letter = "", token) => {
  const { box } = world;
  const refused = refusal(world, token);
  if (refused !== null) return only(refused, world);
  if (box.is === "answered") return only(box.answer === letter ? "200 answered" : "409 conflict", world);
  return only("200 answered", become(world, { is: "answered", until: world.now + LIFE, answer: letter }));
};

export const collect: Rule = (world, _around, token) => {
  const { box } = world;
  const refused = refusal(world, token);
  if (refused !== null) return only(refused, world);
  if (box.is === "answered") return only(`200 answered ${box.until} keyring answer${box.answer}`, world);
  return only(`200 waiting ${box.is === "waiting" && box.until} keyring`, world);
};

export const cancel: Rule = (world, _around, token) => {
  const refused = refusal(world, token);
  if (refused !== null) return only(refused, world);
  // Trop tard : la réponse est là, et elle reste.
  return world.box.is === "answered" ? only("200 answered", world) : only("200 gone cancelled", close(world, " cancelled"));
};
