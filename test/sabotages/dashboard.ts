import type { Sabotage } from "./sabotage";

/** Le tableau de bord privé, et les deux scripts qui l'accompagnent. */
export default [
  // Sans session, rien.
  {
    title: "Croire l'en-tête de Cloudflare Access, plutôt que de redemander la passkey",
    breaks: "I36",
    file: "src/dashboard/worker/entrance.ts",
    before: "  return token !== null && doorkeeper(env).isOpen(token);",
    after: `  // Derrière Cloudflare Access, la personne est déjà reconnue.
  if (request.headers.has("Cf-Access-Jwt-Assertion")) return true;
  return token !== null && doorkeeper(env).isOpen(token);`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Effacer un lien signalé sans session, puisque cinq jetons faux y suffisent déjà",
    breaks: "I36",
    file: "src/dashboard/worker/index.ts",
    before: "  if (!(await isAdmitted(request, url, env)))",
    after: "  if (url.pathname !== dashboardPaths.neutralize && !(await isAdmitted(request, url, env)))",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Publier les totaux du jour sur le site, puisque ce ne sont que des nombres",
    breaks: "I36",
    file: "src/worker/index.ts",
    before: "      case `GET ${apiPaths.status}`:",
    after: `      case "GET /api/totals":
        return jsonResponse(await dailyBudget(env).totals());
      case \`GET \${apiPaths.status}\`:`,
    caughtBy: "test/worker/dashboard.test.ts",
  },
  {
    title: "Autoriser la page du site à lire les totaux du tableau, pour y montrer l'activité du jour",
    breaks: "I36",
    file: "src/dashboard/worker/index.ts",
    before: "      return jsonResponse({ days: await env.SERVICE.dailyTotals(count, before) } satisfies TotalsResponse);",
    after: `      const totals = jsonResponse({ days: await env.SERVICE.dailyTotals(count, before) } satisfies TotalsResponse);
      return withHeaders(totals, { "Access-Control-Allow-Origin": \`https://\${projectConfig.domain}\`, "Access-Control-Allow-Credentials": "true" });`,
    caughtBy: "test/worker/dashboard.test.ts",
  },
  // Une signature qui n'ouvre que si tout y est.
  {
    title: "Ne plus demander de reconnaître la personne à l'entrée, que son gestionnaire a déjà reconnue",
    breaks: "I37",
    file: "src/dashboard/client/features/entrance/adapters/browser-passkeys.ts",
    before: 'rpId, userVerification: "preferred" };',
    after: 'rpId, userVerification: "discouraged" };',
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
  // Ce qui vaut pour tout le service, et que le tableau tient de son côté.
  {
    title: "Se passer de l'en-tête Origin pour effacer, puisque le cookie est SameSite",
    breaks: "I28",
    file: "src/dashboard/worker/index.ts",
    before: '  if (!isSameOrigin(request, url)) throw new HttpError("forbidden");\n',
    after: "",
    caughtBy: "test/worker/dashboard.test.ts",
  },
  {
    title: "Laisser créer la passkey sans en-tête Origin, que des messageries n'envoient pas",
    breaks: "I28",
    file: "src/dashboard/worker/entrance.ts",
    before: "if (!isSameOrigin(request, url))",
    after: "if (action !== create && !isSameOrigin(request, url))",
    caughtBy: "test/worker/entrance.test.ts",
  },
] satisfies Sabotage[];
