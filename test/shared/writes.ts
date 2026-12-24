/**
 * Ce que le service écrit au pire dans les Durable Objects, dont l'offre gratuite permet 100 000 écritures par jour.
 * test/worker/writes.test.ts les compte sur de vrais objets ; test/node/config.test.ts vérifie qu'une journée pleine
 * y tient.
 */

/**
 * Pour un secret, de sa création à la fin de sa trace, hors des morceaux d'un fichier et d'une panne de R2 : quatre
 * essais ratés avant qu'il s'ouvre et quatre après, sa réservation et sa fin au compteur du jour.
 */
export const WRITES_PER_SECRET = 23;

/** Pour un morceau de fichier : son départ, son arrivée, et son volume au compteur du jour. */
export const WRITES_PER_PART = 3;
