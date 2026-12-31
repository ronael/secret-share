/** Ce que le service promet pour un secret : un texte, ou un fichier envoyé en morceaux. */
import {
  amid,
  type Around,
  ASKING,
  become,
  buried,
  count,
  countCreated,
  countPart,
  each,
  fileSize,
  isFile,
  isLate,
  LIFETIME,
  limits,
  missed,
  only,
  type Outcome,
  partSizes,
  type Rule,
  why,
  type World,
} from "./world";

const GONE = "404 gone";

/** Ce qui a pu tout effacer pendant une action : celles-ci et, si l'échéance est passée entre-temps, toutes celles qui posent la question. */
const erasing = (verbs: string, { box }: World, { times }: Around): string =>
  "until" in box && times.some((time) => time >= box.until) ? `${verbs} ${ASKING}` : verbs;

/** Le secret finit : compté, et effacé de R2, sauf peut-être si R2 n'a pas répondu. */
export function finish(world: World, reason: string, { broken }: Around, missedBy: string | null = null): World[] {
  const counted = reason === "" ? world : count(world, reason.trim());
  return (broken ? [true, false] : [true]).map((erased) => buried(counted, reason, missedBy, erased));
}

/** L'échéance est passée. La page qui l'avait ouvert apprendra qu'elle est arrivée trop tard. */
export const expire = (world: World, around: Around): World[] => finish(world, why(world), around, world.box.is === "opened" ? world.box.by : null);

const sealed = (world: World, time: number): Outcome => [`201 ${time + LIFETIME}`, become(world, { is: "sealed", until: time + LIFETIME, tries: limits.openAttempts, guesses: [] })];

export const create: Rule = (world, around, kind) => {
  const begun = countCreated(world, "creations");
  if (around.broken) return finish(begun, "", around).flatMap((gone) => missed(gone, "create", around));
  if (kind === "text") return [sealed(begun, world.now)];
  const parts = partSizes(world.creation).map(() => false);
  const sends = (parts.length + 1) * limits.sendsPerPart;
  return only("201", become(begun, { is: "sending", until: world.now + limits.uploadWindowSeconds * 1000, sends, parts }));
};

/** Un morceau du fichier. Chaque envoi compte, même manqué, pour que personne n'en fasse sans fin. */
export const part: Rule = (world, around, number, short) => {
  const { box } = world;
  if (box.is !== "sending") return only(GONE, world);
  if (isLate(world) || box.sends === 0) return each(GONE, finish(world, "", around));
  // Le fichier est en train de s'assembler : plus rien n'y entre.
  const refused = amid(around, "complete", () => only(GONE, world));
  const index = Number(number) - 1;
  const size = partSizes(world.creation)[index];
  if (size === undefined) return [...only("400 invalid-request", world), ...refused];
  const sent = { ...box, sends: box.sends - 1 };
  // Un morceau refusé n'écrit rien : il ne compte pas non plus.
  if (short !== undefined) return [...only("400 invalid-request", world), ...refused];

  const received = countPart(world, size);
  const lost = missed(become(received, sent), "create", around);
  return [
    ...only("204", become(received, { ...sent, parts: box.parts.with(index, true) })),
    ...(around.broken ? lost : []),
    ...refused,
    // Pendant l'envoi, le fichier a fini de s'assembler, ou n'est plus attendu.
    ...amid(around, erasing("complete ring part neutralize", world, around), () => [...only(GONE, become(received, sent)), ...lost]),
  ];
};

export const complete: Rule = (world, around) => {
  const { box } = world;
  // La réponse s'était perdue : la même revient.
  if (box.is === "sealed" && isFile(world.creation)) return only(`201 ${box.until}`, world);
  if (box.is !== "sending") return only(GONE, world);
  if (isLate(world) || box.sends === 0) return each(GONE, finish(world, "", around));
  if (box.parts.includes(false)) return only("409 conflict", world);
  return [
    // Commencé à temps, l'assemblage finit même si l'échéance passe : la durée du secret part de là.
    ...around.times.map((time) => sealed(world, time)),
    ...(around.broken ? missed(become(world, { ...box, sends: box.sends - 1 }), "create", around) : []),
    // Une autre demande l'assemble déjà : ce n'est pas une panne.
    ...amid(around, "complete", () => only("503 unavailable", world)),
  ];
};

export const status: Rule = (world) => {
  const { box, creation } = world;
  if (box.is !== "sealed" || isLate(world)) return only(`200 gone${why(world)}`, world);
  return only(isFile(creation) ? `200 sealed file ${box.until} ${fileSize(creation)}` : `200 sealed text ${box.until} null`, world);
};

export const open: Rule = (world, around, page = "", wrong) => {
  const { box, creation } = world;
  if (box.is !== "sealed" && (box.is !== "opened" || box.by !== page)) return only(`${GONE}${why(world, page)}`, world);
  if (isLate(world)) return expire(world, around).flatMap((gone) => only(`${GONE}${why(gone, page)}`, gone));
  if (wrong !== undefined) {
    const guess = `${page} ${wrong}`;
    // La même page redonne le même jeton faux : elle n'avait pas eu la réponse, et il est déjà compté.
    if (box.guesses.includes(guess)) return only(`403 bad-token ${box.tries}`, world);
    // Ouvert, il l'est pour de bon : d'autres erreurs l'effacent, mais ne changent pas ce que lit le destinataire.
    if (box.tries === 1) return each("403 bad-token 0", finish(world, box.is === "opened" ? " opened" : " attempts", around));
    return only(`403 bad-token ${box.tries - 1}`, become(world, { ...box, tries: box.tries - 1, guesses: [...box.guesses, guess].toSorted() }));
  }
  // La page qui l'a ouvert peut le redemander, sans gagner ni temps, ni essais.
  const opened = box.is === "opened" ? box : ({ is: "opened", until: world.now + limits.receiveWindowSeconds * 1000, by: page, tries: limits.openAttempts, guesses: [] } as const);
  return [
    ...only(isFile(creation) ? `200 file ${fileSize(creation)}` : "200 text content", become(world, opened)),
    ...(around.broken ? missed(world, "open", around) : []),
  ];
};

export const download: Rule = (world, around, page = "") => {
  const { box } = world;
  if (box.is !== "opened" || box.by !== page) return only(`${GONE}${why(world, page)}`, world);
  if (isLate(world)) return each(`${GONE} unreceived`, expire(world, around));
  // Un texte part avec l'ouverture : il n'y a rien à télécharger.
  if (!isFile(world.creation)) return only(GONE, world);
  return [
    ...only("200 content", world),
    ...(around.broken ? missed(world, "download", around) : []),
    // Effacé entre l'accord de l'objet et la lecture de R2.
    ...amid(around, erasing("received ring open download", world, around), () => only(`${GONE} unreceived`, world)),
  ];
};

export const received: Rule = (world, around, page) => {
  const { box } = world;
  if (box.is === "opened" && box.by === page) return finish(world, " opened", around).map((gone) => [`200 ${gone.box.is === "gone" && gone.box.erased}`, gone]);
  const erased = box.is === "gone" && box.missedBy === page && box.erased;
  // « false » aussi tant qu'une autre action n'a pas fini d'effacer : l'alarme, ou n'importe quelle question.
  return [...only(`200 ${erased}`, world), ...amid(around, `ring ${ASKING}`, () => only("200 false", world))];
};

export const withdraw: Rule = (world, around, wrong) => {
  if (world.box.is !== "sealed" || isLate(world)) return only(`200 gone${why(world)}`, world);
  return wrong === undefined ? each("200 gone withdrawn", finish(world, " withdrawn", around)) : only("403 bad-token", world);
};
