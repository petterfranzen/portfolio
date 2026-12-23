#!/usr/bin/env node
/**
 * Photographs the live Flight Tracker's map, without its aircraft and panels:
 *   public/apps/flight-map{-720,-1024,}.webp
 * The aircraft on the page are invented (scripts/make-flights.mjs).
 *
 *   npm run capture:map
 *
 * CHROMIUM_PATH points at a system Chromium, FLIGHT_URL at another copy of the app.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";
import { HEIGHT, VIEW, WIDTH } from "./lib/flight-view.mjs";

const APPS = fileURLToPath(new URL("../public/apps/", import.meta.url));
const APP_URL = process.env.FLIGHT_URL ?? "https://flight.marblehouse.tech";

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.goto(APP_URL, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector(".map-container")?._flightMap?.gl.areTilesLoaded(), null, { timeout: 60_000 });
  await page.waitForTimeout(4000);
  await page.evaluate(({ lat, lon, zoom }) => {
    const { gl } = document.querySelector(".map-container")._flightMap;
    gl.jumpTo({ center: [lon, lat], zoom: zoom - 1 }); // MapLibre counts 512 px tiles
    for (const { id } of gl.getStyle().layers) if (/^plane/.test(id)) gl.setLayoutProperty(id, "visibility", "none");
    const style = document.createElement("style");
    style.textContent = "body *:not(:has(canvas)):not(canvas) { visibility: hidden !important; }";
    document.head.append(style);
  }, VIEW);
  await page.waitForTimeout(6000);
  const map = await page.screenshot({ type: "png" });
  for (const width of [720, 1024, WIDTH]) {
    const name = `flight-map${width === WIDTH ? "" : `-${width}`}.webp`;
    await saveWebp(browser, map, path.join(APPS, name), width, Math.round((width * HEIGHT) / WIDTH), 0.72);
  }
} finally {
  await browser.close();
}
