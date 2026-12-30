#!/usr/bin/env node
/**
 * Dinner planner's picture: a table at night from above, laid for the week.
 * Seven dinners, tonight's lit and steaming, and one shopping list between them.
 *
 *   npm run draw:dinner
 *
 * Everything is drawn here, as shapes, for a wide and an upright frame:
 * public/apps/dinner-table.webp and dinner-table-phone.webp.
 */
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";

const APPS = fileURLToPath(new URL("../public/apps/", import.meta.url));
const TURN = Math.PI * 2;

const NIGHT = { rim: "#50608f", plate: "#3c4a74", well: "#2c385c", main: "#6172a3", warm: "#74304f", pale: "#8695c4", dark: "#1d2742" };
const TONIGHT = { rim: "#ffe2a6", plate: "#f3b04a", well: "#8a3a22", main: "#ffcf6b", warm: "#c8432f", pale: "#fff0c9", dark: "#5a2119" };

const polar = (radius, angle) => [radius * Math.cos(angle), radius * Math.sin(angle)].map((n) => n.toFixed(1));
const each = (items, draw) => items.map(draw).join("");
const plate = (c) => `<circle r="100" fill="${c.rim}"/><circle r="95" fill="${c.plate}"/><circle r="70" fill="${c.well}" opacity="0.55"/>`;
const bowl = (c) => `<circle r="100" fill="${c.rim}"/><circle r="91" fill="${c.well}"/>`;

/** The dishes, 100 units in radius, in the colours c. */
const DISHES = [
  function noodles(c) {
    const coils = each([[-22, 14, 7], [26, 24, 6], [6, -26, 6]], ([x, y, turns]) =>
      each(Array.from({ length: turns }, (_, i) => i), (i) => {
        const radius = 8 + i * 7;
        const from = polar(radius, i * 1.1 + x);
        const to = polar(radius, i * 1.1 + x + 4.6);
        return `<path transform="translate(${x} ${y})" d="M${from}A${radius} ${radius} 0 1 1 ${to}" fill="none" stroke="${i % 2 ? c.main : c.plate}" stroke-width="5" stroke-linecap="round"/>`;
      }),
    );
    const egg = `<g transform="translate(-42 -36) rotate(-30)"><ellipse rx="25" ry="20" fill="${c.pale}"/><circle cx="2" r="11" fill="${c.warm}"/></g>`;
    const onion = each([[40, -42], [54, -24], [28, -56]], ([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="${c.pale}" stroke-width="4"/>`);
    return bowl(c) + coils + egg + onion;
  },
  function fish(c) {
    return `${plate(c)}<g transform="rotate(-28)"><path d="M-62 0C-40 -34 14 -32 42 -4L68 -24C62 -8 62 8 68 24L42 4C14 32 -40 34 -62 0Z" fill="${c.main}"/>
      <path d="M-34 -19C-26 -8 -26 8 -34 19" fill="none" stroke="${c.dark}" stroke-width="4"/><circle cx="-46" cy="-5" r="4" fill="${c.dark}"/>
      <path d="M-12 -12q7 12 0 24M4 -12q7 12 0 24M20 -12q7 12 0 24" fill="none" stroke="${c.pale}" stroke-width="3.5" opacity="0.7"/></g>
      <g fill="${c.warm}" stroke="${c.pale}" stroke-width="3"><circle cx="22" cy="44" r="14"/><circle cx="-4" cy="52" r="14"/></g>`;
  },
  function soup(c) {
    const croutons = each([[-34, 42, 15], [40, 40, -20], [8, 54, 40]], ([x, y, turn]) => `<rect x="-9" y="-9" width="18" height="18" rx="3" fill="${c.main}" transform="translate(${x} ${y}) rotate(${turn})"/>`);
    return `${bowl(c)}<circle r="80" fill="${c.warm}"/><path d="M-44 6C-40 -40 34 -46 40 -4C42 28 -16 34 -18 4C-18 -14 12 -16 14 0" fill="none" stroke="${c.pale}" stroke-width="7" stroke-linecap="round"/>${croutons}`;
  },
  function salad(c) {
    const leaves = each(Array.from({ length: 13 }, (_, i) => i), (i) => {
      const [x, y] = polar(12 + i * 4.3, i * 2.4);
      return `<g transform="translate(${x} ${y}) rotate(${(i * 137.5) % 360})"><path d="M-26 0Q0 -24 30 0Q0 24 -26 0Z" fill="${i % 3 ? c.main : c.rim}"/><path d="M-22 0H22" stroke="${c.dark}" stroke-width="2.5"/></g>`;
    });
    return bowl(c) + leaves + each([[-34, -30], [36, 20], [-14, 44], [20, -40]], ([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="${c.warm}"/>`);
  },
  function pizza(c) {
    const toppings = each([[44, 0.2], [50, 1.5], [42, 2.7], [52, 3.9], [46, 5.2], [14, 0.9]], ([radius, angle]) => {
      const [x, y] = polar(radius, angle);
      return `<circle cx="${x}" cy="${y}" r="12" fill="${c.main}"/>`;
    });
    const cuts = each([0, 45, 90, 135], (turn) => `<path d="M-85 0H85" transform="rotate(${turn + 20})" stroke="${c.dark}" stroke-width="4"/>`);
    return `<circle r="100" fill="${c.rim}"/><circle r="95" fill="${c.plate}"/><circle r="84" fill="${c.main}"/><circle r="73" fill="${c.warm}"/>${toppings}${cuts}`;
  },
  function curry(c) {
    return `${bowl(c)}<path d="M-30 -74A80 80 0 0 1 30 74Q-26 40 0 0Q22 -40 -30 -74Z" fill="${c.warm}"/><path d="M-30 -74A80 80 0 1 0 30 74Q-26 40 0 0Q22 -40 -30 -74Z" fill="${c.pale}" opacity="0.8"/>
      ${each([[42, -20, 20], [34, 22, -30], [60, 4, 60]], ([x, y, turn]) => `<rect x="-11" y="-9" width="22" height="18" rx="6" fill="${c.main}" transform="translate(${x} ${y}) rotate(${turn})"/>`)}`;
  },
  function tacos(c) {
    return plate(c) + each([-34, 0, 34], (y) => `<g transform="translate(0 ${y + 8}) rotate(-8)"><path d="M-50 6Q-44 -34 0 -34Q44 -34 50 6Z" fill="${c.warm}"/>
      ${each([-28, -10, 8, 26], (x) => `<circle cx="${x}" cy="-24" r="8" fill="${c.pale}"/>`)}<path d="M-52 10Q-46 -24 0 -24Q46 -24 52 10Z" fill="${c.main}"/></g>`);
  },
];

const CUTLERY = `<g fill="#64749f"><path d="M-124 -46v36q0 8 5 10v52q0 6 4 6t4 -6v-52q5 -2 5 -10v-36h-4v32h-3v-32h-4v32h-3v-32z"/><path d="M110 -48q14 10 11 52h-4v50q0 5 -4 5t-3 -5z"/></g>`;
const CHOPSTICKS = `<path d="M40 -116L116 54M62 -118L126 44" stroke="#d9643c" stroke-width="7" stroke-linecap="round"/>`;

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

/** Seven points at even distances along an ellipse, the first at the angle `start`. */
function settings(cx, cy, rx, ry, start) {
  const steps = Array.from({ length: 2801 }, (_, i) => start + (i / 2800) * TURN).map((a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  let length = 0;
  const along = steps.map(([x, y], i) => (length += i ? Math.hypot(x - steps[i - 1][0], y - steps[i - 1][1]) : 0));
  return DISHES.map((_, i) => steps[along.findIndex((n) => n >= (length * i) / DISHES.length)]);
}

function table({ width, height, rx, ry, size, start, listWidth }) {
  const [cx, cy] = [width / 2, height / 2];
  const places = settings(cx, cy, rx, ry, start);
  const [[x, y]] = places;
  const edge = size + 66;
  const board = 100;
  const boards = (count, draw) => each(Array.from({ length: count }, (_, i) => i), draw);
  const upright = height > width;
  const top = (inset) => `cx="${cx}" cy="${cy}" rx="${rx + edge - inset}" ry="${ry + edge - inset}"`;
  const laid = each(places, ([px, py], i) => {
    const outwards = (Math.atan2(py - cy, px - cx) * 360) / TURN - 90;
    return `<g transform="translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${size / 100})"><circle cx="6" cy="14" r="104" fill="#060a15" opacity="0.6" filter="url(#shadow)"/>
      ${i ? `<g transform="rotate(${outwards.toFixed(1)})">${CUTLERY}</g>` : ""}${DISHES[i](i ? NIGHT : TONIGHT)}${i ? "" : CHOPSTICKS}</g>`;
  });
  const steam = `<g transform="translate(${x - 6} ${y - size * 0.2}) scale(${size / 100})" fill="none" stroke="#fff0d0" stroke-width="10" stroke-linecap="round" opacity="0.5" filter="url(#soft)">
    <path d="M-34 0c-24 -38 24 -52 0 -90s16 -34 6 -52M0 -8c-24 -40 24 -58 0 -100s20 -46 2 -76M34 0c-24 -38 24 -52 0 -90s14 -30 4 -46"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter>
    <radialGradient id="glow"><stop stop-color="#ffb63c" stop-opacity="0.8"/><stop offset="0.35" stop-color="#f0703a" stop-opacity="0.36"/><stop offset="0.7" stop-color="#a02848" stop-opacity="0.14"/><stop offset="1" stop-color="#a02848" stop-opacity="0"/></radialGradient>
    <linearGradient id="paper" x2="1" y2="1"><stop stop-color="#8f9ecb"/><stop offset="0.6" stop-color="#b3bbdb"/><stop offset="1" stop-color="#f2cf9c"/></linearGradient>
    <clipPath id="top"><ellipse ${top(9)}/></clipPath></defs>
    <rect width="${width}" height="${height}" fill="#0d1427"/>
    ${boards(Math.ceil(width / board), (i) => `<rect x="${i * board}" width="${board - 4}" height="${height}" fill="${i % 2 ? "#18223e" : "#151e38"}"/>`)}
    <ellipse ${top(0)} transform="translate(0 16)" fill="#04060d" filter="url(#shadow)"/><ellipse ${top(0)} fill="#3f4e7e"/><ellipse ${top(9)} fill="#252f52"/>
    <g clip-path="url(#top)"><g stroke="#1e2746" stroke-width="4">${boards(9, (i) => (upright ? `<path d="M${(i * width) / 7} 0V${height}"/>` : `<path d="M0 ${(i * height) / 9}H${width}"/>`))}</g>
    <circle cx="${x}" cy="${y}" r="${size * 4}" fill="url(#glow)"/></g>
    ${laid}
    <g transform="translate(${cx - listWidth * 0.62} ${cy - listWidth * 0.7}) rotate(-7) scale(${listWidth / 100})">${shoppingList()}</g>
    ${steam}</svg>`;
}

const browser = await launch();
for (const [name, frame] of Object.entries({
  "dinner-table": { width: 1500, height: 1000, rx: 555, ry: 318, size: 128, start: 0.62, listWidth: 180 },
  "dinner-table-phone": { width: 800, height: 1125, rx: 262, ry: 408, size: 112, start: 0.5, listWidth: 172 },
})) {
  const page = await browser.newPage({ viewport: { width: frame.width, height: frame.height } });
  await page.setContent(`<style>body { margin: 0; } svg { display: block; }</style>${table(frame)}`);
  const bytes = await saveWebp(browser, await page.screenshot(), `${APPS}${name}.webp`, frame.width, frame.height, 0.68);
  await page.close();
  console.log(`draw-dinner: ${name}: ${Math.round(bytes / 1024)} kB`);
}
await browser.close();
