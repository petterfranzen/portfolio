#!/usr/bin/env node
/**
 * Fresh pictures of the games the page features, taken from the live games.
 *
 *   npm run capture:games                 # all
 *   npm run capture:games -- switchyard   # one
 *
 * It opens each game on GitHub Pages like a player, plays it to a good moment
 * and takes the playing field alone, without the panels round it: <game>.webp
 * for wide screens and <game>-phone.webp for upright ones, in public/games/.
 * The page is a night flight, so the pictures are graded to night (lib/night.mjs).
 * The small games share a screen and are night scenes already: one upright
 * picture each, as it is.
 * Runs are seeded and the clock is simulated, so the same version of a game
 * gives the same pictures.
 *
 * A game that no longer plays the way this script expects fails with a message
 * and keeps its old pictures. CHROMIUM_PATH points at a system Chromium, and
 * GAMES_URL at another copy of the games, such as a local dist/.
 */
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { launch, saveWebp } from "./lib/browser.mjs";
import { atNight } from "./lib/night.mjs";

const BASE = (process.env.GAMES_URL ?? "https://petterfranzen.github.io/ghost-in-the-machine").replace(/\/$/, "");
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 3 };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 };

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

/** Switchyard: build a mixed crew round the flyover and stop in the middle of a crowded wave. */
async function playSwitchyard(page) {
  const YARD = "Flyover";
  const WAVE = 10;
  const SECONDS_IN = 26;
  // [machine card, column, row], the squares at the bridge first. Cards: shoe, crane, brake, caps.
  const CREW = [
    [0, 2, 3], [1, 4, 3], [0, 4, 1], [3, 2, 1], [2, 5, 3], [0, 4, 5], [1, 1, 4], [3, 2, 5],
    [2, 1, 7], [0, 2, 7], [1, 5, 5], [0, 1, 3], [3, 1, 5], [0, 5, 4],
  ];
  await press(page, "#tour-skip");
  await press(page, "#yards-btn");
  const found = await page.evaluate((name) => {
    const plan = [...document.querySelectorAll("#yards-list .plan")].find((button) => button.textContent.includes(name));
    plan?.click();
    return Boolean(plan);
  }, YARD);
  if (!found) throw new Error(`there is no ${YARD} yard`);
  await page.clock.runFor(500);

  const number = (selector) => page.locator(selector).innerText().then(Number);
  const tapSquare = async (col, row) => {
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
  const spends = async (move) => {
    const before = await number("#hud-brass");
    await move();
    await page.clock.runFor(60);
    return (await number("#hud-brass")) < before;
  };
  const build = ([card, col, row]) =>
    spends(async () => {
      await tapSquare(col, row);
      await press(page, "#palette button", card);
    });
  /** The next mark, or at the choice between two kinds, one of them: the first tap explains, the second buys. */
  const improve = ([, col, row], turn) =>
    spends(async () => {
      await tapSquare(col, row);
      if (await page.locator("#upgrade").isVisible()) return void (await press(page, "#upgrade:not(:disabled)"));
      for (let tap = 0; tap < 2; tap++) {
        await press(page, "#inspect [data-spec]", turn % 2);
        await page.clock.runFor(60);
      }
    });

  let built = 0;
  const marks = CREW.map(() => 1);
  for (let wave = 1; wave <= WAVE; wave++) {
    // Machines first, a few more each wave, then improvements with what is left.
    while (built < Math.min(CREW.length, 4 + wave / 2) && (await build(CREW[built]))) built += 1;
    if (wave === 3 && built < 3) throw new Error("could not build: the yard has changed");
    for (let tries = 0; tries < built; tries++) {
      const next = marks.indexOf(Math.min(...marks.slice(0, built)));
      if (marks[next] >= 4 || !(await improve(CREW[next], next))) break;
      marks[next] += 1;
    }
    // Close whatever is open, so the picture shows the machine cards.
    await press(page, "#inspect:not([hidden]) #inspect-back");
    await press(page, "#send");
    if (wave === WAVE) break;
    for (let s = 0; s < 120 && (await page.locator("#send").isDisabled()); s += 2) await page.clock.runFor(2000);
    await page.clock.runFor(30_000); // the stragglers
  }
  await page.clock.runFor(SECONDS_IN * 1000);
  if ((await number("#hud-wave")) !== WAVE) throw new Error(`stopped at wave ${await number("#hud-wave")}, not ${WAVE}`);
  return page.locator("#stage").screenshot({ type: "png" });
}

/** The glass and what grows behind it, down to the name plates on the beds. */
/** The same picture with more of the sky above it: its top row carried on upwards, to this height. */
async function moreSky(browser, picture, height) {
  const page = await browser.newPage();
  try {
    const url = await page.evaluate(async ([source, height]) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const { naturalWidth: width, naturalHeight: own } = image;
      const canvas = Object.assign(document.createElement("canvas"), { width, height: Math.round(own * height) });
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, width, 1, 0, 0, width, canvas.height - own + 1);
      context.drawImage(image, 0, canvas.height - own);
      return canvas.toDataURL("image/png");
    }, [`data:image/png;base64,${picture.toString("base64")}`, height]);
    return Buffer.from(url.split(",")[1], "base64");
  } finally {
    await page.close();
  }
}

async function glasshouse(page) {
  const { x, y, width, height } = await page.locator(".scene").boundingBox();
  const plates = await page.locator(".bed[data-planter]").first().locator("*").evaluateAll((all) =>
    Math.min(...all.filter((el) => el.textContent.trim() && !el.closest("svg")).map((el) => el.getBoundingClientRect().top)),
  );
  const clip = { x, y, width, height: Math.min(height, plates - y) };
  // A phone gets the two fullest beds, with a little room on both sides.
  const upright = { ...clip, x: x + width * 0.597 - clip.height * 0.39, width: clip.height * 0.78 };
  return { wide: await page.screenshot({ type: "png", clip }), upright: await page.screenshot({ type: "png", clip: upright }) };
}

/** Sunhouse: tend it through the first year and keep the day with the fullest glasshouse. */
async function playSunhouse(page) {
  // A first run shows its parts one by one. Say they have all been met, as a returning player has.
  await page.evaluate(() =>
    localStorage.setItem("sunhouse.intro.v5", JSON.stringify(["start", "village", "second", "year", "blight", "stove", "hedge", "gale"])),
  );
  await page.reload({ waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(1000);
  await press(page, "[data-start]");
  await press(page, "[data-coach-skip]");
  let best = { score: -1, pictures: null };
  for (let day = 1; day <= 14; day++) {
    // Two presses close together count as one, so leave a moment between them.
    for (let i = 0; i < 4; i++) {
      await page.clock.runFor(600);
      // Some choices take effect at once, others are picked first and then confirmed.
      if (await press(page, '[data-choose="0"]')) continue;
      if (!(await press(page, '[data-pick="0"]'))) break;
      await page.clock.runFor(100);
      await press(page, "[role=dialog] .primary:not(:disabled)");
    }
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
      return document.querySelector("[role=dialog]") || ripe < 2 ? -1 : growing * 2 + Math.min(ripe, 2) * 3 + document.querySelectorAll(".held").length;
    });
    if (score > best.score) best = { score, pictures: await glasshouse(page) };
    for (let i = 0; i < 4; i++) await press(page, ".bed.is-ripe");
    for (let i = 0; i < 3; i++) await press(page, ".order.can-fill");
    await press(page, ".held:not(.is-shut)");
    await page.clock.runFor(600);
    await press(page, "[data-end]");
    await page.clock.runFor(1500);
  }
  if (best.score < 8) throw new Error("the glasshouse never filled up: the game has changed");
  return best.pictures;
}

/** The scene alone: whatever lies over the canvas is hidden. `part` is the share of it to keep: left, top, width, height. */
async function scene(page, part = [0, 0, 1, 1]) {
  await page.addStyleTag({ content: "body *:not(canvas, :has(canvas)) { visibility: hidden !important }" });
  await page.clock.runFor(50);
  const box = await page.locator("canvas").first().boundingBox();
  const clip = { x: box.x + part[0] * box.width, y: box.y + part[1] * box.height, width: part[2] * box.width, height: part[3] * box.height };
  return page.screenshot({ type: "png", clip });
}

/** Koi Drift: two taps on the water, and the fish come to look. */
async function playKoiDrift(page) {
  await page.clock.runFor(4000);
  for (const [x, y] of [[215, 210], [150, 300], [215, 330]]) {
    await page.mouse.click(x, y);
    await page.clock.runFor(1100);
  }
  return scene(page);
}

/** Snow Garden: the keeper shovels where the snow is tapped. */
async function playSnowGarden(page) {
  await page.clock.runFor(3000);
  for (const x of [190, 150]) {
    await page.mouse.click(x, 400);
    await page.clock.runFor(2500);
  }
  return scene(page);
}

/** Lantern Moss: the clearing with its lost lights. */
async function playLanternMoss(page) {
  await page.clock.runFor(4000);
  // The stone, the spirit and all three lights.
  return scene(page, [0.14, 0, 0.68, 1]);
}

const SMALL = { viewport: { width: 390, height: 488 }, deviceScaleFactor: 2 };

const GAMES = {
  "koi-drift": { slug: "2026-10-31-koi-drift", small: (play) => play(playKoiDrift, SMALL) },
  "snow-garden": { slug: "2026-11-10-snow-garden", small: (play) => play(playSnowGarden, SMALL) },
  "lantern-moss": { slug: "2026-11-01-lantern-moss", small: (play) => play(playLanternMoss, DESKTOP) },
  // The yard stands up on a phone and lies down on a desktop, so it is played on both.
  switchyard: { slug: "2026-12-07-switchyard", shoot: async (play) => ({ wide: await play(playSwitchyard, DESKTOP), upright: await play(playSwitchyard, PHONE) }) },
  // A tall phone's frame is narrower than the two beds: sky on top, or it would cut the flowers.
  sunhouse: { slug: "2026-12-06-sunhouse", shoot: (play) => play(playSunhouse, DESKTOP), sky: 1.33 },
};

async function visit(browser, slug, play, device) {
  const context = await browser.newContext(device);
  const page = await context.newPage();
  try {
    await page.clock.install({ time: new Date("2026-12-21T12:00:00Z") });
    const response = await page.goto(`${BASE}/${slug}/?seed=portfolio`, { waitUntil: "load" });
    if (!response?.ok()) throw new Error(`HTTP ${response?.status()}`);
    await page.evaluate(() => document.fonts.ready);
    await page.clock.runFor(1000);
    return await play(page);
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
    const taken = (play, device) => visit(browser, game.slug, play, device);
    if (game.small) {
      const bytes = await saveWebp(browser, await game.small(taken), `${PUBLIC}games/${name}.webp`, 720, null, 0.8);
      console.log(`capture-games: ${name}: ${Math.round(bytes / 1024)} kB`);
      continue;
    }
    const { wide, upright } = await game.shoot(taken);
    const sizes = [
      await saveWebp(browser, await atNight(browser, wide), `${PUBLIC}games/${name}.webp`, 1600, null, 0.8),
      await saveWebp(browser, await moreSky(browser, await atNight(browser, upright), game.sky ?? 1), `${PUBLIC}games/${name}-phone.webp`, null, Math.round(1200 * (game.sky ?? 1)), 0.8),
    ];
    console.log(`capture-games: ${name}: ${sizes.map((bytes) => `${Math.round(bytes / 1024)} kB`).join(", ")}`);
  } catch (error) {
    console.error(`capture-games: ${name}: ${error.message}; its old pictures stay`);
    process.exitCode = 1;
  }
}
await browser.close();
