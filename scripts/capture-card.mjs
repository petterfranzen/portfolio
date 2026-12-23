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
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
await page.goto(process.env.CARD_URL ?? "http://127.0.0.1:4173", { waitUntil: "networkidle" });
await page.addStyleTag({
  content: `.topbar, .hero .ways, .titles { display: none !important; }
    .sky { --bar: 1.25rem; --lw: 1030px !important; --lt: 1.75rem !important; }
    .hero { height: 630px; padding-bottom: 1.6rem; } .pitch { max-width: none; font-size: 2.1rem; }`,
});
await page.screenshot({ path: fileURLToPath(new URL("../public/card.png", import.meta.url)) });
await browser.close();
