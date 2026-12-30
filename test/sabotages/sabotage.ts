/**
 * Une faute volontaire, et le contrôle qui doit la refuser.
 *
 * Un test vert ne prouve rien tant qu'on ne l'a pas vu échouer. `pnpm sabotage` introduit ces fautes une
 * par une dans une copie du dépôt, et exige que chacune soit refusée par le contrôle nommé ici. Un test
 * affaibli ou retiré laisse donc passer la sienne, et cela se voit. Chaque promesse de THREAT-MODEL.md a
 * au moins une faute (test/node/threat-model.test.ts).
 */
export interface Sabotage {
  /** Ce que fait la faute, en une phrase, comme quelqu'un l'aurait justifiée. */
  readonly title: string;
  /** La promesse de THREAT-MODEL.md qu'elle casse : « G2 », « I14 »… */
  readonly breaks: string;
  readonly file: string;
  /** L'extrait à remplacer, exact, présent une seule fois dans le fichier. */
  readonly before: string;
  /** Ce qui le remplace : du code qui se construit, sinon c'est l'erreur de syntaxe qui serait refusée. */
  readonly after: string;
  /** Un fichier de test, `lint`, `types`, ou `e2e` (le parcours dans Chrome, plus long). */
  readonly caughtBy: string;
}
