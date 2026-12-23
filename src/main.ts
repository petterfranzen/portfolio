/**
 * The page's scripts. Everything it says is already in the HTML and the motion
 * is CSS; what runs here is the altimeter, the simulated flights, resting what
 * is off screen, and a stand-in for browsers without scroll-driven animations.
 */
import { initReplay } from "./replay.js";
import { initWorld } from "./world.js";

initWorld();
initReplay();

/* A readiness flag for tests. */
document.documentElement.dataset.ready = "true";
