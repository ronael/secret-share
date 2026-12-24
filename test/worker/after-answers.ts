/**
 * Ce que les objets des secrets finissent après avoir répondu (`ctx.waitUntil`) : un contenu qui quitte R2, une fin
 * qui s'ajoute aux totaux du jour. Le visiteur ne l'attend pas ; un test qui regarde ce qu'il en reste, si.
 */
export const afterAnswers = {
  /** Compté par l'objet lui-même (main.ts). */
  running: 0,

  /** En regardant, encore et encore : le runtime interdit au test d'attendre lui-même la promesse d'un objet. */
  async done(): Promise<void> {
    while (this.running > 0) await scheduler.wait(0);
  },
};
