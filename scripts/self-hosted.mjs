// Joue un parcours de bout en bout sur un site installé chez quelqu'un, sans Cloudflare :
// `node --import ./scripts/self-hosted.mjs scripts/e2e.mjs`. `projectConfig` y dit ce que dit ce site, avec
// les réglages ci-dessous, et local-service.mjs démarre son service au lieu du Worker.
//
// Le parcours lit la configuration avant tout le reste : l'échange se fait donc avant lui, et au même
// endroit que dans la construction (`withInstance`, scripts/build-server.mjs).
import { registerHooks } from "node:module";

/** Un site inventé. Son domaine n'est pas l'adresse où il répond ici : un lien bâti sur lui se verrait. */
const SITE = { SITE_NAME: "Coffre d'essai", SITE_DOMAIN: "coffre.example", SITE_OPERATOR: "Atelier d'essai", SITE_CONTACT: "contact@coffre.example" };
Object.assign(process.env, SITE);

const CONFIG = new URL("../src/project/config/index.ts", import.meta.url).href;
const INSTANCE = new URL("../src/server/instance.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, next) => next(specifier === "./instance.ts" && context.parentURL === CONFIG ? INSTANCE : specifier, context),
});
