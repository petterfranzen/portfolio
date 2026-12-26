/**
 * What the descent needs from a script. It never moves the page and never
 * listens to the wheel: scrolling is the browser's own.
 */

/** Marks each act while it is on screen; the CSS runs its loops only then. */
function restOffScreen(): void {
  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) target.classList.toggle("on", isIntersecting);
  });
  for (const act of document.querySelectorAll(".act, .workshop")) seen.observe(act);
}

/**
 * Once the visitor has flown through the letters there is nothing left to draw.
 * The flight (`through` in style.css) ends up to a third of a window after the
 * first screen has left, so the letters stay until then.
 */
function dropPlates(): void {
  const hero = document.querySelector(".hero");
  if (!hero || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  new IntersectionObserver(
    ([entry]) => {
      hero.closest(".sky")?.classList.toggle("past", !entry?.isIntersecting);
    },
    { rootMargin: "35% 0px 0px" },
  ).observe(hero);
}

/** Runs once per frame at most, while the page is being scrolled. */
function onScroll(update: () => void): void {
  let queued = false;
  const ask = (): void => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask, { passive: true });
  update();
}

/** Where the visitor is on the way down, from the data-alt of each section. */
function altimeter(): void {
  const reading = document.querySelector<HTMLElement>(".altitude");
  const stops = [...document.querySelectorAll<HTMLElement>("[data-alt]")];
  if (!reading || reading.hidden || stops.length < 2) return;
  let marks: { top: number; alt: number }[] = [];
  const measure = (): void => {
    marks = stops.map((stop) => ({ top: stop.getBoundingClientRect().top + scrollY, alt: Number(stop.dataset.alt) }));
    const foot = document.querySelector<HTMLElement>("[data-foot]");
    if (foot) marks.splice(3, 0, { top: foot.getBoundingClientRect().bottom + scrollY - innerHeight, alt: 0 });
    marks.sort((a, b) => a.top - b.top);
  };
  measure();
  new ResizeObserver(measure).observe(document.body);
  /** A tenth of a second between readings: legible, and no repaint in most frames. */
  const PAUSE_MS = 100;
  let read = -Infinity;
  let last = 0;
  const show = (): void => {
    read = performance.now();
    const next = marks.findIndex(({ top }) => top > scrollY);
    const to = marks[next === -1 ? marks.length - 1 : next];
    const from = marks[next === -1 ? marks.length - 1 : Math.max(0, next - 1)];
    if (!from || !to) return;
    const along = to.top === from.top ? 0 : (scrollY - from.top) / (to.top - from.top);
    const alt = from.alt + (to.alt - from.alt) * Math.max(0, Math.min(1, along));
    const step = Math.abs(alt) > 1000 ? 10 : 1;
    const whole = Math.round(alt / step) * step;
    const text = `${whole < 0 ? "−" : ""}${String(Math.abs(whole)).replace(/\B(?=(\d{3})+$)/g, " ")} m`;
    if (reading.textContent !== text) reading.textContent = text;
  };
  onScroll(() => {
    clearTimeout(last);
    if (performance.now() - read >= PAUSE_MS) show();
    else last = window.setTimeout(show, PAUSE_MS);
  });
}

/**
 * Browsers without view timelines: each act gets its own progress as --p, and
 * the CSS holds its animations, paused, at that point.
 */
function standIn(): void {
  if (CSS.supports("animation-timeline: --act") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.documentElement.classList.add("scrubbed");
  const moving = [...document.querySelectorAll<HTMLElement>(".act, .seam, .workshop, .feature")];
  onScroll(() => {
    for (const el of moving) {
      const { top, height } = el.getBoundingClientRect();
      if (top > innerHeight || top + height < 0) continue;
      const first = el.classList.contains("sky");
      const p = first ? -top / (height - innerHeight) : (innerHeight - top) / (height + innerHeight);
      el.style.setProperty("--p", Math.max(0, Math.min(1, p)).toFixed(4));
    }
  });
}

/** The sky behind the letters leans a little towards the mouse. */
function lean(): void {
  const stage = document.querySelector<HTMLElement>(".sky .stage");
  if (!stage || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
  let queued = false;
  stage.parentElement?.addEventListener(
    "pointermove",
    ({ clientX, clientY }) => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        stage.style.setProperty("--px", (clientX / innerWidth - 0.5).toFixed(3));
        stage.style.setProperty("--py", (clientY / innerHeight - 0.5).toFixed(3));
      });
    },
    { passive: true },
  );
}

export function initWorld(): void {
  restOffScreen();
  dropPlates();
  altimeter();
  standIn();
  lean();
}
