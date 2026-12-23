/** La première fois, qui attend devant la page voit vite la réponse… */
export const REPEAT_FIRST_MS = 5000;
/** … puis de moins en moins souvent : un onglet laissé ouvert ne coûte presque rien au service. */
export const REPEAT_LAST_MS = 60_000;
const SLOWER = 1.5;

/** Refait `task`, chaque fois après la précédente et un peu plus tard. Rend de quoi arrêter. */
export function repeat(task: () => Promise<void>): () => void {
  let pause = REPEAT_FIRST_MS;
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const plan = () => {
    timer = setTimeout(async () => {
      pause = Math.min(pause * SLOWER, REPEAT_LAST_MS);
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
