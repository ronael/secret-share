// Trouve une adresse toute neuve sans la demander trop tôt.
//
// Cloudflare met quelques secondes à publier l'adresse d'un nouveau domaine. Demandée avant, elle
// « n'existe pas », et la box ou le fournisseur d'accès retient cette réponse une demi-heure : le
// site répond à tout le monde, sauf à qui vient de le mettre en ligne. Les serveurs de noms du
// domaine, eux, ne retiennent rien : c'est à eux que la mise en ligne demande (scripts/deploy.mjs).
import { Resolver, resolve4, resolveNs } from "node:dns/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { say } from "./language.mjs";

const TRY_EVERY_MS = 2000;
const TRIES = 60;

/** L'adresse n'est pas encore publiée. Toute autre erreur vient du réseau d'ici : attendre n'y changerait rien. */
const NOT_YET = ["ENOTFOUND", "ENODATA"];

/**
 * Les serveurs de noms qui répondent pour `host` : ceux du domaine au-dessus, s'il est chez
 * Cloudflare, sinon les siens. Dans cet ordre : poser au réseau d'ici une question sur `host`,
 * même celle-là, suffirait à lui faire retenir qu'il n'existe pas.
 */
async function nameServers(host) {
  const labels = host.split(".");
  for (let start = 1; start < labels.length - 1; start++) {
    const servers = await resolveNs(labels.slice(start).join(".")).catch(() => []);
    if (servers.some((server) => server.endsWith(".ns.cloudflare.com"))) return servers;
  }
  return resolveNs(host).catch(() => []);
}

/** L'adresse publiée pour `host`, dès qu'elle l'est ; null au bout de deux minutes, ou si le réseau d'ici empêche de la demander. */
export async function publishedAddress(host, everyMs = TRY_EVERY_MS) {
  const servers = await Promise.all((await nameServers(host)).map((server) => resolve4(server).catch(() => [])));
  if (servers.flat().length === 0) return null;
  const resolver = new Resolver({ timeout: 3000, tries: 1 });
  resolver.setServers(servers.flat());
  for (let tried = 0; tried < TRIES; tried++) {
    const answer = await resolver.resolve4(host).catch((error) => error.code);
    if (Array.isArray(answer)) return answer[0];
    if (!NOT_YET.includes(answer)) return null;
    if (tried === 0) console.log(say(`  ${host} est toute neuve : j'attends que Cloudflare la publie…`, `  ${host} is brand new: waiting for Cloudflare to publish it…`));
    await sleep(everyMs);
  }
  return null;
}
