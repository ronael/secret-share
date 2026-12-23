// Donne le lien qui crée la passkey du tableau de bord privé : la seule clé qui l'ouvre.
//
// Le premier déploiement le donne aussi (scripts/deploy.mjs). Ensuite, cette commande sert quand la
// passkey est perdue, ou pour en changer : la nouvelle remplace l'ancienne et ferme les sessions
// ouvertes. Le code du lien est tiré ici ; le Worker n'en reçoit que l'empreinte et l'heure où il
// cesse de servir, dans un réglage secret (src/dashboard/setup-link.ts). Il faut donc le jeton
// Cloudflare du trousseau de ce Mac pour créer une passkey, et rien d'autre ne le permet.
//
// Usage : pnpm passkey
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { dashboardPaths } from "../src/dashboard/protocol.ts";
import { SETUP_FRAGMENT, writeSetup } from "../src/dashboard/setup-link.ts";
import { dashboardConfig } from "../src/project/config/index.ts";
import { askWrangler, cloudflareEnv, DASHBOARD_FILE, readWranglerConfig, Refusal, wranglerSucceeds } from "./cloudflare.mjs";
import { say } from "./language.mjs";
import { publishedAddress } from "./new-address.mjs";

/** Le réglage secret où le Worker trouve l'empreinte du code (src/dashboard/worker/entrance.ts). */
export const SETTING = "PASSKEY_SETUP";

/** Un lien tout neuf : son code, la fin de l'adresse qui le porte, et ce que le Worker en saura. */
export function newPasskeyLink(now = Date.now()) {
  const code = randomBytes(32).toString("base64url");
  const codeHash = createHash("sha256").update(code).digest("base64url");
  return { code, fragment: `${SETUP_FRAGMENT}${code}`, setting: writeSetup({ codeHash, expiresAt: now + dashboardConfig.setupLinkSeconds * 1000 }) };
}

/** Vrai si le tableau en ligne a déjà reçu un lien ; null si Cloudflare n'en dit rien : pas en ligne, ou pas de réponse. */
export function hadPasskeyLink(env) {
  const settings = askWrangler(["secret", "list", "--config", DASHBOARD_FILE], env);
  return settings === null ? null : JSON.parse(settings).some(({ name }) => name === SETTING);
}

const ORIGIN = `https://${dashboardConfig.domain}`;
const TRY_EVERY_MS = 5000;
const TRIES = 24;

/** Vrai dès que le tableau accepte ce code : un réglage part en quelques secondes, un nouveau domaine peut demander des minutes. */
async function isAccepted(code) {
  // Le demander à son adresse avant qu'elle existe la ferait manquer une demi-heure sur ce réseau.
  await publishedAddress(dashboardConfig.domain);
  const request = { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ code }) };
  for (let tried = 0; tried < TRIES; tried++) {
    await sleep(TRY_EVERY_MS);
    const response = await fetch(ORIGIN + dashboardPaths.challenge, request).catch(() => null);
    if (response?.ok) return true;
  }
  return false;
}

/** Prépare un lien de création et le donne ; faux si Cloudflare ne l'enregistre pas. */
export async function givePasskeyLink(env) {
  const { code, fragment, setting } = newPasskeyLink();
  if (!wranglerSucceeds(["secret", "put", SETTING, "--config", DASHBOARD_FILE], env, setting)) return false;
  const ready = await isAccepted(code);
  const minutes = dashboardConfig.setupLinkSeconds / 60;
  console.log(
    ready
      ? say(`\nOuvrez ce lien pour créer votre passkey. Il ne sert qu'une fois, dans les ${minutes} minutes :`, `\nOpen this link to create your passkey. It works once, within ${minutes} minutes:`)
      : say(
          `\nLe tableau ne répond pas encore à son adresse. Ce lien créera votre passkey dès qu'il répondra. Il ne sert qu'une fois, dans les ${minutes} minutes :`,
          `\nThe dashboard does not answer at its address yet. This link will create your passkey as soon as it does. It works once, within ${minutes} minutes:`,
        ),
  );
  console.log(`  ${ORIGIN}/${fragment}`);
  return true;
}

async function main() {
  const { account_id: accountId } = await readWranglerConfig(DASHBOARD_FILE);
  const env = cloudflareEnv(accountId);
  const replaces = hadPasskeyLink(env);
  // Donner un réglage à un tableau qui n'est pas en ligne en créerait un vide.
  if (replaces === null) {
    throw new Refusal(
      say(
        "Cloudflare ne trouve pas le tableau de bord, ou ne répond pas. Le déploiement (pnpm deploy:prod) met le tableau en ligne, après le site.",
        "Cloudflare does not find the dashboard, or does not answer. The deployment (pnpm deploy:prod) puts the dashboard online, after the site.",
      ),
    );
  }
  if (!(await givePasskeyLink(env))) throw new Refusal(say("Cloudflare ne l'a pas enregistré.", "Cloudflare did not save it."));
  if (replaces) {
    console.log(
      say(
        "\nLa nouvelle passkey remplacera l'ancienne, s'il y en a une, et fermera les sessions ouvertes. L'ancienne n'ouvrira plus rien : supprimez-la là où vous la gardez.",
        "\nThe new passkey will replace the old one, if there is one, and close the open sessions. The old one will no longer open anything: delete it from where you keep it.",
      ),
    );
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(say(`\nPas de lien : ${error.message}`, `\nNo link: ${error.message}`));
    process.exit(1);
  }
}
