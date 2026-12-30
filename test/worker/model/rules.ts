/** Toutes les règles du modèle, avec celles qui valent pour un secret comme pour une demande. */
import { answer, cancel, collect, createRequest, keep, look, unlock } from "./request-rules";
import { complete, create, download, expire, finish, open, part, received, status, withdraw } from "./secret-rules";
import { type Action, amid, type Around, ASKING, become, buried, each, isLate, only, type Outcome, type Rule, why, type World } from "./world";

/** Un lien signalé, effacé depuis le tableau de bord. Son fichier peut encore être en route : l'envoi s'arrête là. */
const neutralize: Rule = (world, around) => {
  const { is } = world.box;
  if (is === "request" && !isLate(world)) return only("true cancelled", buried(world, " cancelled"));
  if ((is === "sealed" || is === "sending") && !isLate(world)) return each("true attempts", finish(world, " attempts", around));
  return only(`false${why(world) || " null"}`, world);
};

/** Ce que l'alarme laisse derrière elle, à l'heure ou non. */
function afterAlarm(world: World, around: Around): World[] {
  const { box } = world;
  if (box.is === "gone" && !box.erased) return [become(world, { ...box, erased: true }), ...(around.broken ? [world] : [])];
  if (!isLate(world)) return [world];
  if (box.is === "gone") return [become(world, { is: "nothing" })];
  return box.is === "request" ? [buried(world, " expired")] : expire(world, around);
}

/** Il y a toujours une alarme tant que quelque chose est gardé. */
const ring: Rule = (world, around) => {
  if (world.box.is === "nothing") return only("silent", world);
  // « silent » aussi quand une autre alarme vient de sonner, et n'a pas encore remis la suivante.
  return [...each("rang", afterAlarm(world, around)), ...amid(around, "ring", () => only("silent", world))];
};

const RULES: Readonly<Record<string, Rule>> = {
  create(world, around, kind = "", check) {
    const begun = { ...world, check: check !== undefined };
    return kind === "request" ? createRequest(begun, around) : create(begun, around, kind);
  },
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
  keep,
  unlock,
  neutralize,
  ring,
  clock: (world, _around, milliseconds) => only("", { ...world, now: world.now + Number(milliseconds) }),
  restart: (world) => only("", world),
  r2: (world) => only("", world),
};

/** Ce qui est échu, ou resté dans R2, s'efface dès qu'on demande ce qu'il devient, comme l'alarme l'aurait fait. La réponse n'en dit rien. */
function askedLate(reply: string, world: World, around: Around): Outcome[] {
  const { box } = world;
  // Si une autre action finissait d'effacer le contenu au même moment, la pierre tombale attend l'alarme, déjà remise.
  const waiting = box.is === "gone" && box.erased ? amid(around, `ring ${ASKING}`, () => only(reply, world)) : [];
  return [...each(reply, afterAlarm(world, around)), ...waiting];
}

/** Tout ce que le service a le droit de répondre à cette action : une seule issue, sauf panne ou actions simultanées. */
export function outcomes(world: World, action: Action, around: Around): Outcome[] {
  const [verb = "", ...words] = action.split(" ");
  const rule = RULES[verb];
  if (rule === undefined) throw new Error(`action inconnue : ${action}`);
  const found = rule(world, around, ...words);
  if (!ASKING.split(" ").includes(verb)) return found;
  return found.flatMap(([reply, next]) => (isLate(next) || contentStored(next) === null ? askedLate(reply, next, around) : only(reply, next)));
}

/** Le contenu est-il dans R2 ? Null : l'un et l'autre se défendent, tant que R2 n'a pas confirmé l'avoir effacé. */
export function contentStored({ box }: World): boolean | null {
  return box.is === "gone" && !box.erased ? null : box.is === "sealed" || box.is === "opened";
}
