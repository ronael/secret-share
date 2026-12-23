/** Ce que le service promet pour un secret : un texte, ou un fichier envoyé en morceaux. */
import {
  amid,
  type Around,
  become,
  count,
  each,
  fileSize,
  forgottenAt,
  GONE,
  isFile,
  isLate,
  lifetime,
  limits,
  MINUTE,
  missed,
  only,
  type Outcome,
  partSizes,
  type Rule,
  UNAVAILABLE,
  type World,
} from "./world";

/** Pourquoi le secret n'est pas ou plus là, dit à cette page ou à n'importe qui. */
export function why({ box, now }: World, page: string | null = null): string {
  if (box.is === "gone") return page !== null && box.missedBy === page ? " unreceived" : box.why;
  if (box.is === "opened") return " opened";
  return box.is === "sealed" && now >= box.until ? " expired" : "";
}

/** Le secret finit : compté une fois, et effacé de R2, sauf si R2 n'a pas répondu. Un plantage peut perdre le compte. */
export function finish(world: World, reason: string, { broken, crashed }: Around, missedBy: string | null = null): World[] {
  const counted = reason === "" ? [world] : [count(world, reason.trim()), ...(crashed ? [world] : [])];
  const gone = { is: "gone", until: forgottenAt(world.now), why: reason, missedBy } as const;
  return counted.flatMap((ended) => (broken ? [true, false] : [true]).map((erased) => become(ended, { ...gone, erased })));
}

/** L'échéance est passée. La page qui l'avait ouvert apprendra qu'elle est arrivée trop tard. */
export function expire(world: World, around: Around): World[] {
  return finish(world, why(world), around, world.box.is === "opened" ? world.box.by : null);
}

const sealed = (world: World, time: number): Outcome => {
  const until = time + lifetime(world.creation);
  return [`201 ${until}`, become(world, { is: "sealed", until, tries: limits.openAttempts })];
};

export const create: Rule = (world, around, kind) => {
  const { times, broken, crashed } = around;
  const counted = count(world, "creations");
  const parts = partSizes(world.creation).map(() => "missing" as const);
  const window = kind === "text" ? 5 * MINUTE : limits.uploadWindowSeconds * 1000;
  const sending = (time: number) => ({ is: "sending", until: time + window, sends: (parts.length + 1) * limits.sendsPerPart, parts, assembled: false }) as const;
  // Comptée le jour où elle a commencé, même si elle échoue le lendemain.
  const abandoned = times.flatMap((time) => finish(count(world, "creations", 1, time), "", around));
  return [
    ...times.flatMap((time) => (kind === "text" ? [sealed(counted, time)] : only("201", become(counted, sending(time))))),
    ...(broken ? abandoned.flatMap((gone) => missed(gone, "create", around)) : []),
    ...(crashed ? times.flatMap((time) => missed(become(counted, { is: "creating", until: time + window }), "create", around)) : []),
    // L'alarme a sonné avant que R2 réponde.
    ...amid(around, "ring", () => each("409 conflict", abandoned)),
  ];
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
  if (short !== undefined) return [...only("400 invalid-request", become(world, sent)), ...refused];

  const received = count(world, "bytes", size);
  const ignored = become(received, sent);
  const replaced = box.parts[index] === "missing" ? ignored : become(received, { ...sent, parts: box.parts.with(index, "doubtful") });
  const stored = become(received, { ...sent, parts: box.parts.with(index, "stored") });
  return [
    ...(box.assembled ? missed(ignored, "create", around) : only("204", stored)),
    ...(around.broken ? [ignored, replaced].flatMap((next) => missed(next, "create", around)) : []),
    ...refused,
    // Pendant l'envoi, le fichier a fini de s'assembler, ou n'est plus attendu.
    ...amid(around, "complete ring part", () => [ignored, replaced].flatMap((next) => [...only(GONE, next), ...missed(next, "create", around)])),
    // Le même morceau deux fois à la fois : R2 garde le dernier arrivé, l'objet le dernier annoncé.
    ...amid(around, "part", () => only("204", replaced)),
  ];
};

export const complete: Rule = (world, around) => {
  const { box } = world;
  // La réponse s'était perdue : la même revient.
  if (box.is === "sealed" && isFile(world.creation)) return only(`201 ${box.until}`, world);
  if (box.is !== "sending") return only(GONE, world);
  if (isLate(world) || box.sends === 0) return each(GONE, finish(world, "", around));
  if (box.parts.includes("missing")) return only("409 conflict", world);
  const sent = { ...box, sends: box.sends - 1 };
  const failed = missed(become(world, sent), "create", around);
  return [
    ...(box.parts.includes("doubtful") && !box.assembled ? failed : around.times.map((time) => sealed(world, time))),
    ...(around.broken ? [...failed, ...missed(become(world, { ...sent, assembled: true }), "create", around)] : []),
    // Une autre demande l'assemble déjà : ce n'est pas une panne.
    ...amid(around, "complete", () => only(UNAVAILABLE, world)),
    // Un morceau est arrivé une fois de plus pendant ce temps.
    ...amid(around, "part", () => failed),
    // L'échéance est passée pendant ce temps.
    ...amid(around, "ring part complete", () => each(GONE, finish(world, "", around))),
  ];
};

export const status: Rule = (world) => {
  const { box, creation } = world;
  if (box.is !== "sealed" || isLate(world)) return only(`200 gone${why(world)}`, world);
  const what = isFile(creation) ? `file ${box.until} ${fileSize(creation)}` : `text ${box.until} null`;
  return only(`200 sealed ${what}`, world);
};

export const open: Rule = (world, around, page = "", token) => {
  const { box, creation } = world;
  if (box.is !== "sealed" && (box.is !== "opened" || box.by !== page)) return only(`${GONE}${why(world, page)}`, world);
  if (isLate(world)) return expire(world, around).flatMap((gone) => only(`${GONE}${why(gone, page)}`, gone));
  if (token !== undefined) {
    if (box.is === "opened") return only("403 bad-token", world);
    if (box.tries === 1) return each("403 bad-token 0", finish(world, " attempts", around));
    return only(`403 bad-token ${box.tries - 1}`, become(world, { ...box, tries: box.tries - 1 }));
  }
  const reply = isFile(creation) ? `200 file ${fileSize(creation)}` : "200 text content";
  // La page qui l'a ouvert peut le redemander, sans gagner de temps.
  const deadlines = box.is === "opened" ? [box.until] : around.times.map((time) => time + limits.receiveWindowSeconds * 1000);
  return [
    ...deadlines.flatMap((until) => only(reply, become(world, { is: "opened", until, by: page }))),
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
    ...amid(around, "received ring open download", () => only(`${GONE} unreceived`, world)),
  ];
};

export const received: Rule = (world, around, page) => {
  const { box } = world;
  if (box.is === "opened" && box.by === page) return finish(world, " opened", around).map((gone) => [`200 ${gone.box.is === "gone" && gone.box.erased}`, gone]);
  const erased = box.is === "gone" && box.missedBy === page && box.erased;
  // « false » aussi tant qu'une autre action n'a pas fini d'effacer.
  return [...only(`200 ${erased}`, world), ...amid(around, "ring open download", () => only("200 false", world))];
};

export const withdraw: Rule = (world, around, token) => {
  if (world.box.is !== "sealed" || isLate(world)) return only(`200 gone${why(world)}`, world);
  if (token !== undefined || world.creation.endsWith("unfollowed")) return only("403 bad-token", world);
  return each("200 gone withdrawn", finish(world, " withdrawn", around));
};
