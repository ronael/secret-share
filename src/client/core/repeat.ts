/** La première fois, qui attend devant la page voit vite la réponse… */
export const REPEAT_FIRST_MS = 5000;
/** … puis de moins en moins souvent : une page laissée ouverte toute la journée pose moins de 150 fois la question. */
export const REPEAT_LAST_MS = 15 * 60_000;
/** Chaque pause vaut environ un quart du temps déjà passé à attendre. */
const SLOWER = 1.25;

/** La pause qui suit celle-ci, `last` au plus. */
export function nextPause(pause: number, last = REPEAT_LAST_MS): number {
  return Math.min(pause * SLOWER, last);
}

/** Refait `task`, chaque fois après la précédente et un peu plus tard, `last` au plus. Rend de quoi arrêter. */
export function repeat(task: () => Promise<void>, last = REPEAT_LAST_MS): () => void {
  let pause = REPEAT_FIRST_MS;
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const plan = () => {
    timer = setTimeout(async () => {
      pause = nextPause(pause, last);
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
