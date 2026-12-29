#!/usr/bin/env node
/**
 * Where there is land: a black and white picture of Flight Tracker's map
 * (OpenStreetMap's data), for the scene behind the page (src/airspace.ts).
 *
 *   npm run capture:map        # -> public/apps/land.webp
 *
 * CHROMIUM_PATH points at a system Chromium, FLIGHT_URL at another copy of the app.
 */
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";
import { HEIGHT, VIEW, WIDTH } from "./lib/flight-view.mjs";

const OUT = fileURLToPath(new URL("../public/apps/land.webp", import.meta.url));
const APP_URL = process.env.FLIGHT_URL ?? "https://flight.marblehouse.tech";

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2 });
  await page.goto(APP_URL, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector(".map-container")?._flightMap?.gl.areTilesLoaded(), null, { timeout: 60_000 });
  await page.evaluate(({ lat, lon, zoom }) => {
    const { gl } = document.querySelector(".map-container")._flightMap;
    gl.jumpTo({ center: [lon, lat], zoom: zoom - 1 }); // MapLibre counts 512 px tiles
    for (const { id, type, "source-layer": source } of gl.getStyle().layers) {
      if (type === "background") gl.setPaintProperty(id, "background-color", "#fff");
      else if (type === "fill" && source === "water") gl.setPaintProperty(id, "fill-color", "#000");
      else gl.setLayoutProperty(id, "visibility", "none");
    }
    const style = document.createElement("style");
    style.textContent = "body *:not(:has(canvas)):not(canvas) { visibility: hidden !important; } canvas { filter: blur(0.9px); }"; // a soft coast scales better
    document.head.append(style);
  }, VIEW);
  await page.waitForTimeout(8000);
  await saveWebp(browser, await page.screenshot({ type: "png" }), OUT, 2048, 1280, 0.45);
} finally {
  await browser.close();
}
