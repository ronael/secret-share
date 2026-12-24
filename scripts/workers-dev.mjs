// Le nom workers.dev du compte Cloudflare : public, et choisi une seule fois.
//
// Sans lui, Cloudflare refuse le premier envoi d'un compte neuf (erreur 10063), même celui d'un
// Worker qui, comme ici, ne répond qu'à son propre domaine. wrangler ne propose d'en réserver un
// qu'aux Workers servis en workers.dev : la mise en ligne s'en charge donc, avant d'envoyer quoi
// que ce soit (scripts/deploy.mjs). Elle prend celui que tire ce fichier du domaine, parce que
// celui que le tableau de bord de Cloudflare donne de lui-même vient du nom du compte, qui porte
// par défaut l'adresse e-mail.
import { projectConfig } from "../src/project/config/index.ts";
import { Refusal } from "./cloudflare.mjs";
import { say } from "./language.mjs";

/** Ce que répond Cloudflare quand le compte n'a pas de nom, et quand un nom est déjà pris. */
const NO_NAME = 10007;
const TAKEN = 10031;

/** La même règle que wrangler. */
const VALID_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Le nom proposé : celui du domaine, sans son extension. */
export const SUGGESTED_NAME = projectConfig.domain.split(".").slice(0, -1).join("-");

/** Lit le nom du compte ou, avec `subdomain`, le réserve. Rend ce nom ; sinon, pourquoi il n'y en a pas. */
async function accountName(env, subdomain) {
  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/subdomain`, {
      ...(subdomain === undefined ? {} : { method: "PUT", body: JSON.stringify({ subdomain }) }),
      headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    const { result, errors } = await response.json();
    return { name: result?.subdomain, code: errors?.[0]?.code, reason: errors?.[0]?.message ?? `HTTP ${response.status}` };
  } catch (error) {
    return { reason: error.message };
  }
}

/** Assure que le compte a son nom : s'il manque, demande lequel et le réserve. `question` rend ce qui a été tapé. */
export async function ensureAccountName(env, question) {
  let account = await accountName(env);
  if (account.name) return;
  if (account.code !== NO_NAME) {
    // Pas de quoi s'arrêter : si le nom manque vraiment, Cloudflare refusera l'envoi, et rien ne sera en ligne.
    console.log(say(`  Le nom workers.dev du compte n'a pas pu être vérifié (${account.reason}).`, `  The account's workers.dev name could not be checked (${account.reason}).`));
    return;
  }
  console.log(
    say(
      "  Ce compte Cloudflare n'a pas encore de nom en workers.dev. Cloudflare en exige un avant tout envoi, même si le site ne s'en sert pas. Ce nom est public.",
      "  This Cloudflare account has no workers.dev name yet. Cloudflare requires one before any upload, even if the site never uses it. The name is public.",
    ),
  );
  while (!account.name) {
    const typed = await question(say(`  Nom à réserver (Entrée pour « ${SUGGESTED_NAME} ») : `, `  Name to reserve (Enter for "${SUGGESTED_NAME}"): `));
    const name = typed.toLowerCase() || SUGGESTED_NAME;
    if (!VALID_NAME.test(name)) {
      console.log(say("  Des lettres sans accent, des chiffres et des tirets, 63 au plus.", "  Unaccented letters, digits and hyphens, 63 at most."));
      continue;
    }
    account = await accountName(env, name);
    if (account.code === TAKEN) {
      console.log(say(`  « ${name} » est déjà pris.`, `  "${name}" is taken.`));
    } else if (!account.name) {
      throw new Refusal(
        say(
          `Cloudflare n'a pas réservé « ${name} » (${account.reason}). Ouvrez une fois la page Workers & Pages du compte, qui en crée un, puis relancez`,
          `Cloudflare did not reserve "${name}" (${account.reason}). Open the account's Workers & Pages page once, which creates one, then run this again`,
        ),
      );
    }
  }
  console.log(say(`  ${account.name}.workers.dev est réservé à ce compte.`, `  ${account.name}.workers.dev is reserved for this account.`));
}
