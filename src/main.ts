/**
 * The portfolio's entry point. The page is plain, stacked HTML with its
 * content baked in at build time (vite.config.ts). The motion is CSS; what runs
 * here is the theme switch and the hero's drift towards the pointer, both shared
 * with /how-this-was-built, and the Flight Tracker replay.
 */
import "./style.css";
import { initReplay } from "./replay.js";
import { initScene } from "./scene.js";
import { initTheme } from "./theme.js";

initTheme();
initScene();
initReplay();

/* A readiness flag for tests. */
document.documentElement.dataset.ready = "true";
