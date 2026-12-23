/**
 * Le Worker du tableau de bord, à sa propre adresse. Cloudflare Access en garde l'entrée, et il
 * revérifie le jeton d'Access pour tout ce qu'il sert, fichiers compris. Il ne tient aucune
 * donnée : il demande les totaux au service, par le point d'entrée prévu pour lui.
 */
import { projectConfig } from "../../project/config/index";
import { isSecretId } from "../../shared/protocol";
import { assetCacheControl, contentSecurityPolicy, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../../shared/security-headers";
import { type AccessEnv, isAdmitted, isLocal, skipsAccess } from "../../worker/admission";
import { errorResponse, HttpError, inHttps, isSameOrigin, jsonResponse, readJson, secured, withHeaders } from "../../worker/http";
import { dashboardPaths, GITHUB_API, type NeutralizeResponse, type SiteResponse, type TotalsResponse } from "../protocol";

/** `SITE_ORIGIN` : le site à contrôler en développement local (scripts/dev.mjs) ; en ligne, c'est le domaine. */
type WorkerEnv = Pick<DashboardEnv, "ASSETS" | "SERVICE"> & AccessEnv & { readonly SITE_ORIGIN?: string };

/** Les en-têtes du site, plus le droit d'interroger GitHub. */
export const DASHBOARD_HEADERS = { ...SECURITY_HEADERS, "Content-Security-Policy": contentSecurityPolicy([GITHUB_API]) };

/** Au-delà, un visiteur serait déjà parti. */
const SITE_TIMEOUT_MS = 8_000;

const REFUSED = `Accès réservé : Cloudflare Access n'a pas reconnu cette session.
Restricted: Cloudflare Access did not recognize this session.
`;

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
  return jsonResponse((await env.SERVICE.neutralize(body.id)) satisfies NeutralizeResponse);
}

async function route(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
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
  if (url.pathname.startsWith("/api/") || (request.method !== "GET" && request.method !== "HEAD")) throw new HttpError("not-found");
  const asset = await env.ASSETS.fetch(request);
  if (!asset.ok && asset.status !== 304) return asset;
  return withHeaders(asset, { "Cache-Control": url.pathname === "/" ? PAGE_CACHE_CONTROL : assetCacheControl(url.pathname) });
}

/** Ce que voit qui n'est pas admis : rien du tableau, pas même ses fichiers. */
function refusal(url: URL): Response {
  if (url.pathname.startsWith("/api/")) return errorResponse("unauthorized");
  return new Response(REFUSED, { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const secure = (response: Response) => secured(response, url, DASHBOARD_HEADERS);
    if (url.protocol === "http:" && !isLocal(url)) return secure(inHttps(url));
    try {
      return secure((await isAdmitted(request, url, env)) ? await route(request, url, env) : refusal(url));
    } catch (error) {
      if (error instanceof HttpError) return secure(errorResponse(error.code, error.extra));
      // En production, seul le type d'erreur est journalisé : un message peut contenir un identifiant.
      const kind = error instanceof Error ? error.name : "inconnue";
      console.error("Erreur inattendue", skipsAccess(url, env) ? error : kind);
      return secure(errorResponse("unavailable"));
    }
  },
} satisfies ExportedHandler<WorkerEnv>;
