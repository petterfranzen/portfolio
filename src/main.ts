/**
 * The portfolio's entry point. The page is plain, stacked HTML with its content
 * baked in at build time (vite.config.ts); what runs here is the airspace
 * behind it, the lock on the pictures in front, and the height that both keep to.
 */
import "./style.css";
import { initAirspace } from "./airspace.js";
import { holdSteady } from "./steady.js";

holdSteady();

// The corners close around a picture once it has risen into view.
const sight = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) target.classList.toggle("locked", isIntersecting);
  },
  { threshold: 0.8 },
);
document.querySelectorAll(".frame").forEach((frame) => sight.observe(frame));

void initAirspace()
  .catch(() => false)
  .then((flying) => {
    const root = document.documentElement;
    if (!flying) root.classList.add("still");
    /* A readiness flag for tests. */
    root.dataset.ready = "true";
  });
