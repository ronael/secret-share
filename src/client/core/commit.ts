declare const BUILD_COMMIT: string | null;

/**
 * L'empreinte complète du commit d'où vient ce script, posée par scripts/build.mjs. Null si la
 * construction n'est pas partie d'un clone du dépôt, ou dans les tests.
 */
export const COMMIT: string | null = typeof BUILD_COMMIT === "undefined" ? null : BUILD_COMMIT;
