#!/usr/bin/env node
/**
 * Vim Quest's picture: the game's dungeon at night, seen from the air. Its
 * characters stand up as blocks of phosphor dots, and the only light is the @,
 * the trail it leaves on the screen, and the G it is on its way to.
 *
 *   npm run draw:vim-quest
 *
 * Everything is drawn here, dot by dot: no font and no picture of the game.
 * One dungeon, and a camera each for the wide and the upright frame.
 */
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";

const GAMES = fileURLToPath(new URL("../public/games/", import.meta.url));

/** The game's own signs: # wall, X hazard, ~ pit, K key, D door, G goal. `1` to `9` are where the @ has been. */
const DUNGEON = `
#####################################
#.....~~....#...........#.....X.....#
#.###.##.##.#.#########.#.###.X.###.#
#.#.......#.#.#..K....#.#.#.......#.#
#.#.#####.#.#.#.#####.#.#.#.#####.#.#
#...#...#.#...#.#...#.#...#.#...#...#
#####.#.#.#####.#.#.#.#####.#.#.#####
#.....#.#..XXX....#.#.......#.#.....#
#.#####.#########.#.#########.#####.#
#.#.....#.......#.#.......#.......#.#
#.#.#####.#######.#########.#####.#.#
#.#.#.....#.....#.#.....#.......#.#.#
#.#.#.#####.###.#.#..G..#.#.###.#.#.#
#...#.....#...#.#.#.....#.#.#...#...#
#.###########.#.#.#XXXXX#.###.#####.#
#.#.......#...#...#.....#.#...#...#.#
#.#.#######.#######.....#.#####.#.#.#
#.#.#.....#.#...........#.#.....#...#
#.#.#.#####.#..9........###########.#
#...#.#...#.#........####...........#
#####.#.###.####~~####....#.#########
#.....#.#.#....#~~#...#.#.#.........#
#.#####.#.#.##.#8.#.#.#.#.#########.#
#.#.......#..#.#..#.#...#.#.......#.#
#.#.########.#.#.7#.#####.#####.#.#.#
#.#..........#....#.#.....#...#.#...#
#.############.#6.###.#######.#.###.#
#.....XX.....#.#..#.....#...#.#...#.#
#####.######.#.#.5#.###.#.#.#.###.#.#
#.....#......#......#.#...#.#.....#.#
#.#####.###.#####.#.#####.#.#######.#
#.#.....#.#.......#.....#.#.........#
#.#.#####.#############.#.#########.#
#...#.....~~.....#......#.....~~....#
#####.#########.#.#.###.#########.#.#
#...............#.#.............#...#
#####################################`.trim().split("\n");

/** Five dots by seven, a row per number. */
const SIGNS = {
  "#": [10, 10, 31, 10, 31, 10, 10],
  X: [17, 17, 10, 4, 10, 17, 17],
  "~": [0, 0, 8, 21, 2, 0, 0],
  K: [17, 18, 20, 24, 20, 18, 17],
  D: [30, 17, 17, 17, 17, 17, 30],
  G: [14, 17, 16, 23, 17, 17, 14],
  "@": [14, 17, 23, 21, 23, 16, 14],
  ".": [0, 0, 0, 4, 0, 0, 0],
};

/** The @ stands at the highest number in the dungeon. `at` is the tile in the middle of the picture. */
const CAMERAS = {
  "vim-quest": { width: 1800, height: 1200, quality: 0.5, at: [18.2, 16.9], tilt: 0.56, far: 15, zoom: 1.24 },
  "vim-quest-phone": { width: 1080, height: 1560, quality: 0.45, at: [17.9, 16.4], tilt: 0.52, far: 15, zoom: 1.12 },
};

/** Runs in the browser: one picture as a PNG address. */
function draw({ dungeon, signs, camera }) {
  const { width, height, at, tilt, far, zoom } = camera;
  const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
  const sheet = () => Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
  const cells = dungeon.flatMap((row, y) => [...row].map((sign, x) => ({ sign, x, y })));
  const trail = cells.filter(({ sign }) => /\d/.test(sign)).sort((a, b) => b.sign - a.sign);
  const goal = cells.find(({ sign }) => sign === "G");
  const open = (x, y) => (dungeon[Math.round(y)]?.[Math.round(x)] ?? "#") !== "#";

  // The camera looks north and down; `tilt` is its angle off straight down.
  const focal = zoom * Math.min(width, height);
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const project = (x, y, z) => {
    const [dx, dy] = [x - at[0], y - at[1]];
    const depth = far - z * cos - dy * sin;
    return [width / 2 + (focal * dx) / depth, height / 2 + (focal * (dy * cos - z * sin)) / depth, depth];
  };

  // Light goes along the corridors and stops at the walls.
  const lamps = [
    { ...trail[0], power: 1.6, reach: 3.4 },
    { ...goal, power: 1.4, reach: 2.9 },
    ...cells.filter(({ sign }) => sign === "K").map((cell) => ({ ...cell, power: 0.6, reach: 2 })),
    ...trail.slice(1).map((cell, i) => ({ ...cell, power: 0.5 * 0.8 ** i, reach: 1.6 })),
  ];
  const seen = (lamp, x, y) => {
    const steps = Math.ceil(Math.hypot(x - lamp.x, y - lamp.y) * 6);
    for (let i = 1; i < steps; i++) if (!open(lamp.x + ((x - lamp.x) * i) / steps, lamp.y + ((y - lamp.y) * i) / steps)) return false;
    return true;
  };
  const floor = new Map(
    cells.filter(({ x, y }) => open(x, y)).map(({ x, y }) => [
      `${x},${y}`,
      lamps.reduce((sum, lamp) => {
        const distance = Math.hypot(x - lamp.x, y - lamp.y);
        return sum + (seen(lamp, x, y) ? lamp.power / (1 + (distance / lamp.reach) ** 2.4) : 0);
      }, 0),
    ]),
  );
  /** What the floor next to a point throws on it. */
  const lit = (x, y) => {
    let sum = 0;
    for (let cy = Math.floor(y) - 1; cy <= Math.floor(y) + 2; cy++) {
      for (let cx = Math.floor(x) - 1; cx <= Math.floor(x) + 2; cx++) {
        const near = Math.max(0, 1.25 - Math.hypot(x - cx, y - cy));
        sum += (floor.get(`${cx},${cy}`) ?? 0) * near * near;
      }
    }
    return Math.min(1.6, sum);
  };

  /** Phosphor: nearly black, green, and almost white where it is hit hardest. */
  const phosphor = (light) => {
    const l = Math.max(0, light);
    const hot = Math.max(0, l - 0.75);
    return `rgb(${Math.min(255, 6 + 62 * l * l + 260 * hot)} ${Math.min(255, 14 + 232 * l ** 0.9)} ${Math.min(255, 12 + 104 * l + 190 * hot)})`;
  };
  const quad = (corners, fill) => {
    context.fillStyle = fill;
    context.beginPath();
    for (const [x, y] of corners) context.lineTo(x, y);
    context.fill();
  };
  const tile = (x, y, z, w, h, fill) => quad([project(x, y, z), project(x + w, y, z), project(x + w, y + h, z), project(x, y + h, z)], fill);
  const PITCH = 0.128;
  /** A sign lying at height z, each dot in the light that `glow` gives it. */
  const write = (sign, x, y, z, size, glow) => {
    const pitch = PITCH * size;
    signs[sign].forEach((bits, row) => {
      for (let column = 0; column < 5; column++) {
        if (!(bits & (16 >> column))) continue;
        const [px, py] = [x + (column - 2) * pitch, y + (row - 3) * pitch];
        tile(px - pitch * 0.46, py - pitch * 0.46, z, pitch * 0.92, pitch * 0.92, phosphor(glow(px, py)));
      }
    });
  };

  context.fillStyle = "#040a09";
  context.fillRect(0, 0, width, height);
  for (const { sign, x, y } of cells) {
    if (sign === "#") continue;
    const light = floor.get(`${x},${y}`);
    tile(x - 0.5, y - 0.5, 0, 1, 1, phosphor(0.015 + 0.085 * light ** 1.3));
    if (sign === "." || /\d/.test(sign)) write(".", x, y, 0, 1, () => 0.14 + 0.4 * light);
    else if (sign !== "G") write(sign, x, y, 0, 1, () => 0.18 + 0.45 * light);
  }
  // Layer upon layer, from the floor up: whatever is higher hides what is below it.
  const LAYERS = 14;
  const HEIGHT = 1;
  for (let layer = 0; layer <= LAYERS; layer++) {
    const up = layer / LAYERS;
    for (const { sign, x, y } of cells) {
      if (sign !== "#" && sign !== "D") continue;
      const top = layer === LAYERS;
      write(sign, x, y, up * HEIGHT, 1.12, (px, py) => (top ? 0.13 + 0.6 * lit(px, py) : 0.03 + (0.5 - 0.3 * up) * lit(px, py)));
    }
  }

  // What shines by itself: the G, the @, and the @s that the screen has not forgotten yet.
  const shine = (cell, sign, size, light) => {
    for (let z = 0; z <= 5; z++) write(sign, cell.x, cell.y, 0.1 + z * 0.05, size, () => (z < 5 ? light * 0.45 : light));
  };
  trail.slice(1).reverse().forEach((cell, i, all) => write("@", cell.x, cell.y, 0.05, 1.15, () => 0.22 + 0.4 * ((i + 1) / all.length) ** 1.5));
  shine(goal, "G", 1.35, 1.15);
  shine(trail[0], "@", 1.5, 1.6);

  // The glow around everything bright.
  const glow = sheet();
  glow.filter = "brightness(0.8) contrast(1.5)";
  glow.drawImage(context.canvas, 0, 0);
  context.globalCompositeOperation = "lighter";
  for (const [spread, share] of [[0.004, 0.35], [0.018, 0.5], [0.06, 0.45]]) {
    context.filter = `blur(${spread * Math.hypot(width, height)}px)`;
    context.globalAlpha = share;
    context.drawImage(glow.canvas, 0, 0);
  }
  return context.canvas.toDataURL("image/png");
}

const browser = await launch();
for (const [name, camera] of Object.entries(CAMERAS)) {
  const page = await browser.newPage();
  const url = await page.evaluate(draw, { dungeon: DUNGEON, signs: SIGNS, camera });
  const bytes = await saveWebp(browser, Buffer.from(url.split(",")[1], "base64"), `${GAMES}${name}.webp`, camera.width, camera.height, camera.quality);
  await page.close();
  console.log(`draw-vim-quest: ${name}.webp: ${Math.round(bytes / 1024)} kB`);
}
await browser.close();
