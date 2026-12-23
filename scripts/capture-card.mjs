#!/usr/bin/env node
/**
 * The picture LinkedIn and Slack show for a shared link: the page's own hero,
 * at 1200x630, as public/card.png.
 *
 *   npm run build && node tests/serve-dist.mjs &
 *   npm run capture:card              # CARD_URL points at another address
 */
import { fileURLToPath } from "node:url";
import { launch } from "./lib/browser.mjs";

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "dark", reducedMotion: "reduce" });
await page.goto(process.env.CARD_URL ?? "http://127.0.0.1:4173", { waitUntil: "networkidle" });
await page.addStyleTag({
  content: `.topbar, .hero .button, .hero-stats, .sky-lane { display: none !important; }
    .hero { height: 630px; padding-top: 5rem; }
    .hero h1 { font-size: 6.6rem; } .titles { font-size: 1.15rem; } .sun span { margin-left: 67%; width: 17rem; } .pitch { font-size: 1.8rem; max-width: 44rem; } .eyebrow { font-size: 1rem; }`,
});
await page.screenshot({ path: fileURLToPath(new URL("../public/card.png", import.meta.url)) });
await browser.close();
