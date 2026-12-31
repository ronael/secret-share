/** La première fois, qui attend devant la page voit vite la réponse… */
export const REPEAT_FIRST_MS = 5000;
/** … puis de moins en moins souvent : une page laissée ouverte toute la journée pose moins de 150 fois la question. */
export const REPEAT_LAST_MS = 15 * 60_000;
/** Chaque pause vaut environ un quart du temps déjà passé à attendre : `waited`, à la somme des pauses près. */
export function nextPause(waited: number, longest: number): number {
  return Math.min(REPEAT_FIRST_MS + waited / 4, longest);
}

/** Refait `task`, chaque fois après la précédente et un peu plus tard. `longest`, la plus longue pause, se relit avant chacune. Rend de quoi arrêter. */
export function repeat(task: () => Promise<void>, longest = () => REPEAT_LAST_MS): () => void {
  let waited = 0;
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const plan = () => {
    const pause = nextPause(waited, longest());
    timer = setTimeout(async () => {
      waited += pause;
      await task();
      if (!stopped) plan();
    }, pause);
  };
  plan();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
