/**
 * Le Worker que lancent les tests : celui du site et, avec lui, le portier du tableau de bord, qui
 * tourne en ligne dans son propre Worker (wrangler.dashboard.jsonc).
 */
export { Doorkeeper } from "../../src/dashboard/worker/doorkeeper";
export * from "../../src/worker/index";
export { default } from "../../src/worker/index";
