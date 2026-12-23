/** Ce qu'on peut choisir de voir de l'usage. */

/** Les durées proposées, en jours, celui en cours compris. */
export const PERIODS = [7, 30] as const;
export type PeriodLength = (typeof PERIODS)[number];

/** Les grandeurs suivies jour par jour : secrets créés, secrets ouverts, octets de fichiers reçus. */
export const MEASURES = ["creations", "opened", "bytes"] as const;
export type Measure = (typeof MEASURES)[number];
