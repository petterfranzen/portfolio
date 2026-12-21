/**
 * Leans the hero's layers towards the pointer: the CSS moves each one by its
 * own --nudge. Mouse only, and off for visitors who ask for less motion.
 */
export function initScene(): void {
  const hero = document.querySelector<HTMLElement>(".hero");
  const scene = hero?.querySelector<HTMLElement>(".scene");
  if (!hero || !scene) return;
  if (!matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;

  let queued = false;
  let x = 0;
  let y = 0;
  hero.addEventListener(
    "pointermove",
    (event) => {
      x = event.clientX / window.innerWidth - 0.5;
      y = event.clientY / window.innerHeight - 0.5;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        scene.style.setProperty("--px", x.toFixed(3));
        scene.style.setProperty("--py", y.toFixed(3));
      });
    },
    { passive: true },
  );
}
