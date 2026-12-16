/**
 * The portfolio's entry point. The page is plain, stacked HTML with its
 * content baked in at build time (vite.config.ts); the only behaviour is the
 * theme switch, shared with /how-this-was-built.
 */
import "./style.css";
import { initTheme } from "./theme.js";

initTheme();

/* A readiness flag for tests. */
document.documentElement.dataset.ready = "true";
