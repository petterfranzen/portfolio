/**
 * The strip board's replay: the newest strips go back to "Built" and move to
 * "In review" and "Landed" again. It runs once when the board comes into view
 * and on request. The HTML already shows the truth, every strip landed, so
 * without this nothing is missing.
 */
const REPLAYED = 5;
const STEP_MS = 320;

export function initBoard(): void {
  const board = document.querySelector<HTMLElement>(".board");
  const button = document.querySelector<HTMLButtonElement>(".replay");
  if (!board || !button || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.documentElement.classList.add("replays");
  const strips = [...board.children].slice(0, REPLAYED) as HTMLElement[];
  let timers: number[] = [];

  const play = () => {
    timers.forEach(clearTimeout);
    for (const strip of strips) strip.dataset.stage = "built";
    // The oldest goes first, and the next one follows a step behind.
    timers = [...strips].reverse().flatMap((strip, i) => [
      setTimeout(() => (strip.dataset.stage = "review"), STEP_MS * (i + 2)),
      setTimeout(() => delete strip.dataset.stage, STEP_MS * (i * 1.4 + 5)),
    ]);
  };

  button.hidden = false;
  button.addEventListener("click", play);
  new IntersectionObserver((entries, observer) => {
    if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
    observer.disconnect();
    play();
  }, { threshold: 0.6 }).observe(strips[2] ?? board);
}
