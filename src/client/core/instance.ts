/**
 * Ce qui distingue un site installé chez soi, que son service écrit dans la page (scripts/instance-pages.mjs) :
 * tous ces sites servent ainsi le même script, au même octet près. Sa construction met ce fichier à la
 * place de src/project/config/instance.ts ; le site officiel, lui, n'en charge rien.
 */
import type { Instance } from "../../project/config/instance";

export const instance = JSON.parse(document.getElementById("instance")?.textContent ?? "") as Instance;
