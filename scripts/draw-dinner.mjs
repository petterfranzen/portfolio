#!/usr/bin/env node
/**
 * Dinner planner's picture: a house at night with the week in its windows.
 * Seven kitchens, seven dinners, tonight's lit and steaming, and one shopping
 * list on the door.
 *
 *   npm run draw:dinner
 *
 * Everything is drawn here, as shapes, for a wide and an upright frame:
 * public/apps/dinner-house.webp and dinner-house-phone.webp.
 */
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";

const APPS = fileURLToPath(new URL("../public/apps/", import.meta.url));

/** A dish's silhouette, the lines drawn inside it, and the lamp above it. */
const DIM = { shape: "#1a0c22", line: "#8a3a58", lamp: "#260f2c", wall: "#5e2243" };
const LIT = { shape: "#4a1a1c", line: "#ffc766", lamp: "#5a2119", wall: "#d9752f" };

const each = (items, draw) => items.map(draw).join("");
const count = (n) => Array.from({ length: n }, (_, i) => i);

/** The dinners, standing on 0,0 and about 170 units wide. */
const DISHES = {
  noodles: (c) => `<path d="M22 -70L70 -150M40 -70L92 -140" stroke="${c.shape}" stroke-width="7" stroke-linecap="round"/>
    <path d="M-60 -62Q-58 -92 -32 -88Q-8 -108 18 -90Q52 -96 60 -62Z" fill="${c.shape}"/>
    <path d="M-48 -64Q-46 -82 -30 -78M-34 -64Q-28 -92 -6 -90M-16 -64Q-14 -84 8 -84M2 -64Q10 -88 28 -80M20 -64Q32 -86 48 -70" fill="none" stroke="${c.line}" stroke-width="4" stroke-linecap="round"/>
    <path d="M-76 -62H76Q72 -8 30 -6V0H-30V-6Q-72 -8 -76 -62Z" fill="${c.shape}"/><path d="M-62 -46H62" stroke="${c.line}" stroke-width="4" stroke-linecap="round" opacity="0.7"/>`,
  stew: (c) => `<path d="M36 -84L62 -138" stroke="${c.shape}" stroke-width="9" stroke-linecap="round"/><path d="M-60 -58H-82V-40H-60M60 -58H82V-40H60" fill="none" stroke="${c.shape}" stroke-width="9" stroke-linejoin="round"/>
    <path d="M-62 -72H62V-12Q62 0 50 0H-50Q-62 0 -62 -12Z" fill="${c.shape}"/><path d="M-66 -78Q-58 -98 -14 -100H14Q42 -98 48 -78Z" fill="${c.shape}"/><rect x="-14" y="-114" width="28" height="12" rx="6" fill="${c.shape}"/>
    <path d="M-62 -72H62M-46 -58V-22" stroke="${c.line}" stroke-width="4" stroke-linecap="round"/>`,
  fish: (c) => `<path d="M-88 -14H88L72 0H-72Z" fill="${c.shape}"/><path d="M-78 -46C-54 -86 6 -84 42 -50L80 -78C72 -56 72 -38 80 -16L42 -42C6 -10 -54 -10 -78 -46Z" fill="${c.shape}"/>
    <path d="M-46 -64Q-34 -46 -46 -28M-20 -58q8 12 0 24M2 -56q8 11 0 20M22 -52q6 8 0 14" fill="none" stroke="${c.line}" stroke-width="4" stroke-linecap="round"/><circle cx="-59" cy="-50" r="4" fill="${c.line}"/>`,
  salad: (c) => `${each([[-46, -34], [-24, -14], [0, 4], [24, 18], [46, 36]], ([x, turn]) => `<g transform="translate(${x} -48) rotate(${turn})"><path d="M0 6Q-24 -30 0 -66Q24 -30 0 6Z" fill="${c.shape}"/><path d="M0 -10V-48" stroke="${c.line}" stroke-width="3.5" stroke-linecap="round"/></g>`)}
    <path d="M-80 -54H80Q70 0 26 0H-26Q-70 0 -80 -54Z" fill="${c.shape}"/><path d="M-64 -40H64" stroke="${c.line}" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 12"/>`,
  tacos: (c) => `<path d="M-92 -10H92L80 0H-80Z" fill="${c.shape}"/>${each([[-42, -7], [42, 7]], ([x, turn]) => `<g transform="translate(${x} -14) rotate(${turn})">${each([-66, -42, -18, 6, 30], (angle) => `<path d="M-10 -44Q-12 -62 0 -62Q12 -62 10 -44Z" fill="${c.shape}" transform="rotate(${angle + 18})"/>`)}
      <path d="M-46 0A46 46 0 0 1 46 0Z" fill="${c.shape}"/><path d="M-37 -6A37 37 0 0 1 37 -6Z" fill="none" stroke="${c.line}" stroke-width="4" stroke-linejoin="round"/>${each([[-14, -20], [12, -26], [16, -14]], ([a, b]) => `<circle cx="${a}" cy="${b}" r="3" fill="${c.line}"/>`)}</g>`)}`,
  pizza: (c) => `<path d="M-80 -10H80L66 0H-66Z" fill="${c.shape}"/><g transform="translate(0 -12) rotate(-9)"><path d="M-62 -104L4 2L62 -104Z" fill="${c.shape}" stroke="${c.shape}" stroke-width="8" stroke-linejoin="round"/><path d="M-46 -78v22q0 7 6 7t6 -7v-14M34 -60v18q0 7 6 7t6 -7v-30" fill="${c.shape}"/>
      <path d="M-66 -110Q0 -136 66 -110" fill="none" stroke="${c.shape}" stroke-width="24" stroke-linecap="round"/><path d="M-54 -94Q0 -114 54 -94" fill="none" stroke="${c.line}" stroke-width="4" stroke-linecap="round"/>${each([[-28, -80, 9], [2, -66, 12], [34, -86, 7], [-6, -34, 7]], ([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.line}"/>`)}</g>`,
  chicken: (c) => `<path d="M-90 -12H90L76 0H-76Z" fill="${c.shape}"/><path d="M-66 -12C-84 -52 -40 -92 6 -84C44 -78 66 -46 60 -12Z" fill="${c.shape}"/><path d="M20 -22C22 -56 52 -66 62 -48L82 -70" fill="none" stroke="${c.shape}" stroke-width="16" stroke-linecap="round"/><circle cx="80" cy="-78" r="9" fill="${c.shape}"/><circle cx="90" cy="-68" r="9" fill="${c.shape}"/>
    <path d="M12 -20C10 -46 32 -62 52 -52M-46 -30Q-44 -58 -16 -68" fill="none" stroke="${c.line}" stroke-width="4" stroke-linecap="round"/>`,
};

/** What hangs on each kitchen's wall, from the middle of the window. */
const WALLS = {
  shelf: (c) => `<path d="M34 0H96" stroke="${c}" stroke-width="6"/><path d="M42 -3v-22h14v22zM62 -3v-30h12v30zM80 -3v-18h12v18z" fill="${c}"/>`,
  pans: (c) => `<path d="M-100 -30H-34" stroke="${c}" stroke-width="5"/><path d="M-84 -30V-8M-52 -30V-10" stroke="${c}" stroke-width="4"/><circle cx="-84" cy="4" r="14" fill="${c}"/><circle cx="-52" cy="0" r="11" fill="${c}"/>`,
  clock: (c) => `<circle cx="66" cy="-10" r="20" fill="none" stroke="${c}" stroke-width="5"/><path d="M66 -22V-10L75 -4" fill="none" stroke="${c}" stroke-width="4"/>`,
  picture: (c) => `<path d="M-92 -30h40v36h-40z" fill="none" stroke="${c}" stroke-width="5"/><path d="M-86 0l12 -16 8 8 6 -6 6 14z" fill="${c}"/>`,
};

/** A slip of paper, 100 units wide: seven things to buy, three of them found. */
function shoppingList() {
  const rows = each([50, 36, 56, 42, 30, 52, 40], (length, i) => {
    const y = 16 + i * 18;
    const found = i < 3;
    return `<rect x="11" y="${y - 5.5}" width="11" height="11" rx="2" fill="none" stroke="#3d4a75" stroke-width="2.2"/>
      <path d="M33 ${y}h${length}" stroke="#3d4a75" stroke-width="4.5" stroke-linecap="round" opacity="${found ? 0.45 : 1}"/>
      ${found ? `<path d="M12 ${y}l4.5 5 10 -13" fill="none" stroke="#ffb63c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}`;
  });
  return `<path d="M5 9H105V151H5Z" fill="#060a15" opacity="0.7" filter="url(#shadow)"/><path d="M0 0H100V142${"l-6.25 -5 -6.25 5".repeat(8)}Z" fill="url(#paper)"/>${rows}`;
}

const SILL = "#46568a";
const FRAME = "#33416d";

/** One kitchen window: x, y, width, height, the dinner in it and what hangs on its wall. */
function kitchen([x, y, w, h, dish, hung, curtain], tonight) {
  const colours = tonight ? LIT : DIM;
  const middle = x + w / 2;
  const scale = Math.min(w / 215, 1.28);
  const bar = y + h * 0.32;
  const curtains = curtain
    ? each([0, 1], (side) => `<path transform="translate(${side ? x + w : x} ${y}) scale(${side ? -1 : 1} 1)" d="M0 0H${w * 0.24}Q${w * 0.2} ${h * 0.4} 0 ${h * 0.62}Z" fill="${colours.lamp}" opacity="0.75"/>`)
    : "";
  return `<g><rect x="${x - 14}" y="${y - 14}" width="${w + 28}" height="${h + 28}" fill="${FRAME}"/>
    <svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${tonight ? "lit" : "dim"})"/>
      <g transform="translate(${middle} ${y + h * 0.5}) scale(${w / 230})" opacity="${tonight ? 0.55 : 0.8}">${hung ? WALLS[hung](colours.wall) : ""}</g>
      ${curtains}
      <path d="M${middle} ${y}V${y + h * 0.17}" stroke="${colours.lamp}" stroke-width="4"/><path d="M${middle - 36} ${y + h * 0.27}Q${middle - 30} ${y + h * 0.16} ${middle} ${y + h * 0.16}T${middle + 36} ${y + h * 0.27}Z" fill="${colours.lamp}"/>
      <g transform="translate(${middle} ${y + h}) scale(${scale})">${DISHES[dish](colours)}</g>
      ${tonight ? "" : `<path d="M${x + w * 0.62} ${y}H${x + w * 0.8}L${x + w * 0.3} ${y + h}H${x + w * 0.12}ZM${x + w * 0.87} ${y}H${x + w * 0.92}L${x + w * 0.42} ${y + h}H${x + w * 0.37}Z" fill="#8fa4e0" opacity="0.09"/>`}</svg>
    <path d="M${x} ${bar}H${x + w}M${middle} ${y}V${bar}" stroke="${tonight ? "#5b3a4a" : FRAME}" stroke-width="8"/>
    ${tonight ? `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" fill="none" stroke="#ffb63c" stroke-width="5" opacity="0.75"/>` : ""}
    <rect x="${x - 18}" y="${y + h + 26}" width="${w + 36}" height="12" fill="#080d1b" opacity="0.5"/><rect x="${x - 18}" y="${y + h + 8}" width="${w + 36}" height="20" fill="${tonight ? "url(#sill)" : SILL}"/></g>`;
}

function house({ width, height, windows, door, list, creeper }) {
  const [x, y, w, h] = windows[0];
  const [cx, cy, foot] = [x + w / 2, y + h / 2, y + h + 28];
  const boards = (colour, thick) => `<path d="${each(count(Math.ceil(height / 28)), (i) => `M0 ${i * 28 + 1}H${width}`)}" stroke="${colour}" stroke-width="${thick}"/>`;
  const steam = `<g transform="translate(${cx - 14} ${y + h - 112 * 1.28}) scale(1.1)" fill="none" stroke="#fff3d6" stroke-width="10" stroke-linecap="round" opacity="0.75" filter="url(#soft)">
    <path d="M-34 0c-22 -30 20 -42 0 -74s12 -26 4 -40M0 -4c-22 -32 20 -46 0 -80s16 -30 2 -50M32 0c-20 -30 20 -42 0 -72"/></g>`;
  const leaves = each(count(creeper.leaves), (i) => {
    const down = creeper.y + (i * creeper.height) / creeper.leaves;
    const side = i % 2 ? 1 : -1;
    return `<path d="M0 0Q14 -16 34 -4Q18 14 0 0Z" fill="${i % 3 ? "#2b3a66" : "#3b4b7c"}" transform="translate(${creeper.x + Math.sin(i * 0.7) * 6} ${down.toFixed(0)}) scale(${side} 1) rotate(${(i * 47) % 50})"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
    <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${w * 1.5}"><stop offset="0.25" stop-color="#ffb63c" stop-opacity="0.62"/><stop offset="0.5" stop-color="#f0703a" stop-opacity="0.26"/><stop offset="0.75" stop-color="#a02848" stop-opacity="0.1"/><stop offset="1" stop-color="#a02848" stop-opacity="0"/></radialGradient>
    <linearGradient id="spill" x2="0" y2="1"><stop stop-color="#ffb63c" stop-opacity="0.5"/><stop offset="1" stop-color="#f0703a" stop-opacity="0"/></linearGradient>
    <linearGradient id="lit" x2="0" y2="1"><stop stop-color="#ffdc92"/><stop offset="0.45" stop-color="#ffb84a"/><stop offset="1" stop-color="#ec7f34"/></linearGradient>
    <radialGradient id="dim" cy="0.68" r="0.75"><stop stop-color="#8b3354"/><stop offset="1" stop-color="#451a39"/></radialGradient>
    <linearGradient id="sill"><stop stop-color="#a4603f"/><stop offset="0.5" stop-color="#ffd083"/><stop offset="1" stop-color="#a4603f"/></linearGradient>
    <linearGradient id="wall" x2="0" y2="1"><stop stop-color="#202c50"/><stop offset="1" stop-color="#151d36"/></linearGradient>
    <linearGradient id="paper" x2="1" y2="1"><stop stop-color="#d3daf2"/><stop offset="1" stop-color="#b3bbdb"/></linearGradient></defs>
    <rect width="${width}" height="${height}" fill="url(#wall)"/>${boards("#131b33", 3)}<g transform="translate(0 3)">${boards("#2a3760", 1.5)}</g>
    ${each(windows.slice(1), (one) => kitchen(one, false))}
    <path d="M${creeper.x} ${creeper.y - 10}V${creeper.y + creeper.height}" stroke="#2b3a66" stroke-width="5"/>${leaves}
    <g transform="translate(${door.x} ${door.y})"><rect x="-18" y="-18" width="${door.width + 36}" height="${height}" fill="#0e1529"/><rect width="${door.width}" height="${height}" fill="#2a3763"/>
      <path d="M0 0H${door.width}" stroke="#4a5b92" stroke-width="5"/><rect x="16" y="18" width="${door.width - 32}" height="${list.width * 1.52 + 44}" fill="none" stroke="#1d2748" stroke-width="5"/><rect x="16" y="${list.width * 1.52 + 82}" width="${door.width - 32}" height="${height}" fill="none" stroke="#1d2748" stroke-width="5"/>
      <circle cx="${door.width - 20}" cy="${list.width * 1.52 + 72}" r="9" fill="#ffb63c"/></g>
    <rect width="${width}" height="${height}" fill="url(#glow)"/>
    <path d="M${x - 10} ${foot}H${x + w + 10}L${x + w + 70} ${foot + 130}H${x - 70}Z" fill="url(#spill)" filter="url(#soft)"/>
    ${kitchen(windows[0], true)}${steam}
    <g transform="translate(${list.x} ${list.y}) rotate(3) scale(${list.width / 100})">${shoppingList()}<circle cx="50" cy="5" r="6.5" fill="#ffb63c"/></g></svg>`;
}

const browser = await launch();
for (const [name, frame] of Object.entries({
  "dinner-house": {
    width: 1500,
    height: 1000,
    // Tonight's first. It and the list stay in the picture when a frame cuts it.
    windows: [
      [1130, 88, 290, 320, "noodles", "shelf"],
      [90, 88, 290, 320, "salad", "pans"],
      [437, 88, 290, 320, "stew", "clock", true],
      [783, 88, 290, 320, "fish", "picture"],
      [90, 545, 290, 320, "tacos", "shelf", true],
      [437, 545, 290, 320, "chicken", "picture"],
      [783, 545, 290, 320, "pizza", "pans", true],
    ],
    door: { x: 1172, y: 540, width: 206 },
    list: { x: 1214, y: 580, width: 126 },
    creeper: { x: 1454, y: 0, height: 1000, leaves: 44 },
  },
  "dinner-house-phone": {
    width: 800,
    height: 1125,
    windows: [
      [60, 400, 325, 286, "noodles", "shelf"],
      [60, 52, 200, 262, "salad", "pans"],
      [300, 52, 200, 262, "stew", "", true],
      [540, 52, 200, 262, "fish", "picture"],
      [445, 400, 295, 286, "tacos", "clock", true],
      [60, 782, 200, 262, "chicken", ""],
      [300, 782, 200, 262, "pizza", "", true],
    ],
    door: { x: 560, y: 758, width: 162 },
    list: { x: 592, y: 778, width: 98 },
    creeper: { x: 776, y: 0, height: 1125, leaves: 50 },
  },
})) {
  const page = await browser.newPage({ viewport: { width: frame.width, height: frame.height } });
  await page.setContent(`<style>body { margin: 0; } svg { display: block; }</style>${house(frame)}`);
  const bytes = await saveWebp(browser, await page.screenshot(), `${APPS}${name}.webp`, frame.width, frame.height, 0.82);
  await page.close();
  console.log(`draw-dinner: ${name}: ${Math.round(bytes / 1024)} kB`);
}
await browser.close();
