/**
 * Le Worker du tableau de bord, à sa propre adresse. Sa page et ses fichiers se servent à tous : ils
 * viennent d'un dépôt public et ne contiennent aucun chiffre. Les chiffres, et l'effacement d'un
 * lien, demandent une session, que seule la passkey ouvre (./entrance.ts). Il ne tient aucune donnée
 * du service : il les lui demande, par le point d'entrée prévu pour lui.
 */
import { projectConfig } from "../../project/config/index";
import { isSecretId } from "../../shared/protocol";
import { assetCacheControl, contentSecurityPolicy, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../../shared/security-headers";
import { errorResponse, HttpError, inHttps, isLocal, isSameOrigin, jsonResponse, readJson, secured, withHeaders } from "../../worker/http";
import { dashboardPaths, type Door, DOOR_ATTRIBUTE, GITHUB_API, type NeutralizeResponse, type SiteResponse, type TotalsResponse } from "../protocol";
import { type EntranceEnv, entrance, isAdmitted } from "./entrance";

export { Doorkeeper } from "./doorkeeper";

/** `SITE_ORIGIN` : le site à contrôler en développement local (scripts/dev.mjs) ; en ligne, c'est le domaine. */
type WorkerEnv = Pick<DashboardEnv, "ASSETS" | "SERVICE"> & EntranceEnv & { readonly SITE_ORIGIN?: string };

/** Les en-têtes du site, plus le droit d'interroger GitHub. */
export const DASHBOARD_HEADERS = { ...SECURITY_HEADERS, "Content-Security-Policy": contentSecurityPolicy([GITHUB_API]) };

/** Au-delà, un visiteur serait déjà parti. */
const SITE_TIMEOUT_MS = 8_000;

/** Demande la page d'accueil du site, comme un visiteur. */
async function siteAnswer(origin: string): Promise<SiteResponse> {
  try {
    const response = await fetch(`${origin}/`, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(SITE_TIMEOUT_MS) });
    await response.body?.cancel();
    return { answers: response.ok, status: response.status };
  } catch {
    return { answers: false, status: null };
  }
}

async function neutralize(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  if (!isSameOrigin(request, url)) throw new HttpError("forbidden");
  const body = (await readJson(request)) as { id?: unknown } | null;
  if (!isSecretId(body?.id)) throw new HttpError("invalid-request");
  // Le corps a pu traîner, et la session se fermer entre-temps, depuis un autre appareil : on le redemande juste avant d'effacer.
  if (!(await isAdmitted(request, url, env))) throw new HttpError("unauthorized");
  return jsonResponse((await env.SERVICE.neutralize(body.id)) satisfies NeutralizeResponse);
}

/** Ce que demande le tableau ouvert. */
async function api(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  if (!(await isAdmitted(request, url, env))) throw new HttpError("unauthorized");
  switch (`${request.method} ${url.pathname}`) {
    case `GET ${dashboardPaths.totals}`: {
      const [count, before] = [Number(url.searchParams.get("days")), url.searchParams.get("before") ?? undefined];
      return jsonResponse({ days: await env.SERVICE.dailyTotals(count, before) } satisfies TotalsResponse);
    }
    case `GET ${dashboardPaths.site}`:
      return jsonResponse(await siteAnswer(env.SITE_ORIGIN ?? `https://${projectConfig.domain}`));
    case `POST ${dashboardPaths.neutralize}`:
      return neutralize(request, url, env);
  }
  throw new HttpError("not-found");
}

/** La page, qui sait en arrivant si la porte est ouverte : elle n'a pas à le demander, ni à montrer un tableau vide. */
async function page(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  const door: Door = (await isAdmitted(request, url, env)) ? "open" : "closed";
  const written = new HTMLRewriter().on("html", { element: (html) => void html.setAttribute(DOOR_ATTRIBUTE, door) }).transform(await env.ASSETS.fetch(new URL("/", url)));
  return withHeaders(written, { "Cache-Control": PAGE_CACHE_CONTROL });
}

async function file(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  const asset = await env.ASSETS.fetch(request);
  return asset.ok || asset.status === 304 ? withHeaders(asset, { "Cache-Control": assetCacheControl(url.pathname) }) : asset;
}

async function route(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  const entering = await entrance(request, url, env);
  if (entering !== null) return entering;
  if (url.pathname.startsWith("/api/")) return api(request, url, env);
  if (request.method !== "GET" && request.method !== "HEAD") throw new HttpError("not-found");
  return url.pathname === "/" ? page(request, url, env) : file(request, url, env);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const secure = (response: Response) => secured(response, url, DASHBOARD_HEADERS);
    if (url.protocol === "http:" && !isLocal(url)) return secure(inHttps(url));
    try {
      return secure(await route(request, url, env));
    } catch (error) {
      if (error instanceof HttpError) return secure(errorResponse(error.code, error.extra));
      // En ligne, seul le type d'erreur est journalisé : un message peut contenir un identifiant.
      const kind = error instanceof Error ? error.name : "inconnue";
      // oxlint-disable-next-line no-console -- le type de l'erreur, et rien d'autre : sans lui, une panne ne laisserait aucune trace.
      console.error("Erreur inattendue", isLocal(url) ? error : kind);
      return secure(errorResponse("unavailable"));
    }
  },
} satisfies ExportedHandler<WorkerEnv>;
