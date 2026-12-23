/**
 * Suivre ce qui attend sur le serveur (un secret envoyé, une demande de secret) : où en est-il,
 * et l'effacer tant qu'il attend. Quand le serveur ne répond plus, ce qu'on en savait reste
 * affiché, avec l'heure où c'était vrai ; et seule compte la réponse à la dernière question.
 */
import { ApiError } from "./http";

export type WatchQuestion = "check" | "erase";

/** `refused` : le serveur ne reconnaît pas ce lien, et n'a rien effacé. */
export type WatchProblem = "network" | "blocked" | "quota" | "refused";

/** Cela attend toujours. */
export interface Waiting<Info> {
  name: "waiting";
  info: Info;
  /** Quand le serveur l'a dit : ce qui est affiché était vrai à ce moment-là. */
  checkedAt: number;
  /** La question en cours. */
  asking: WatchQuestion | null;
  /** Depuis quand la page demande de confirmer l'effacement ; null si on ne l'a pas demandé. */
  confirmingSince: number | null;
  /** La dernière question restée sans réponse, et pourquoi. */
  failure: { question: WatchQuestion; problem: WatchProblem } | null;
}

/** Ce que montre la page. `Other` : les phases qui n'appartiennent qu'à elle, les fins pour commencer. */
export type WatchPhase<Info, Other> =
  /** Le serveur n'a pas encore répondu ; `slow` : depuis assez longtemps pour le dire. */
  | { name: "checking"; slow: boolean }
  /** Il n'a jamais répondu : on ne sait rien. */
  | { name: "unreachable"; problem: WatchProblem; asking: boolean }
  | Waiting<Info>
  | Other;

/** Ce que répond le serveur : cela attend toujours, ou une phase où il n'y a plus rien à suivre. */
export type WatchReply<Info, Other> = { waiting: Info } | { ended: Other };

export interface Watched<Info, Other> {
  check(): Promise<WatchReply<Info, Other>>;
  /** Absent : ce n'est pas à cette page de l'effacer. */
  erase?(): Promise<WatchReply<Info, Other>>;
}

/** La phase affichée, là où la garde le store de la page. */
export interface ShownPhase<Phase> {
  get(): Phase;
  set(phase: Phase): void;
}

export interface Watch<Info, Other> {
  /**
   * Demande où on en est : à l'arrivée, puis à chaque « Vérifier de nouveau ». Rend la réponse
   * affichée ; null si le serveur n'a pas répondu, ou si une autre question est en cours ou
   * posée depuis.
   */
  check(): Promise<WatchReply<Info, Other> | null>;
  /** La page redemande d'elle-même : rien ne bouge, sauf si la réponse a changé. */
  refresh(): Promise<void>;
  /** On revient sur l'onglet : la question est reposée si la réponse date un peu. */
  comeBack(): Promise<void>;
  /** Premier clic sur « Effacer » : la page demande de confirmer. */
  askToErase(): void;
  /** Finalement, on ne l'efface pas. */
  keep(): void;
  /** L'efface, une fois confirmé. */
  erase(): Promise<void>;
}

/** Au-delà, la page dit qu'elle attend la réponse du serveur. */
export const CHECK_PATIENCE_MS = 700;
/** En deçà, revenir sur l'onglet ne redemande rien : la réponse est encore fraîche. */
export const FRESH_MS = 30_000;
/** Le bouton qui confirme prend la place du premier : un double-clic ne vaut pas une confirmation. */
export const CONFIRM_AFTER_MS = 500;

export const CHECKING = { name: "checking", slow: false } as const;

export function watchProblem(error: unknown): WatchProblem {
  if (!(error instanceof ApiError)) return "network";
  if (error.code === "bad-token") return "refused";
  return error.code === "quota" || error.code === "blocked" ? error.code : "network";
}

type Named = { name: string };

function isWaiting<Info, Other extends Named>(phase: WatchPhase<Info, Other>): phase is Waiting<Info> {
  return phase.name === "waiting";
}

type Unreachable = Extract<WatchPhase<never, never>, { name: "unreachable" }>;
function isUnreachable<Info, Other extends Named>(phase: WatchPhase<Info, Other>): phase is Unreachable {
  return phase.name === "unreachable";
}

/** `server` null : le lien est abîmé, il n'y a rien à demander. */
export function watch<Info, Other extends Named>(
  shown: ShownPhase<WatchPhase<Info, Other>>,
  server: Watched<Info, Other> | null,
): Watch<Info, Other> {
  function answered(reply: WatchReply<Info, Other>): WatchPhase<Info, Other> {
    if ("ended" in reply) return reply.ended;
    const phase = shown.get();
    // Une confirmation affichée ne disparaît pas sous les yeux de qui revient pour la donner.
    const confirmingSince = isWaiting(phase) ? phase.confirmingSince : null;
    return { name: "waiting", info: reply.waiting, checkedAt: Date.now(), asking: null, confirmingSince, failure: null };
  }

  /** Ce qu'on savait reste affiché, avec l'heure où c'était vrai. */
  function unanswered(question: WatchQuestion, error: unknown): WatchPhase<Info, Other> {
    const problem = watchProblem(error);
    const phase = shown.get();
    return isWaiting(phase) ? { ...phase, asking: null, failure: { question, problem } } : { name: "unreachable", problem, asking: false };
  }

  // Effacer n'attend pas la fin d'une vérification : seule la réponse à la dernière question compte.
  let lastTurn = 0;
  async function ask(question: WatchQuestion): Promise<WatchReply<Info, Other> | null> {
    const pending = server?.[question]?.();
    if (pending === undefined) return null;
    lastTurn += 1;
    const turn = lastTurn;
    const next = await pending.then(
      (reply) => ({ reply, phase: () => answered(reply) }),
      (error: unknown) => ({ reply: null, phase: () => unanswered(question, error) }),
    );
    if (turn !== lastTurn) return null;
    shown.set(next.phase());
    return next.reply;
  }

  /** Montre que la question est posée ; faux si une autre est déjà en cours, ou s'il n'y a rien à demander. */
  function startChecking(): boolean {
    const phase = shown.get();
    if (isWaiting(phase) && phase.asking === null) shown.set({ ...phase, asking: "check", failure: null });
    else if (isUnreachable(phase) && !phase.asking) shown.set({ ...phase, asking: true });
    else return phase.name === "checking";
    return true;
  }

  async function check(): Promise<WatchReply<Info, Other> | null> {
    if (!startChecking()) return null;
    const patience = setTimeout(() => {
      if (shown.get().name === "checking") shown.set({ name: "checking", slow: true });
    }, CHECK_PATIENCE_MS);
    const reply = await ask("check");
    clearTimeout(patience);
    return reply;
  }

  return {
    check,

    async refresh() {
      const before = shown.get();
      const idle = isWaiting(before) && before.asking === null && before.confirmingSince === null;
      if (server === null || !idle) return;
      // Sans réponse, rien à dire : l'heure affichée est celle de la dernière.
      const reply = await server.check().catch(() => null);
      // La page a changé entre-temps : ce qu'elle montre est plus récent que cette réponse.
      if (reply !== null && shown.get() === before) shown.set(answered(reply));
    },

    async comeBack() {
      const phase = shown.get();
      const stale = isWaiting(phase) && Date.now() - phase.checkedAt >= FRESH_MS;
      if (stale || phase.name === "unreachable") await check();
    },

    askToErase() {
      const phase = shown.get();
      if (isWaiting(phase) && phase.confirmingSince === null) shown.set({ ...phase, confirmingSince: Date.now() });
    },

    keep() {
      const phase = shown.get();
      if (isWaiting(phase) && phase.asking !== "erase") shown.set({ ...phase, confirmingSince: null, failure: null });
    },

    async erase() {
      const phase = shown.get();
      if (!isWaiting(phase) || phase.asking === "erase" || phase.confirmingSince === null) return;
      if (Date.now() - phase.confirmingSince < CONFIRM_AFTER_MS) return;
      shown.set({ ...phase, asking: "erase", failure: null });
      await ask("erase");
    },
  };
}
