/**
 * Ce que la personne qui installe ce service dit de son site, par des variables d'environnement. Rien n'a
 * de valeur par défaut : une page qui porterait le nom d'un autre, ou qui enverrait chez lui les
 * signalements, tromperait ses visiteurs.
 */
// Les valeurs du site officiel, pour refuser qu'on les reprenne.
import { instance as official } from "../project/config/instance.ts";
import { type Environment, speaker } from "./language.ts";

export interface Settings {
  readonly name: string;
  /** Le nom de domaine, comme le navigateur l'envoie. */
  readonly domain: string;
  /** Qui répond du site. */
  readonly operator: string;
  readonly contact: string;
  /** L'adresse de ses propres mentions légales, s'il en a. */
  readonly legalUrl: string | null;
}

/** Les réglages, ou ce qu'il faut dire à qui les a écrits. */
type Reading = { readonly settings: Settings; readonly problem: null } | { readonly settings: null; readonly problem: string };

const letters = (text: string) => text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Un nom à montrer aux visiteurs. Il se lit : pas de caractère invisible, qui couperait une ligne ou
 * retournerait le texte. Et ce n'est pas celui du site officiel, où ils croiraient être.
 */
function shownName(value: string, longest: number): string | null {
  const readable = /^[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}]+$/u.test(value) && /[\p{L}\p{N}]/u.test(value) && [...value].length <= longest;
  return readable && !letters(value).includes(letters(official.name)) ? value : null;
}

const isOfficial = (domain: string) => domain === official.domain || domain.endsWith(`.${official.domain}`);

/** Un nom de domaine seul, tel que le navigateur l'enverra : en minuscules, et sans accents. */
function bareDomain(value: string): string | null {
  if (/[\s/\\:@?#%]/.test(value) || !URL.canParse(`https://${value}`)) return null;
  const { hostname } = new URL(`https://${value}`);
  return /^[\w-]+(?:\.[\w-]+)*$/.test(hostname) && !isOfficial(hostname) ? hostname : null;
}

/** Une adresse e-mail qu'un lien « mailto: » peut porter telle quelle. */
function emailAddress(value: string): string | null {
  const domain = /^[\w.+'-]+@((?:[\w-]+\.)+[\w-]+)$/.exec(value)?.[1]?.toLowerCase();
  return domain === undefined || value.length > 254 || isOfficial(domain) ? null : value;
}

function securePage(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const { protocol, username, password, href } = new URL(value);
  return protocol === "https:" && username === "" && password === "" ? href : null;
}

export function readSettings(env: Environment): Reading {
  const say = speaker(env);
  const problems: string[] = [];

  /** La valeur d'un réglage ; "" si elle manque ou ne convient pas, et le problème est noté. */
  function read(key: string, check: (value: string) => string | null, meaning: string, example: string): string {
    const given = env[key]?.trim() ?? "";
    const kept = given === "" ? null : check(given);
    if (kept !== null) return kept;
    const wrong = given === "" ? say("manque :", "is missing:") : say("ne convient pas :", "will not do:");
    problems.push(`${key} ${wrong} ${meaning}\n  ${say("Par exemple :", "For example:")} ${key}="${example}"`);
    return "";
  }

  const settings = {
    name: read(
      "SITE_NAME",
      (value) => shownName(value, 40),
      say(
        `son nom, en haut de chaque page. Quarante signes au plus, et pas « ${official.name} », le nom du site officiel.`,
        `its name, at the top of every page. Forty characters at most, and not "${official.name}", the name of the official site.`,
      ),
      say("Coffre de l'Atelier", "The Workshop's Safe"),
    ),
    domain: read(
      "SITE_DOMAIN",
      bareDomain,
      say("son adresse, sans « https:// » devant ni rien derrière. Pour un essai sur cette machine : localhost.", 'its address, without "https://" before it or anything after it. To try it on this machine: localhost.'),
      say("secrets.exemple.fr", "secrets.example.com"),
    ),
    operator: read(
      "SITE_OPERATOR",
      (value) => shownName(value, 80),
      say("la personne ou l'organisation qui le tient, nommée dans les mentions légales.", "the person or organization running it, named in the legal notice."),
      say("Atelier Dupont", "The Dupont Workshop"),
    ),
    contact: read(
      "SITE_CONTACT",
      emailAddress,
      say("l'adresse e-mail où lui écrire et lui signaler un lien. Tout visiteur la voit.", "the email address where people write to you and report a link. Every visitor can see it."),
      say("contact@exemple.fr", "contact@example.com"),
    ),
    legalUrl: env["SITE_LEGAL_URL"]?.trim()
      ? read(
          "SITE_LEGAL_URL",
          securePage,
          say("l'adresse de ses propres mentions légales, qui commence par « https:// ». Sans elles, retirez ce réglage.", 'the address of its own legal notice, starting with "https://". If there is none, remove this setting.'),
          say("https://exemple.fr/mentions-legales", "https://example.com/legal"),
        )
      : null,
  };
  if (problems.length === 0) return { settings, problem: null };
  const problem = [
    say("Ce site n'est pas encore réglé : ses pages disent son nom, qui le tient et où lui écrire.", "This site is not set up yet: its pages say its name, who runs it and where to write to them."),
    ...problems,
    say(`Le guide : ${official.sourceUrl}/blob/main/docs/self-hosting.fr.md`, `The guide: ${official.sourceUrl}/blob/main/docs/self-hosting.md`),
  ].join("\n\n");
  return { settings: null, problem };
}
