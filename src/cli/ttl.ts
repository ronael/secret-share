/** Les durées de vie que propose le site, écrites comme une option : « 1h », « 24h », « 7d ». */
import { createFormat } from "../client/i18n/format";
import { projectConfig } from "../project/config/index";

const { optionsSeconds, defaultSeconds } = projectConfig.ttl;

/** Les mêmes dans toutes les langues : une commande se recopie d'un poste à l'autre. */
function nameOf(seconds: number): string {
  return createFormat("en", "en-GB").shortDuration(seconds).replace(/\s/g, "");
}

export const TTL_SECONDS: ReadonlyMap<string, number> = new Map(optionsSeconds.map((seconds) => [nameOf(seconds), seconds]));
export const DEFAULT_TTL = nameOf(defaultSeconds);
