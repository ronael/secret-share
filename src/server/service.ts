/** Le Worker et ce qu'il attend de Cloudflare, réunis autour d'un seul dossier de données. */
import { access, constants, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { projectConfig } from "../project/config/index";
import { SecretBox } from "../worker/index";
import type { readAssets } from "./assets";
import { budgetWithin, freeBytesIn } from "./disk";
import { prepareErasures } from "./erasures";
import { FileBucket } from "./files";
import { ObjectHost } from "./objects";

/**
 * Le compteur de créations par adresse, qui repart de zéro à chaque minute pleine. Il ne vit qu'en
 * mémoire : aucune adresse n'arrive sur le disque.
 */
function creationLimit(perMinute: number) {
  const counts = new Map<string, number>();
  let minute = 0;
  return {
    async limit({ key }: { key: string }): Promise<{ success: boolean }> {
      const now = Math.floor(Date.now() / 60_000);
      if (now !== minute) counts.clear();
      minute = now;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= perMinute };
    },
  };
}

/** `data` : le dossier des données, créé au besoin ; `assets` : les pages et les fichiers du site ; `freeBytes` : la place qui reste dans ce dossier. */
export async function openService(data: string, assets: Awaited<ReturnType<typeof readAssets>>, freeBytes = freeBytesIn) {
  await mkdir(data, { recursive: true });
  // SQLite dirait seulement qu'il ne peut pas ouvrir sa base.
  await access(data, constants.W_OK | constants.X_OK);
  const bucket = new FileBucket(data);
  const env = {
    ASSETS: assets,
    BLOBS: bucket,
    CREATION_LIMIT: creationLimit(projectConfig.limits.creationsPerMinute),
    // Les réglages de Cloudflare qui n'ont pas de sens ici : pas de juridiction, ni d'Access.
    DO_JURISDICTION: "none",
    ACCESS_TEAM_DOMAIN: "",
    ACCESS_AUD: "",
  };
  // La base d'abord : si un autre service tient déjà ce dossier, on ne touche à aucun de ses fichiers.
  const objects = new ObjectHost(join(data, "objects.sqlite"), env);
  Object.assign(env, { SECRET_BOX: objects.namespace("SecretBox", SecretBox), DAILY_BUDGET: objects.namespace("DailyBudget", budgetWithin(() => freeBytes(data))) });
  await bucket.prepare();
  await prepareErasures(data);
  return { env: env as unknown as Env, objects, bucket };
}
