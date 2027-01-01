/**
 * Un site installé chez quelqu'un d'autre que l'auteur, d'après les réglages qu'il donne. La construction
 * met ce fichier à la place de src/project/config/instance.ts (scripts/build-server.mjs).
 *
 * Chaque valeur s'écrit ici, et aucune ne vient par défaut du site officiel : TypeScript refuse celle
 * qu'on oublierait, et un fait nouveau sur l'officiel ne se retrouve pas écrit chez un autre.
 */
import { type Instance, instance as official } from "../project/config/instance.ts";
import { refuse } from "./log.ts";
import { readSettings } from "./settings.ts";

const { settings, problem } = readSettings(process.env);
if (settings === null) refuse(problem);

export const instance: Instance = {
  name: settings.name,
  logo: "padlock",
  domain: settings.domain,
  // D'où vient le logiciel : la seule trace du site officiel, que demande l'honnêteté envers qui veut lire le code.
  sourceUrl: official.sourceUrl,
  // Qui offrirait un café d'ici croirait l'offrir à qui tient ce site.
  supportUrl: null,
  checked: false,
  contact: settings.contact,
  operator: settings.operator,
  legalUrl: settings.legalUrl,
  host: null,
  // Son éditeur en décide, et ne nous le dit pas.
  free: false,
  guides: false,
  comparison: false,
  // Une page de plus dans les moteurs n'aide ni ses visiteurs, ni ceux qui cherchent le site officiel.
  indexed: false,
  previewImage: null,
  creation: "public",
  daily: { creations: 3_000, bytes: 20 * 1000 * 1000 * 1000 },
  // Aucune offre gratuite à ménager : plus qu'une machine n'en recevra.
  callsPerDay: 1_000_000_000,
};
