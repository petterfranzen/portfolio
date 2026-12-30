#!/usr/bin/env node
/**
 * The scene behind the page as still pictures, for the first paint, reduced
 * motion and visitors without JavaScript: public/scene/<view>{,-phone}.webp.
 * Run it again after a change to the camera, the map or the flights.
 *
 *   npm run build && node tests/serve-dist.mjs &
 *   npm run capture:scene             # SCENE_URL points at another address
 */
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";

const OUT = fileURLToPath(new URL("../public/scene/", import.meta.url));
const URL_ = process.env.SCENE_URL ?? "http://127.0.0.1:4173";
const SIZES = [
  { suffix: "", width: 1600, height: 1000, scale: 1 },
  { suffix: "-phone", width: 390, height: 844, scale: 2 },
];

const browser = await launch();
await mkdir(OUT, { recursive: true });
try {
  for (const { suffix, width, height, scale } of SIZES) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    await page.goto(URL_, { waitUntil: "networkidle" });
    await page.locator("html.flying").waitFor();
    // Only the canvas: the page puts its own words and shade on top.
    await page.addStyleTag({ content: "html { scroll-behavior: auto !important } body > :not(canvas) { opacity: 0 !important }" });
    for (const view of ["top", "flight", "dinner", "signoff"]) {
      await page.locator(`[data-view=${view}]`).evaluate((el) => {
        const box = el.getBoundingClientRect();
        scrollTo(0, box.top + scrollY + box.height / 2 - innerHeight / 2);
      });
      await page.waitForTimeout(1500);
      const file = `${view}${suffix}.webp`;
      const bytes = await saveWebp(browser, await page.screenshot(), OUT + file, width * scale, height * scale, 0.82);
      console.log(`capture-scene: ${file} ${(bytes / 1024).toFixed(0)} kB`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
