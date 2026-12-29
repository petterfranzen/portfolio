/**
 * The portfolio's entry point. The page is plain, stacked HTML with its content
 * baked in at build time (vite.config.ts); what runs here is the airspace
 * behind it and the strip board's replay.
 */
import "./style.css";
import { initAirspace } from "./airspace.js";
import { initBoard } from "./board.js";

initBoard();
void initAirspace()
  .catch(() => false)
  .then((flying) => {
    const root = document.documentElement;
    if (!flying) root.classList.add("still");
    /* A readiness flag for tests. */
    root.dataset.ready = "true";
  });
