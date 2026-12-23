/** Toutes les règles du modèle, avec celles qui valent pour un secret comme pour une demande. */
import { answer, cancel, close, collect, createRequest, look } from "./request-rules";
import { complete, create, download, expire, finish, open, part, received, status, why, withdraw } from "./secret-rules";
import { type Action, amid, type Around, become, each, isLate, missed, only, type Outcome, type Rule, type World } from "./world";

/** Un lien signalé, effacé depuis le tableau de bord. */
const neutralize: Rule = (world, around) => {
  const { box } = world;
  if (box.is === "waiting" || box.is === "answered") return isLate(world) ? only("false expired", world) : only("true cancelled", close(world, " cancelled"));
  if (box.is === "sealed" && !isLate(world)) return each("true attempts", finish(world, " attempts", around));
  return only(`false${(box.is === "closed" ? box.why : why(world)) || " null"}`, world);
};

/** Ce que l'alarme laisse derrière elle, à l'heure ou non. */
function afterAlarm(world: World, around: Around): World[] {
  const { box } = world;
  if (box.is === "gone" && !box.erased) return [become(world, { ...box, erased: true }), ...(around.broken ? [world] : [])];
  if (!isLate(world)) return [world];
  if (box.is === "gone" || box.is === "closed") return [become(world, { is: "nothing" })];
  return box.is === "waiting" || box.is === "answered" ? [close(world, " expired")] : expire(world, around);
}

/** Il y a toujours une alarme tant que quelque chose est gardé. */
const ring: Rule = (world, around) => {
  if (world.box.is === "nothing") return only("silent", world);
  // « silent » aussi quand une autre alarme vient de sonner, et n'a pas encore remis la suivante.
  return [...each("rang", afterAlarm(world, around)), ...amid(around, "ring", () => only("silent", world))];
};

const RULES: Readonly<Record<string, Rule>> = {
  create: (world, around, kind) => (kind === "request" ? createRequest(world, around) : create(world, around, kind ?? "")),
  part,
  complete,
  status,
  open,
  download,
  received,
  withdraw,
  look,
  answer,
  collect,
  cancel,
  neutralize,
  ring,
  clock: (world, _around, milliseconds) => only("", { ...world, now: world.now + Number(milliseconds) }),
  crash: (world) => only("", world),
  r2: (world) => only("", world),
};

/** Ce que voulait la page, comme le compte le tableau de bord ; null si l'action ne passe pas par une page. */
function wantedBy(verb: string): "create" | "open" | "download" | "other" | null {
  if (["create", "part", "complete"].includes(verb)) return "create";
  if (verb === "open" || verb === "download") return verb;
  return verb === "ring" || verb === "neutralize" ? null : "other";
}

/** Tout ce que le service a le droit de répondre à cette action : une seule issue, sauf panne ou actions simultanées. */
export function outcomes(world: World, action: Action, around: Around): Outcome[] {
  const [verb = "", ...words] = action.split(" ");
  const rule = RULES[verb];
  if (rule === undefined) throw new Error(`action inconnue : ${action}`);
  if (!around.crashed || verb === "clock" || verb === "crash") return rule(world, around, ...words);
  // L'objet a planté : l'action n'a rien fait, ou a fait son travail, en entier ou non, sans pouvoir le dire.
  const usual = rule(world, { ...around, broken: true }, ...words);
  const wanted = wantedBy(verb);
  const silent = (next: World) => (wanted === null ? only("threw", next) : missed(next, wanted, around));
  return [...usual, ...[world, ...usual.map(([, next]) => next)].flatMap(silent)];
}

/** Le contenu est-il dans R2 ? Null : l'un et l'autre se défendent. */
export function contentStored({ box }: World): boolean | null {
  if (box.is === "sealed" || box.is === "opened") return true;
  if (box.is === "creating" || (box.is === "gone" && !box.erased)) return null;
  return box.is === "sending" && box.assembled;
}
