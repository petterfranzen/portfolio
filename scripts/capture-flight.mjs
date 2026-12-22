#!/usr/bin/env node
/**
 * Records half an hour of real traffic from the live Flight Tracker for
 * the replay on the page, so the section shows the real thing without calling
 * the app from a visitor's browser.
 *
 * It opens the public app like any visitor, over Scandinavia, and keeps:
 *   public/apps/flight-map{-720,-1024,}.webp  the app's map without its aircraft
 *   public/apps/flight-replay.json            where the aircraft were, minute by minute
 *   public/apps/flight-still.svg              one moment of that, as a still picture
 *
 * The replay file holds positions on the picture only: no aircraft identities,
 * except the airline flight numbers of the few flights that carry a tag.
 *
 *   npm run capture:flight                      # about half an hour
 *   npm run capture:flight -- --minutes 10      # shorter
 *   npm run capture:flight -- --from raw.json   # rebuild the replay from saved reports
 *
 * --raw <file> keeps the reports for a later --from. CHROMIUM_PATH points at a
 * system Chromium, FLIGHT_URL at another copy of the app.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";

const APPS = fileURLToPath(new URL("../public/apps/", import.meta.url));
const APP_URL = process.env.FLIGHT_URL ?? "https://flight.pastabake.cloud";

/** What the picture shows: southern Scandinavia. Zoom is the app's own (256 px tiles). */
const VIEW = { lat: 57.4, lon: 14.6, zoom: 6.5 };
const WIDTH = 1440;
const HEIGHT = 900;
/** Positions are whole numbers on this grid, across the width and down the height. */
const GRID = 4096;
/** One position per aircraft per this many seconds; the page draws straight lines between. */
const STEP_S = 60;
/**
 * A longer silence than this ends an aircraft's track rather than guessing. The
 * app refreshes some distant aircraft only every six minutes.
 */
const MAX_GAP_S = 400;
/** Flights that carry their number, spread out so the tags do not collide. */
const TAGS = 6;

const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};

/** Web Mercator, as 0..1 of the world. */
const mercator = (lat, lon) => {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [lon / 360 + 0.5, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
};
const latitudeAt = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const WORLD = 256 * 2 ** VIEW.zoom;
const CENTRE = mercator(VIEW.lat, VIEW.lon);
/** Where a position falls on the picture, in grid units. */
const project = (lat, lon) => {
  const [x, y] = mercator(lat, lon);
  return [
    (((x - CENTRE[0]) * WORLD) / WIDTH + 0.5) * GRID,
    (((y - CENTRE[1]) * WORLD) / HEIGHT + 0.5) * GRID,
  ];
};
const inside = ([x, y], margin = 0) => x > -margin && y > -margin && x < GRID + margin && y < GRID + margin;

/** Photographs the app's map, without its aircraft and panels. */
async function photographMap() {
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
}

/**
 * Notes where the app draws every aircraft it is receiving, twice a minute.
 * This endpoint is the zoomed-out map's own, and unlike the zoomed-in one it
 * does not make the server fetch more often.
 */
async function record(minutes) {
  const edge = (x, y) => [VIEW.lon + ((x * WIDTH) / WORLD) * 360, latitudeAt(CENTRE[1] + (y * HEIGHT) / WORLD)];
  const [west, north] = edge(-0.55, -0.55);
  const [east, south] = edge(0.55, 0.55);
  const query = new URLSearchParams({ latMin: south, latMax: north, lonMin: west, lonMax: east, gridDeg: 0.5, limit: 1000, perCell: 20 });
  const reports = [];
  const from = Date.now() / 1000;
  while (Date.now() / 1000 - from <= minutes * 60 + 5) {
    const at = Date.now() / 1000;
    try {
      const response = await fetch(`${APP_URL}/api/flights/live/overview?${query}`, { signal: AbortSignal.timeout(15_000) });
      for (const plane of (await response.json()).planes) {
        if (plane.state === "LIVE" && !plane.onGround)
          reports.push([plane.icao24, at, plane.latitude, plane.longitude, (plane.callsign ?? "").trim()]);
      }
    } catch (error) {
      console.warn(`capture-flight: missed one reading (${error.message})`);
    }
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, (at + 30) * 1000 - Date.now())));
  }
  return { from, to: Date.now() / 1000, reports };
}

/** An aircraft's position at each step, or null where it was silent too long. */
function resample(points, from, steps) {
  const track = [];
  let i = 0;
  for (let s = 0; s < steps; s++) {
    const t = from + s * STEP_S;
    while (i < points.length - 2 && points[i + 1][0] < t) i++;
    const [a, b] = [points[i], points[i + 1]];
    const usable = a && b && b[0] - a[0] <= MAX_GAP_S && t >= a[0] - STEP_S && t <= b[0] + STEP_S;
    if (!usable) {
      track.push(null);
      continue;
    }
    const k = (t - a[0]) / (b[0] - a[0]);
    track.push(project(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k));
  }
  return track;
}

/** The longest unbroken run of positions on the picture: [first step, positions]. */
function longestRun(track) {
  let best = [0, []];
  let run = [];
  track.concat(null).forEach((at, s) => {
    if (at && inside(at, 120)) return void run.push(at);
    if (run.length > best[1].length) best = [s - run.length, run];
    run = [];
  });
  return best;
}

/** Turns raw reports into the file the page plays. */
function build({ from, to, reports }) {
  const steps = Math.floor((to - from) / STEP_S) + 1;
  const byAircraft = new Map();
  for (const [id, at, lat, lon, callsign] of reports) {
    if (!byAircraft.has(id)) byAircraft.set(id, { callsign, points: [] });
    const { points } = byAircraft.get(id);
    points.push([at, lat, lon]);
  }
  const tracks = [];
  for (const { callsign, points } of byAircraft.values()) {
    points.sort((a, b) => a[0] - b[0]);
    // The same position again is an old report, not an aircraft standing still in the air.
    const fresh = points.filter((p, i) => i === 0 || p[1] !== points[i - 1][1] || p[2] !== points[i - 1][2]);
    // A new report can shift the app's estimate a little: average each reading with its neighbours.
    const smooth = fresh.map((p, i) => {
      const near = fresh.slice(Math.max(0, i - 1), i + 2).filter((q) => Math.abs(q[0] - p[0]) < 45);
      const even = near.length === 3 ? near : [p];
      return [p[0], ...[1, 2].map((axis) => even.reduce((sum, q) => sum + q[axis], 0) / even.length)];
    });
    const [start, run] = longestRun(resample(smooth, from, steps));
    if (run.length < 3) continue;
    const travelled = Math.hypot(run.at(-1)[0] - run[0][0], run.at(-1)[1] - run[0][1]);
    if (travelled < 12) continue;
    tracks.push({ start, run, callsign, travelled });
  }

  // Tags: airline flights seen for the whole recording, the furthest apart.
  const airline = /^[A-Z]{3}\d{1,4}[A-Z]{0,2}$/;
  const pool = tracks.filter(
    (t) => airline.test(t.callsign) && t.start === 0 && t.run.length === steps && t.run.every((p) => inside(p, -350)),
  );
  const tagged = [];
  while (tagged.length < TAGS && pool.length) {
    const gap = (t) => Math.min(1e9, ...tagged.map((o) => Math.min(...t.run.map((p, i) => Math.hypot(p[0] - o.run[i][0], (p[1] - o.run[i][1]) * 0.6)))));
    pool.sort((a, b) => gap(b) - gap(a) || b.travelled - a.travelled);
    tagged.push(pool.shift());
  }

  const rounded = ({ start, run, ...rest }) => {
    const flat = [start];
    let [px, py] = [0, 0];
    for (const [x, y] of run) {
      const [rx, ry] = [Math.round(x), Math.round(y)];
      flat.push(rx - px, ry - py);
      [px, py] = [rx, ry];
    }
    return tagged.some((t) => t.run === run) ? [rest.callsign, ...flat] : flat;
  };
  // One still moment, for before the replay starts and for pages that never play it.
  const moment = Math.floor(steps / 2);
  let darts = "";
  for (const { start, run } of tracks) {
    const at = run[moment - start];
    const ahead = run[moment - start + 1];
    if (!at || !ahead) continue;
    const scale = ([x, y]) => [(x / GRID) * WIDTH, (y / GRID) * HEIGHT];
    const [[x, y], [nx, ny]] = [scale(at), scale(ahead)];
    const length = Math.hypot(nx - x, ny - y) || 1;
    const [ux, uy] = [((nx - x) / length) * 10, ((ny - y) / length) * 10];
    const point = (along, across) => `${Math.round(x + ux * along - uy * across)} ${Math.round(y + uy * along + ux * across)}`;
    darts += `M${point(1, 0)}L${point(-0.85, 0.7)} ${point(-0.45, 0)} ${point(-0.85, -0.7)}z`;
  }
  const still = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}"><path fill="#3ce0ff" stroke="#04070a" stroke-width="2.5" paint-order="stroke" d="${darts}"/></svg>\n`;
  const replay = { from: new Date(from * 1000).toISOString().slice(0, 16) + "Z", step: STEP_S, steps, grid: GRID, tracks: tracks.map(rounded) };
  return { replay, still };
}

const source = option("from");
if (!source) await photographMap();
const raw = source ? JSON.parse(await readFile(source, "utf8")) : await record(Number(option("minutes", 30)));
if (option("raw")) await writeFile(option("raw"), JSON.stringify(raw));
const { replay, still } = build(raw);
if (replay.tracks.length < 40) throw new Error(`only ${replay.tracks.length} aircraft: keeping the committed replay`);
const file = path.join(APPS, "flight-replay.json");
await writeFile(file, `${JSON.stringify(replay)}\n`);
await writeFile(path.join(APPS, "flight-still.svg"), still);
console.log(`capture-flight: ${replay.tracks.length} aircraft over ${replay.steps - 1} minutes -> public/apps/flight-replay.json`);
