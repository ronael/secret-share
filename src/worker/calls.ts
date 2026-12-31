/**
 * Les requêtes du jour, vues d'un isolat. L'offre gratuite de Cloudflare en permet un nombre fixe, puis plus rien ne
 * répond jusqu'à minuit UTC. Le Worker les compte donc à peu près, sans écrire à chacune, et dit à qui attend une
 * réponse de la demander moins souvent quand la journée s'emballe. Les règles sont dans `limits.calls`, et le compteur
 * du jour (daily-budget.ts) les applique.
 */
import { projectConfig } from "../project/config/index";
import { nextUtcDay } from "../shared/day";
import { dailyBudget } from "./objects";

/** Une pause ressert ce temps-là : chaque question au compteur est une requête de plus, comptée comme les autres, et le rythme d'une journée change lentement. */
const PAUSE_KEPT_MS = 15 * 60_000;
/** « Rien à signaler » ressert bien moins : juste après minuit UTC, tous ceux qui attendent reprennent leur rythme, et il faut le voir vite. */
const NOTHING_KEPT_MS = 60_000;
/** Le compteur répond d'ordinaire en quelques centièmes de seconde. Au-delà de ce délai, on s'en passe. */
const LONGEST_WAIT_MS = 1_000;

/** Ce qu'en dit le compteur du jour ; null s'il se tait ou tombe en panne : une réponse qui attend passe avant l'économie. */
async function askedPause(env: Env): Promise<number | null> {
  try {
    return await Promise.race([dailyBudget(env).waitingPause(), new Promise<null>((resolve) => setTimeout(resolve, LONGEST_WAIT_MS, null))]);
  } catch {
    return null;
  }
}

export class DailyCalls {
  private known: { readonly pause: number | null; readonly until: number } = { pause: null, until: 0 };

  /** Cette requête est-elle celle qui compte pour les 250 ? Le hasard ne demande aucune mémoire : un isolat peut disparaître à tout moment. */
  isDrawn(): boolean {
    const { perDay, reports } = projectConfig.limits.calls;
    const [draw = 0] = crypto.getRandomValues(new Uint32Array(1));
    return draw < 2 ** 32 * (reports / perDay);
  }

  /** À faire après avoir répondu : personne n'attend ce compte, et sa panne ne regarde personne. */
  async count(env: Env): Promise<void> {
    try {
      await dailyBudget(env).countCalls();
    } catch {
      // Le compte du jour sera trop bas : les règles s'appliqueront un peu plus tard.
    }
  }

  /** La plus longue pause à conseiller à qui attend, en secondes ; null s'il peut garder son rythme. */
  async waitingPause(env: Env, ctx: ExecutionContext): Promise<number | null> {
    const now = Date.now();
    if (now < this.known.until) return this.known.pause;
    // Une seule question à la fois : ceux qui arrivent pendant ce temps reçoivent la réponse d'avant.
    this.known = { ...this.known, until: now + LONGEST_WAIT_MS };
    if (this.isDrawn()) ctx.waitUntil(this.count(env));
    const pause = await askedPause(env);
    this.known = { pause, until: Math.min(now + (pause === null ? NOTHING_KEPT_MS : PAUSE_KEPT_MS), nextUtcDay(now)) };
    return pause;
  }
}
