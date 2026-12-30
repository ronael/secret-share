/**
 * Le Worker que lancent les tests : celui du site et, avec lui, le portier du tableau de bord, qui
 * tourne en ligne dans son propre Worker (wrangler.dashboard.jsonc).
 */
import { SecretBox as SiteBox } from "../../src/worker/index";
import { afterAnswers } from "./after-answers";

export { Doorkeeper } from "../../src/dashboard/worker/doorkeeper";
export * from "../../src/worker/index";
export { default } from "../../src/worker/index";

/** L'objet du site, qui compte en plus ce qu'il finit après avoir répondu. */
export class SecretBox extends SiteBox {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const waitUntil = ctx.waitUntil.bind(ctx);
    ctx.waitUntil = (work: Promise<unknown>) => {
      afterAnswers.running += 1;
      waitUntil(work.finally(() => (afterAnswers.running -= 1)));
    };
  }
}
