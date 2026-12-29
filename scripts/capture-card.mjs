#!/usr/bin/env node
/**
 * The picture LinkedIn and Slack show for a shared link: the page's own hero,
 * at 1200x630, as public/card.png.
 *
 *   npm run build && node tests/serve-dist.mjs &
 *   npm run capture:card              # CARD_URL points at another address
 *
 * A quarter of the size with a palette, and it looks the same:
 *   convert public/card.png -dither FloydSteinberg -colors 256 PNG8:public/card.png
 */
import { fileURLToPath } from "node:url";
import { launch } from "./lib/browser.mjs";

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(process.env.CARD_URL ?? "http://127.0.0.1:4173", { waitUntil: "networkidle" });
await page.locator("html.flying").waitFor();
await page.addStyleTag({
  content: `.topnav, .hero .actions, .pause { display: none !important; }
    .hero { min-height: 630px; padding: 56px 64px 20px; }
    .hero h1 { margin-top: 0; font-size: 136px; }
    .role { font-size: 24px; } .pitch { display: none; }`,
});
await page.waitForTimeout(1500);
await page.screenshot({ path: fileURLToPath(new URL("../public/card.png", import.meta.url)) });
await browser.close();
