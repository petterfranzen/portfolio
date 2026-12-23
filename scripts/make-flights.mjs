#!/usr/bin/env node
/**
 * Invents the air traffic the page flies over Flight Tracker's map. None of it
 * is real: no flight, time or number comes from any source of flight data. The
 * airports are real places, and the speeds are ordinary ones.
 *
 *   npm run make:flights
 *
 * Writes, the same every time (the randomness has a fixed seed):
 *   public/apps/flight-replay.json   where the aircraft are, minute by minute
 *   public/apps/flight-still.svg     one moment of that, as a still picture
 */
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { HEIGHT, KM_PER_PX, WIDTH, project } from "./lib/flight-view.mjs";

const SEED = 9;
const FLIGHTS = 165;
const STEP_S = 60;
const STEPS = 31;
/** Positions are whole numbers on this grid, across the width and down the height. */
const GRID = 4096;
/** How far outside the picture an aircraft is still followed, in pixels. */
const MARGIN = 40;
/** Minutes between two aircraft using the same airport. */
const SLOT = 2;
/** Flights that carry a number, spread out so the tags do not collide. */
const TAGS = 6;
/** Not an airline's prefix, and a hyphen no real call sign has. */
const PREFIX = "SIM-";

/** The airports on the map: latitude, longitude, runway heading, how busy. */
const AIRPORTS = {
  ARN: [59.652, 17.919, 10, 9], CPH: [55.618, 12.656, 40, 10], OSL: [60.194, 11.1, 15, 9], HEL: [60.317, 24.963, 45, 7],
  GOT: [57.663, 12.28, 30, 4], BGO: [60.293, 5.218, 175, 4], HAM: [53.63, 9.988, 50, 4], RIX: [56.924, 23.971, 0, 4],
  GDN: [54.378, 18.466, 110, 3], SVG: [58.877, 5.638, 0, 3], VNO: [54.634, 25.286, 15, 3], TLL: [59.413, 24.833, 80, 3], BMA: [59.354, 17.942, 120, 2],
};
/** Places beyond the edges that traffic heads for. */
const BEYOND = {
  london: [51.5, -0.5], amsterdam: [52.3, 4.8], paris: [49, 2.5], frankfurt: [50, 8.6], munich: [48.4, 11.8], berlin: [52.4, 13.5],
  warsaw: [52.2, 21], vienna: [48.1, 16.6], milan: [45.6, 8.7], malaga: [36.7, -4.5], athens: [37.9, 23.9], istanbul: [41.3, 28.7],
  edinburgh: [55.9, -3.4], iceland: [64, -22.6], trondheim: [63.5, 10.9], tromso: [69.7, 18.9], lulea: [65.5, 22.1], oulu: [64.9, 25.4],
};
/** Pairs that only pass over. */
const OVER = [
  ["iceland", "warsaw"], ["iceland", "istanbul"], ["iceland", "berlin"], ["edinburgh", "warsaw"], ["munich", "tromso"], ["vienna", "tromso"],
  ["amsterdam", "oulu"], ["frankfurt", "oulu"], ["london", "lulea"], ["berlin", "trondheim"], ["athens", "trondheim"], ["warsaw", "trondheim"],
];

/** Mulberry32: small, seeded, the same everywhere. */
function randomFrom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const inside = ([x, y], margin) => x > -margin && y > -margin && x < WIDTH + margin && y < HEIGHT + margin;

/**
 * The way from one place to another: lined up with the runway at an airport, and
 * bowed `aside` pixels to the right between, so that opposite flights pass each other.
 */
function route(from, to, aside) {
  const place = (name) => project(...(AIRPORTS[name] ?? BEYOND[name]).slice(0, 2));
  const [a, b] = [place(from), place(to)];
  const length = distance(a, b);
  const course = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  /** Along the runway, or simply along the course; whichever end points the right way. */
  const heading = (name) => {
    if (!AIRPORTS[name]) return course;
    const angle = (AIRPORTS[name][2] * Math.PI) / 180;
    const [x, y] = [Math.sin(angle), -Math.cos(angle)];
    return x * course[0] + y * course[1] < 0 ? [-x, -y] : [x, y];
  };
  const reach = Math.min(70, length / 3);
  const [out, home] = [heading(from), heading(to)];
  // Out along the runway, a wide turn on to the course, and the same at the other end.
  const bend = (p0, p1, p2) =>
    Array.from({ length: 24 }, (_, i) => {
      const t = i / 24;
      return [0, 1].map((k) => (1 - t) ** 2 * p0[k] + 2 * t * (1 - t) * p1[k] + t ** 2 * p2[k]);
    });
  const p1 = [a[0] + out[0] * reach * 0.5, a[1] + out[1] * reach * 0.5];
  const q1 = [b[0] - home[0] * reach * 0.5, b[1] - home[1] * reach * 0.5];
  const between = distance(p1, q1);
  const on = [(q1[0] - p1[0]) / between, (q1[1] - p1[1]) / between];
  const p2 = [p1[0] + on[0] * reach * 0.6, p1[1] + on[1] * reach * 0.6];
  const q0 = [q1[0] - on[0] * reach * 0.6, q1[1] - on[1] * reach * 0.6];
  const cruise = Array.from({ length: 24 }, (_, i) => {
    const t = i / 24;
    const off = aside * Math.sin(Math.PI * t);
    return [p2[0] + (q0[0] - p2[0]) * t - on[1] * off, p2[1] + (q0[1] - p2[1]) * t + on[0] * off];
  });
  return [...bend(a, p1, p2), ...cruise, ...bend(q0, q1, b), b];
}

/** Flies a route: where the aircraft is every five seconds from take-off to landing. */
function fly(points, cruise) {
  const lengths = points.slice(1).map((p, i) => distance(points[i], p));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const track = [];
  let [leg, before] = [0, 0];
  for (let gone = 0; gone < total; ) {
    while (leg < lengths.length - 1 && gone > before + lengths[leg]) before += lengths[leg++];
    const k = (gone - before) / lengths[leg];
    track.push([0, 1].map((axis) => points[leg][axis] + (points[leg + 1][axis] - points[leg][axis]) * k));
    // Ground speed, km/h: about 280 off the runway, cruise after some 180 km, and down again to 250.
    const climb = 280 + (cruise - 280) * Math.min(1, (gone * KM_PER_PX) / 180) ** 0.6;
    const descent = 250 + (cruise - 250) * Math.min(1, ((total - gone) * KM_PER_PX) / 220) ** 0.7;
    gone += (Math.min(climb, descent) / KM_PER_PX) * (5 / 3600);
  }
  track.push(points.at(-1));
  return track;
}

/** The whole made-up half hour: the file the page plays, and its still picture. */
export function makeFlights() {
  const random = randomFrom(SEED);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const airports = Object.keys(AIRPORTS);
  const byTraffic = airports.flatMap((name) => Array(AIRPORTS[name][3]).fill(name));
  const slots = Object.fromEntries(airports.map((name) => [name, []]));
  const tracks = [];

  for (let tries = 0; tracks.length < FLIGHTS && tries < 20_000; tries++) {
    const kind = random();
    let pair = kind < 0.2 ? pick(OVER) : [pick(byTraffic), kind < 0.62 ? pick(Object.keys(BEYOND)) : pick(byTraffic)];
    if (random() < 0.5) pair = [pair[1], pair[0]];
    const [from, to] = pair;
    const points = route(from, to, 6 + random() * 14);
    const km = distance(points[0], points.at(-1)) * KM_PER_PX;
    if (from === to || km < 260) continue;
    const cruise = km < 450 && random() < 0.5 ? 480 + random() * 60 : 740 + random() * 130; // a turboprop, or a jet
    const flight = fly(points, cruise);

    // In the picture at some moment of the half hour, in whole minutes.
    const [first, last] = [flight.findIndex((p) => inside(p, MARGIN)), flight.findLastIndex((p) => inside(p, MARGIN))];
    if (first < 0) continue;
    const minutes = (i) => (i * 5) / 60;
    const start = Math.round(-minutes(last) + random() * (minutes(last - first) + STEPS));
    const landing = start + minutes(flight.length - 1);
    const uses = [[from, start], [to, landing]].filter(([name]) => slots[name]);
    if (uses.some(([name, at]) => slots[name].some((other) => Math.abs(other - at) < SLOT))) continue;

    const run = [];
    let begin = 0;
    for (let s = 0; s < STEPS; s++) {
      const i = (s - start) * 12;
      // The minute it lands counts as landed: the track ends on the runway.
      const at = i < 0 || i > flight.length + 5 ? null : flight[Math.min(i, flight.length - 1)];
      if (!at || !inside(at, MARGIN)) continue;
      if (!run.length) begin = s;
      run.push([(at[0] / WIDTH) * GRID, (at[1] / HEIGHT) * GRID]);
    }
    if (run.length < 4) continue;
    for (const [name, at] of uses) slots[name].push(at);
    tracks.push({ start: begin, run });
  }

  // Tags: flights in the picture for the whole half hour, the furthest apart.
  const pool = tracks.filter((t) => t.run.length === STEPS && t.run.every(([x, y]) => x > 150 && y > 150 && x < GRID - 500 && y < GRID - 500));
  const tagged = [];
  while (tagged.length < TAGS && pool.length) {
    const gap = (t) => Math.min(1e9, ...tagged.map((o) => Math.min(...t.run.map((p, i) => Math.hypot(p[0] - o.run[i][0], (p[1] - o.run[i][1]) * 0.6)))));
    pool.sort((a, b) => gap(b) - gap(a));
    tagged.push(pool.shift());
  }

  const pack = (track) => {
    const packed = tagged.includes(track) ? [`${PREFIX}${12 + tagged.indexOf(track) * 15}`, track.start] : [track.start];
    let [px, py] = [0, 0];
    for (const [x, y] of track.run.map((p) => p.map(Math.round))) {
      packed.push(x - px, y - py);
      [px, py] = [x, y];
    }
    return packed;
  };
  // `from` only sets the clock on the page, to a morning that never was.
  const replay = { from: "2000-01-01T07:00Z", step: STEP_S, steps: STEPS, grid: GRID, tracks: tracks.map(pack) };

  const moment = Math.floor(STEPS / 2);
  let darts = "";
  for (const { start, run } of tracks) {
    const [at, ahead] = [run[moment - start], run[moment - start + 1]];
    if (!at || !ahead) continue;
    const scale = ([x, y]) => [(x / GRID) * WIDTH, (y / GRID) * HEIGHT];
    const [[x, y], [nx, ny]] = [scale(at), scale(ahead)];
    const length = Math.hypot(nx - x, ny - y) || 1;
    const [ux, uy] = [((nx - x) / length) * 10, ((ny - y) / length) * 10];
    const point = (along, across) => `${Math.round(x + ux * along - uy * across)} ${Math.round(y + uy * along + ux * across)}`;
    darts += `M${point(1, 0)}L${point(-0.85, 0.7)} ${point(-0.45, 0)} ${point(-0.85, -0.7)}z`;
  }
  return {
    replay: `${JSON.stringify(replay)}\n`,
    still: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}"><path fill="#3ce0ff" stroke="#04070a" stroke-width="2.5" paint-order="stroke" d="${darts}"/></svg>\n`,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const apps = new URL("../public/apps/", import.meta.url);
  const { replay, still } = makeFlights();
  await writeFile(new URL("flight-replay.json", apps), replay);
  await writeFile(new URL("flight-still.svg", apps), still);
  console.log(`make-flights: ${JSON.parse(replay).tracks.length} invented flights -> public/apps/flight-replay.json`);
}
