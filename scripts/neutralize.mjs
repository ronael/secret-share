// Neutralise un lien signalé sans l'ouvrir : cinq jetons faux, et le serveur efface le
// secret comme pour quiconque se tromperait cinq fois. Rien n'est lu ni déchiffré : seul
// l'identifiant du secret part au serveur, et la clé du lien ne sert à rien ici.
//
// Usage : pnpm neutralize [lien ou identifiant] [origine]. Sans argument, le script demande
// le lien, qui ne reste pas dans l'historique du terminal. L'origine est https://<domaine>, sauf si
// on en donne une autre. Celle du lien ne sert qu'à refuser : qui le signale peut y mettre son propre
// serveur, qui verrait l'adresse de ce poste et répondrait « effacé » à la place du service.
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { projectConfig } from "../src/project/config/index.ts";
import { printable, say } from "./language.mjs";

/** Les chemins et l'en-tête de l'API, comme dans src/shared/protocol.ts (un test le vérifie). */
export const API = { status: "/api/status", open: "/api/open", requestStatus: "/api/request/status", header: "Secret-Id" };

const ID = /^[A-Za-z0-9_-]{22}$/;
/** Le secret dans un lien : `#v1.<identifiant>.…`, ou `%23v1.…` quand un outil a remplacé le `#`. */
const IN_LINK = /(?:#|%23)[vV]1\.([A-Za-z0-9_-]{22})\./;
/** Le lien d'une demande de secret, à envoyer ou à garder. */
const REQUEST_LINK = /(?:#|%23)[dr]1\./i;
/** Le serveur efface au cinquième jeton faux ; au-delà, c'est qu'il ne répond pas comme prévu. */
const MAX_SENDS = projectConfig.limits.openAttempts + 1;

/** Le secret d'un lien : son identifiant et l'origine où il mène ; null si rien n'y ressemble. */
function readLink(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const match = IN_LINK.exec(`${url.pathname}${url.hash}`);
  return match === null ? null : { id: match[1], origin: url.origin };
}

/** Le secret visé à cette origine : son identifiant, jamais la clé du lien. Null si rien n'y ressemble, ou s'il est ailleurs. */
export function target(input, origin) {
  const text = input.trim();
  if (ID.test(text)) return { id: text, origin };
  const found = readLink(text);
  return found?.origin === origin ? found : null;
}

/** Pourquoi cette saisie ne désigne aucun secret de cette origine, et quoi faire. */
export function refusal(input, origin) {
  // Un jeton faux n'efface pas une demande : n'importe qui l'annulerait, puisque son lien circule.
  if (REQUEST_LINK.test(input)) {
    return say(
      "C'est le lien d'une demande de secret\u00a0: elle s'annule depuis le tableau de bord, qui reconnaît ce lien.",
      "This is the link of a request for a secret: cancel it from the dashboard, which recognizes this link.",
    );
  }
  const elsewhere = readLink(input.trim())?.origin;
  if (elsewhere === undefined) return say("Ni un lien ni un identifiant de secret.", "Neither a link nor a secret id.");
  return say(
    `Ce lien mène à ${elsewhere}, pas à ${origin}\u00a0: ce service n'y peut rien, et ce script ne le contacte pas. Pour une autre instance à vous\u00a0: pnpm neutralize <lien> <son adresse>.`,
    `This link leads to ${elsewhere}, not to ${origin}: this service can do nothing about it, and this script does not contact it. For another instance of yours: pnpm neutralize <link> <its address>.`,
  );
}

function randomToken() {
  return randomBytes(32).toString("base64url");
}

/**
 * Envoie des jetons faux jusqu'à l'effacement, puis demande au serveur ce qu'il en est.
 * Rend `{ before, after }` : l'état avant (« sealed » ou « gone », avec sa raison), et après.
 * Faute de secret à cet identifiant, `asked` y ajoute l'état de la demande qu'il désigne peut-être.
 */
export async function neutralize(origin, id, request = fetch) {
  const headers = { [API.header]: id };
  const status = async (path = API.status) => {
    const response = await request(origin + path, { headers, cache: "no-store", redirect: "error" });
    if (!response.ok) throw new Error(say(`le serveur répond ${response.status} à la question de l'état`, `the server answers ${response.status} when asked for the state`));
    return response.json();
  };
  const before = await status();
  // Un identifiant seul ne dit pas ce qu'il désigne, et l'état d'un secret ne dit rien d'une demande.
  if (before.state === "gone" && before.reason === undefined) return { before, after: before, asked: await status(API.requestStatus) };
  if (before.state !== "sealed") return { before, after: before };
  for (let sent = 0; sent < MAX_SENDS; sent++) {
    const response = await request(origin + API.open, {
      method: "POST",
      redirect: "error",
      // La page fait de même : le serveur refuse une ouverture venue d'un autre site.
      headers: { ...headers, "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ token: randomToken(), readerToken: randomToken() }),
    });
    const body = await response.json().catch(() => ({}));
    if (body.error === "gone") break;
    if (body.error !== "bad-token") {
      const answer = `${response.status} ${printable(String(body.error ?? ""))}`;
      throw new Error(say(`réponse inattendue à un jeton faux\u00a0: ${answer}`, `unexpected answer to a wrong token: ${answer}`));
    }
    if (body.attemptsLeft === 0 || body.attemptsLeft === null) break;
  }
  return { before, after: await status() };
}

/** Ce que l'opérateur lit, d'après l'état final. */
export function outcome({ before, after, asked = {} }) {
  if (asked.state === "waiting" || asked.state === "answered") {
    return {
      ok: false,
      text: say(
        "C'est une demande de secret, et elle est toujours là\u00a0: effacez-la depuis le tableau de bord, où cet identifiant suffit.",
        "This is a request for a secret, and it is still there: erase it from the dashboard, where this id is enough.",
      ),
    };
  }
  if (asked.reason !== undefined) {
    return { ok: true, text: say("C'était une demande de secret, déjà annulée ou expirée\u00a0: son lien ne sert plus.", "It was a request for a secret, already cancelled or expired: its link no longer works.") };
  }
  if (before.state === "sealed" && after.state === "gone" && after.reason === "attempts") {
    return { ok: true, text: say("Effacé sans avoir été lu\u00a0: le lien ne mène plus à rien.", "Erased without being read: the link now leads nowhere.") };
  }
  if (after.state === "sealed") {
    return { ok: false, text: say("Le secret attend toujours\u00a0: le serveur ne l'a pas effacé.", "The secret is still waiting: the server did not erase it.") };
  }
  switch (after.reason) {
    case "opened":
      return {
        ok: true,
        text: say(
          "Déjà ouvert\u00a0: personne d'autre ne peut plus le lire, et le serveur l'efface dès sa réception, au plus tard à la fin du délai pour le recevoir.",
          "Already opened: nobody else can read it, and the server erases it once received, at the latest when the time to receive it ends.",
        ),
      };
    case "attempts":
      return { ok: true, text: say("Déjà effacé après trop d'essais faux\u00a0: rien à faire.", "Already erased after too many wrong tries: nothing to do.") };
    case "expired":
      return { ok: true, text: say("Déjà effacé, à son expiration\u00a0: rien à faire.", "Already erased when it expired: nothing to do.") };
    case "withdrawn":
      return { ok: true, text: say("Déjà effacé par la personne qui l'a créé\u00a0: rien à faire.", "Already erased by the person who created it: nothing to do.") };
    case "unreceived":
      return { ok: true, text: say("Déjà effacé, faute d'avoir été reçu à temps\u00a0: rien à faire.", "Already erased, as it was not received in time: nothing to do.") };
    default:
      return {
        ok: true,
        text: say(
          "Ni secret ni demande à cet identifiant\u00a0: il n'a jamais existé, il est effacé depuis plus longtemps que le serveur n'en garde la trace, ou son fichier n'est pas encore arrivé en entier. Dans ce dernier cas, effacez-le depuis le tableau de bord, qui arrête aussi l'envoi, ou relancez cette commande dans une heure.",
          "No secret or request with this id: it never existed, it was erased longer ago than the server keeps a trace, or its file has not fully arrived yet. In that last case, erase it from the dashboard, which also stops the upload, or run this command again in an hour.",
        ),
      };
  }
}

async function ask(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await prompt.question(question);
  } finally {
    prompt.close();
  }
}

if (import.meta.main) {
  const service = new URL(process.argv[3] ?? `https://${projectConfig.domain}`).origin;
  const input = process.argv[2] ?? (await ask(say("Lien ou identifiant du secret\u00a0: ", "Link or secret id: ")));
  const found = target(input, service);
  if (found === null) {
    console.error(refusal(input, service));
    process.exit(1);
  }
  const { origin, id } = found;
  console.log(say(`Identifiant ${id}, sur ${origin}.`, `Id ${id}, on ${origin}.`));
  try {
    const result = outcome(await neutralize(origin, id));
    (result.ok ? console.log : console.error)(result.text);
    process.exit(result.ok ? 0 : 1);
  } catch (error) {
    console.error(say(`Échec\u00a0: ${error.message}`, `Failed: ${error.message}`));
    process.exit(1);
  }
}
