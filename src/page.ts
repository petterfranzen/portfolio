/**
 * The second page (/how-this-was-built): the same stylesheet, scene and theme
 * handling as the portfolio.
 */
import "./style.css";
import { initScene } from "./scene.js";
import { initTheme } from "./theme.js";

initTheme();
initScene();
document.documentElement.dataset.ready = "true";
