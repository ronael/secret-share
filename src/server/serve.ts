/** Le service : il démarre, répond, entretient ce qu'il garde, et s'arrête proprement. */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { projectConfig } from "../project/config/index";
import worker from "../worker/index";
import { box } from "../worker/objects";
import { readAssets, type WrittenPage } from "./assets";
import { answerErasures } from "./erasures";
import { createFront } from "./front";
import { say } from "./language";
import { refuse, reportFailure, tell } from "./log";
import { addressToOpen, options } from "./options";
import { openService } from "./service";

const { port, address, data, addressHeader } = options;

const ALARMS_EVERY_MS = 1000;
const ERASURES_EVERY_MS = 1000;
const CLEAN_EVERY_MS = 60 * 60_000;
/** Le temps laissé aux requêtes en cours quand on arrête le service. */
const STOP_MS = 10_000;
/** Ce que dit SQLite d'une base qu'un autre programme tient. */
const DATABASE_LOCKED = 5;

/** Pourquoi le service ne démarre pas. Rien ne vise encore un secret : le message du système peut se lire. */
function refuseToStart(error: Error): never {
  return refuse(`${say("Le service ne démarre pas\u00a0:", "The service cannot start:")} ${error.message}`);
}

/** Pourquoi il ne peut pas se servir de son dossier de données. */
function refuseData(error: Error & { code?: string; errcode?: number }): never {
  if (error.errcode === DATABASE_LOCKED) refuse(say(`Un autre service se sert déjà de ${data}.`, `Another service is already using ${data}.`));
  if (error.code !== "EACCES") return refuseToStart(error);
  const account = process.getuid?.();
  return refuse(
    say(
      `Le service ne peut pas écrire dans ${data}. Ce dossier doit appartenir au compte ${account}, qui le lance.`,
      `The service cannot write in ${data}. This folder must belong to account ${account}, which runs the service.`,
    ),
  );
}

/** Ses pages, qu'un autre fichier écrit : React n'entre pas dans celui-ci (scripts/instance-pages.mjs). */
const { pages } = (await import(new URL("pages.mjs", import.meta.url).href)) as { pages: readonly WrittenPage[] };
const assets = await readAssets(fileURLToPath(new URL("site", import.meta.url)), pages).catch(refuseToStart);
const { env: services, objects, bucket } = await openService(data, assets).catch(refuseData);
// Ce qui a expiré pendant un arrêt s'efface avant la première requête.
await objects.ringDueAlarms();

/** Ce que le Worker finit après avoir répondu continue seul ; son échec n'arrête pas le service. */
const context = { waitUntil: (work: Promise<unknown>) => void work.catch(() => undefined) } as unknown as ExecutionContext;

/**
 * Derrière un proxy, le service ne répond qu'à l'adresse que donnent ses réglages : ses pages disent
 * qui la tient, et cela ne vaut pour aucun autre nom qu'on ferait mener ici.
 */
async function answer(request: Request): Promise<Response> {
  const { domain } = projectConfig;
  const { hostname } = new URL(request.url);
  if (addressHeader === null || hostname === domain) return worker.fetch(request, services, context);
  const reason = say(`Ce site répond à l'adresse ${domain}, pas à ${hostname}. Elle se règle par SITE_DOMAIN.`, `This site answers at ${domain}, not at ${hostname}. SITE_DOMAIN sets it.`);
  return new Response(reason, { status: 421, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

const server = createFront(answer, addressHeader);
server.listen(port, address);
await once(server, "listening").catch(refuseToStart);
// Le message d'une erreur peut citer un fichier, donc un secret : dès maintenant, les journaux n'en gardent que le nom.
process.on("uncaughtException", (error) => {
  reportFailure(say("Arrêt imprévu\u00a0:", "Unexpected stop:"), error);
  process.exit(1);
});

const stopping = new AbortController();

/** Fait ce travail, et le refait jusqu'à l'arrêt après chaque pause. */
async function every(pause: number, work: () => Promise<void>): Promise<void> {
  do await work().catch((error: unknown) => reportFailure(say("Entretien en échec", "Upkeep failed"), error));
  while (await delay(pause, true, { signal: stopping.signal }).catch(() => false));
}

const upkeep = [
  every(ALARMS_EVERY_MS, () => objects.ringDueAlarms()),
  every(ERASURES_EVERY_MS, () => answerErasures(data, (id) => box(services, id).neutralize())),
  every(CLEAN_EVERY_MS, async () => {
    await bucket.sweep();
    objects.tidy();
  }),
];

/** Finit ce qui est en cours, puis ferme la base. Passé `STOP_MS`, tout s'arrête net, ce que les données supportent. */
async function stop(): Promise<void> {
  // Un même Ctrl+C arrive deux fois quand pnpm a lancé le service : le terminal l'envoie, et pnpm le répète.
  if (stopping.signal.aborted) return;
  setTimeout(() => process.exit(), STOP_MS).unref();
  stopping.abort();
  server.close();
  // Une connexion que le proxy garde ouverte n'attend plus rien, une fois sa dernière réponse partie.
  const closing = setInterval(() => server.closeIdleConnections(), 50);
  await Promise.all([once(server, "close"), ...upkeep]);
  clearInterval(closing);
  while (objects.busy) await delay(10);
  objects.close();
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void stop());

/** Où ouvrir le site, et ce qu'il reste à faire pour que les autres y viennent. */
function welcome({ port: listening }: AddressInfo): string {
  const [where, next] =
    addressHeader === null
      ? [addressToOpen(address, listening), say("Pour cette machine seulement. Pour les autres, il faut un proxy HTTPS\u00a0: docs/self-hosting.fr.md.", "For this machine only. For others, an HTTPS proxy is needed: docs/self-hosting.md.")]
      : [
          `https://${projectConfig.domain}`,
          say(
            `Son proxy HTTPS doit mener au port ${listening}, et donner l'adresse du visiteur dans ${addressHeader}.`,
            `Its HTTPS proxy must lead to port ${listening}, and give the visitor's address in ${addressHeader}.`,
          ),
        ];
  return `${projectConfig.name.display}: ${where} (${data})\n${next}`;
}
tell(welcome(server.address() as AddressInfo));
