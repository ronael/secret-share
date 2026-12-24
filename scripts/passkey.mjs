// Donne le lien qui crée la passkey du tableau de bord privé : la seule clé qui l'ouvre.
//
// Il sert la première fois, quand la passkey est perdue, ou pour en changer : la nouvelle remplace
// l'ancienne et ferme les sessions ouvertes. Le code du lien est tiré ici, sur le poste, et n'en
// sort que vers le tableau, pour vérifier qu'il le reconnaît. Le Worker n'en reçoit que
// l'empreinte et l'heure où il cesse de servir, dans un réglage secret (src/dashboard/setup-link.ts).
// Ce réglage part par GitHub : le script lance .github/workflows/passkey.yml, qui attend la même
// approbation qu'une mise en ligne, puis le donne au Worker avec le jeton Cloudflare de
// l'environnement « production ». Le journal du workflow, public, ne montre que l'empreinte, qui ne
// permet pas de retrouver le code. Elle est aussi dans le titre du lancement : qui peut écrire dans le
// dépôt peut en lancer un à lui au même moment, et le sien approuvé lui donnerait le tableau. Le script
// affiche le lien dès que le tableau reconnaît le code.
//
// Usage : pnpm passkey
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { dashboardPaths } from "../src/dashboard/protocol.ts";
import { readSetup, SETUP_FRAGMENT, writeSetup } from "../src/dashboard/setup-link.ts";
import { dashboardConfig, deployConfig } from "../src/project/config/index.ts";
import { askWrangler, cloudflareEnv, DASHBOARD_FILE, readWranglerConfig, Refusal, takeSecret, wranglerSucceeds } from "./cloudflare.mjs";
import { conclusionOf, dispatch } from "./github.mjs";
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
/** L'horloge de GitHub et celle du poste peuvent différer un peu. */
const CLOCK_SKEW_MS = 5 * 60_000;

/**
 * Ce que le tableau répond à ce code : « known » dès qu'il le reconnaît. Un réglage part en quelques
 * secondes, un nouveau domaine peut demander des minutes. Sinon « unknown » s'il l'a refusé jusqu'au bout,
 * et « silent » s'il n'a jamais répondu.
 */
async function answerTo(code) {
  // Le demander à son adresse avant qu'elle existe la ferait manquer une demi-heure sur ce réseau.
  await publishedAddress(dashboardConfig.domain);
  const request = { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ code }) };
  let answer = "silent";
  for (let tried = 0; tried < TRIES; tried++) {
    await sleep(TRY_EVERY_MS);
    const response = await fetch(ORIGIN + dashboardPaths.challenge, request).catch(() => null);
    if (response?.ok) return "known";
    answer = response?.status === 404 ? "unknown" : "silent";
  }
  return answer;
}

/** Sur GitHub, dans passkey.yml : donne au tableau le réglage reçu, s'il est bien formé et encore valable. */
export async function saveSetting() {
  const token = takeSecret("CLOUDFLARE_API_TOKEN");
  if (process.env.GITHUB_ACTIONS !== "true") {
    throw new Refusal(say(`--ci ne sert que dans le workflow ${deployConfig.passkeyWorkflow}, sur GitHub`, `--ci only runs in the ${deployConfig.passkeyWorkflow} workflow, on GitHub`));
  }
  const setting = process.env.PASSKEY_SETTING ?? "";
  const setup = readSetup(setting);
  const now = Date.now();
  if (setup === null) throw new Refusal(say("réglage illisible", "unreadable setting"));
  if (setup.expiresAt <= now) throw new Refusal(say("ce lien a déjà expiré : relancez pnpm passkey", "this link has already expired: run pnpm passkey again"));
  // Un lien ne sert pas plus longtemps que prévu, même demandé autrement que par ce script.
  if (setup.expiresAt > now + dashboardConfig.setupLinkSeconds * 1000 + CLOCK_SKEW_MS) {
    throw new Refusal(say("ce lien servirait plus longtemps que prévu", "this link would work longer than intended"));
  }
  if (token === undefined) {
    const environment = deployConfig.environment;
    throw new Refusal(
      say(
        `jeton absent : ajoutez CLOUDFLARE_API_TOKEN aux secrets de l'environnement « ${environment} » du dépôt`,
        `no token: add CLOUDFLARE_API_TOKEN to the secrets of the repository's "${environment}" environment`,
      ),
    );
  }
  const { account_id: accountId } = await readWranglerConfig(DASHBOARD_FILE);
  const env = cloudflareEnv(accountId, token);
  // Donner un réglage à un tableau qui n'est pas en ligne en créerait un vide.
  if (hadPasskeyLink(env) === null) {
    throw new Refusal(
      say(
        "Cloudflare ne trouve pas le tableau de bord, ou ne répond pas. La mise en ligne (pnpm deploy:prod) met le tableau en ligne, après le site.",
        "Cloudflare does not find the dashboard, or does not answer. The deployment (pnpm deploy:prod) puts the dashboard online, after the site.",
      ),
    );
  }
  if (!wranglerSucceeds(["secret", "put", SETTING, "--config", DASHBOARD_FILE], env, setting)) throw new Refusal(say("Cloudflare ne l'a pas enregistré.", "Cloudflare did not save it."));
  console.log(say("Réglage enregistré : le lien s'affiche sur le poste qui l'a demandé.", "Setting saved: the link shows on the computer that asked for it."));
}

/** Sur le poste : tire le code, fait donner son empreinte au tableau par GitHub, puis affiche le lien. */
export async function giveLink() {
  const { code, fragment, setting } = newPasskeyLink();
  const { expiresAt } = readSetup(setting);
  const { id, url } = await dispatch(deployConfig.passkeyWorkflow, { setting });
  console.log(
    say(
      `GitHub attend votre approbation, depuis votre téléphone ou ici :\n  ${url}\nLe titre de la page doit porter ce réglage :\n  ${setting}\nUn autre viendrait de quelqu'un d'autre, à qui il ouvrirait le tableau : refusez-le.`,
      `GitHub waits for your approval, from your phone or here:\n  ${url}\nThe page's title must carry this setting:\n  ${setting}\nAnother one would come from someone else, and would open the dashboard to them: reject it.`,
    ),
  );
  const conclusion = await conclusionOf(id, Math.max(0, (expiresAt - Date.now()) / 1000));
  if (conclusion === null) throw new Refusal(say("le lien a expiré avant la fin du workflow : relancez pnpm passkey", "the link expired before the workflow ended: run pnpm passkey again"));
  if (conclusion !== "success") throw new Refusal(say(`le workflow s'est arrêté sans donner le réglage au tableau (${conclusion}) : ${url}`, `the workflow stopped without giving the setting to the dashboard (${conclusion}): ${url}`));
  const answer = await answerTo(code);
  if (answer === "unknown") {
    throw new Refusal(
      say(
        "le tableau répond, mais ne reconnaît pas ce code : un autre réglage que le vôtre a pu être enregistré. Regardez qui l'a lancé, dans les lancements du workflow, et relancez pnpm passkey aussitôt : le nouveau remplace l'autre",
        "the dashboard answers, but does not know this code: another setting than yours may have been saved. Look at who started it, in the workflow's runs, and run pnpm passkey again at once: the new one replaces the other",
      ),
    );
  }
  const minutes = Math.floor((expiresAt - Date.now()) / 60_000);
  console.log(
    answer === "known"
      ? say(`\nOuvrez ce lien pour créer votre passkey. Il ne sert qu'une fois, dans les ${minutes} minutes :`, `\nOpen this link to create your passkey. It works once, within ${minutes} minutes:`)
      : say(
          `\nLe tableau ne répond pas encore à son adresse. Ce lien créera votre passkey dès qu'il répondra. Il ne sert qu'une fois, dans les ${minutes} minutes :`,
          `\nThe dashboard does not answer at its address yet. This link will create your passkey as soon as it does. It works once, within ${minutes} minutes:`,
        ),
  );
  console.log(`  ${ORIGIN}/${fragment}`);
  console.log(
    say(
      "\nLa nouvelle passkey remplacera l'ancienne, s'il y en a une, et fermera les sessions ouvertes. L'ancienne n'ouvrira plus rien : supprimez-la là où vous la gardez.",
      "\nThe new passkey will replace the old one, if there is one, and close the open sessions. The old one will no longer open anything: delete it from where you keep it.",
    ),
  );
}

if (import.meta.main) {
  try {
    await (process.argv.includes("--ci") ? saveSetting() : giveLink());
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(say(`\nPas de lien : ${error.message}`, `\nNo link: ${error.message}`));
    process.exit(1);
  }
}
