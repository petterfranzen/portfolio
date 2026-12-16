/**
 * The plain prose page (/how-this-was-built): the same stylesheet and theme
 * handling as the portfolio.
 */
import "./style.css";
import { initTheme } from "./theme.js";

initTheme();
document.documentElement.dataset.ready = "true";
