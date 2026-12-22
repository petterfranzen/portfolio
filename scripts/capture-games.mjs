#!/usr/bin/env node
/**
 * Fresh pictures of the games the page features, taken from the live games.
 *
 *   npm run capture:games                 # both
 *   npm run capture:games -- switchyard   # one
 *
 * It opens each game on GitHub Pages like a player, plays it to a good moment
 * on a desktop and on a phone, and writes to public/games/:
 *   <game>-720.webp, <game>-1280.webp     the desktop layout
 *   <game>-phone.webp                     the phone layout
 * plus the 640x400 thumbnail in public/nights/. Runs are seeded and the clock is
 * simulated, so the same version of a game gives the same pictures.
 *
 * A game that no longer plays the way this script expects fails with a message
 * and keeps its old pictures. CHROMIUM_PATH points at a system Chromium, and
 * GAMES_URL at another copy of the games, such as a local dist/.
 */
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";

const BASE = (process.env.GAMES_URL ?? "https://petterfranzen.github.io/ghost-in-the-machine").replace(/\/$/, "");
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

/** Clicks a control through the page itself, so nothing in flight can cover it. */
const press = (page, selector, index = 0) =>
  page.evaluate(
    ({ selector, index }) => {
      const control = document.querySelectorAll(selector)[index];
      control?.click();
      return Boolean(control);
    },
    { selector, index },
  );

/** Switchyard: build a mixed yard and stop in the middle of a crowded wave. */
async function playSwitchyard(page) {
  const WAVE = 12;
  const SECONDS_IN = 17;
  await press(page, "#tour-skip");
  const number = (selector) => page.locator(selector).innerText().then(Number);

  // Ballast squares between the runs of rail, the middle of the yard first.
  const squares = [];
  for (const col of [2, 4, 1, 5, 3]) for (const row of [5, 3, 7]) squares.push([col, row]);
  const kinds = [0, 1, 0, 3, 1, 2, 0, 1, 3, 2, 1, 0]; // chock, magnet, sand, fog
  const tapSquare = async ([col, row]) => {
    const at = await page.locator("#stage").evaluate(
      (stage, { col, row }) => {
        // The yard is 420 x 660 with a 16 px margin, on its side when it is wide.
        const box = stage.getBoundingClientRect();
        const wide = box.width > box.height;
        const [w, h] = wide ? [692, 452] : [452, 692];
        const scale = Math.min(box.width / w, box.height / h);
        const [x, y] = wide ? [row, col] : [col, row];
        const along = (n) => (16 + (n + 0.5) * 60) * scale;
        return { x: box.left + (box.width - w * scale) / 2 + along(x), y: box.top + (box.height - h * scale) / 2 + along(y) };
      },
      { col, row },
    );
    await page.mouse.click(at.x, at.y);
    await page.clock.runFor(60);
  };

  // A pressed card stays armed for the next squares; pressing it again puts it away.
  let armed = null;
  const arm = async (kind) => {
    if (kind !== armed) await press(page, "#palette button", kind ?? armed);
    armed = kind;
  };
  const spends = async (move) => {
    const before = await number("#hud-brass");
    await move();
    await page.clock.runFor(60);
    return (await number("#hud-brass")) < before;
  };

  let built = 0;
  for (let wave = 1; wave <= WAVE; wave++) {
    while (built < kinds.length) {
      await arm(kinds[built]);
      if (!(await spends(() => tapSquare(squares[built])))) break; // not enough brass yet
      built += 1;
    }
    if (wave === 3 && built < 3) throw new Error("could not build: the yard has changed");
    await arm(null);
    for (let i = 0; built === kinds.length && i < 4; i++) {
      await tapSquare(squares[(wave * 4 + i) % built]);
      await press(page, "#upgrade");
    }
    // Any card, picked and put back, closes the inspect panel.
    await arm(0);
    await arm(null);
    await press(page, "#send");
    if (wave === WAVE) break;
    for (let s = 0; s < 120 && (await page.locator("#send").isDisabled()); s += 2) await page.clock.runFor(2000);
  }
  await page.clock.runFor(SECONDS_IN * 1000);
  if ((await number("#hud-wave")) !== WAVE) throw new Error(`stopped at wave ${await number("#hud-wave")}, not ${WAVE}`);
  return page.screenshot({ type: "png" });
}

/** Sunhouse: tend it for two weeks and keep the day with the fullest glasshouse. */
async function playSunhouse(page) {
  await press(page, "[data-start]");
  await press(page, "[data-coach-skip]");
  let best = { score: -1, png: null };
  for (let day = 1; day <= 14; day++) {
    while (await press(page, '[data-choose="0"]'));
    for (let play = 0; play < 2; play++) {
      if (!(await page.locator(".bed.is-empty").count())) break;
      if (!(await press(page, "[data-hand] .card--seed"))) break;
      await press(page, ".bed.is-target");
    }
    await page.clock.runFor(5000); // whatever is still moving, and the message line
    const score = await page.evaluate(() => {
      const beds = [...document.querySelectorAll(".bed[data-planter]")];
      const ripe = beds.filter((bed) => bed.classList.contains("is-ripe")).length;
      const growing = beds.filter((bed) => !bed.classList.contains("is-empty")).length;
      return document.querySelector("[role=dialog]") ? -1 : growing * 2 + Math.min(ripe, 2) * 3 + document.querySelectorAll(".held").length;
    });
    if (score > best.score) best = { score, png: await page.screenshot({ type: "png" }) };
    await press(page, ".order.can-fill");
    if (day % 4 === 0) await press(page, ".held:not(.is-shut)");
    while (await press(page, ".bed.is-ripe"));
    await press(page, "[data-end]");
    await page.clock.runFor(1500);
  }
  if (best.score < 8) throw new Error("the glasshouse never filled up: the game has changed");
  return best.png;
}

const GAMES = {
  switchyard: { slug: "2026-12-07-switchyard", play: playSwitchyard },
  sunhouse: { slug: "2026-12-06-sunhouse", play: playSunhouse },
};

async function shoot(browser, game, device) {
  const context = await browser.newContext(device);
  const page = await context.newPage();
  try {
    await page.clock.install({ time: new Date("2026-12-21T12:00:00Z") });
    const response = await page.goto(`${BASE}/${game.slug}/?seed=portfolio`, { waitUntil: "load" });
    if (!response?.ok()) throw new Error(`HTTP ${response?.status()}`);
    await page.evaluate(() => document.fonts.ready);
    await page.clock.runFor(1000);
    return await game.play(page);
  } finally {
    await context.close();
  }
}

const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
const unknown = wanted.filter((name) => !GAMES[name]);
if (unknown.length) throw new Error(`no such game: ${unknown.join(", ")} (there is ${Object.keys(GAMES).join(" and ")})`);

await mkdir(`${PUBLIC}games`, { recursive: true });
const browser = await launch();
for (const [name, game] of Object.entries(GAMES)) {
  if (wanted.length && !wanted.includes(name)) continue;
  try {
    const desktop = await shoot(browser, game, DESKTOP);
    const phone = await shoot(browser, game, PHONE);
    const sizes = [
      await saveWebp(browser, desktop, `${PUBLIC}games/${name}-1280.webp`, 1280, 800, 0.78),
      await saveWebp(browser, desktop, `${PUBLIC}games/${name}-720.webp`, 720, 450, 0.78),
      await saveWebp(browser, phone, `${PUBLIC}games/${name}-phone.webp`, 390, 780, 0.74),
      await saveWebp(browser, desktop, `${PUBLIC}nights/${game.slug}.webp`, 640, 400, 0.78),
    ];
    console.log(`capture-games: ${name}: ${sizes.map((bytes) => `${Math.round(bytes / 1024)} kB`).join(", ")}`);
  } catch (error) {
    console.error(`capture-games: ${name}: ${error.message}; its old pictures stay`);
    process.exitCode = 1;
  }
}
await browser.close();
