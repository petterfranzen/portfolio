/**
 * A short journey down the page, against a real build.
 *
 * Not a unit test: what matters is what a visitor gets — the sections, the
 * right public links and no personal contact details, no errors, no sideways
 * scroll on the narrow screens, smooth scrolling, and a page that still reads
 * with JavaScript off.
 *
 *   npm run build && npm run preview
 *   PORTFOLIO_URL=http://localhost:4173 node tests/smoke.spec.mjs
 *
 * CI serves dist/ with tests/serve-dist.mjs instead, so the suite also runs
 * under the CSP and the other headers nginx sends.
 */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeFlights } from "../scripts/make-flights.mjs";

const BASE = process.env.PORTFOLIO_URL ?? "http://localhost:4173";
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    console.log(`  ok   ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${error.message}`);
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

async function open(options = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (!message.location().url.startsWith(BASE)) return;
    errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
  return { context, page, errors };
}

await check("the page renders its sections and the name", async () => {
  const { context, page } = await open();
  assert.match(await page.title(), /Petter Franzén/);
  assert.equal((await page.locator("h1").innerText()).trim(), "Petter Franzén");
  for (const id of ["top", "flight", "agents", "games", "experiments"]) {
    assert.equal(await page.locator(`#${id}`).count(), 1, `missing #${id}`);
  }
  const text = await page.locator("body").innerText();
  for (const word of [/Engineering Manager/, /Principal Engineer/, /Solutions Architect/, /Stockholm/i]) {
    assert.match(text, word);
  }
  await context.close();
});

/** Every public repository the page may link to. Anything else fails. */
const REPOS = ["agent-manager", "dinner-planner", "flight-tracker", "ghost-in-the-machine", "portfolio"];

await check("GitHub is unmissable, and only public repositories are linked", async () => {
  const { context, page } = await open();
  const hrefs = await page.locator("a[href^='http']").evaluateAll((links) => links.map((link) => link.href));
  for (const host of ["https://flight.marblehouse.tech", "https://dinner.marblehouse.tech", "https://petterfranzen.github.io/ghost-in-the-machine/"]) {
    assert.ok(hrefs.some((href) => href.startsWith(host)), `no link to ${host}`);
  }
  for (const href of hrefs.filter((href) => href.startsWith("https://github.com"))) {
    const [, owner, repo] = new URL(href).pathname.split("/");
    assert.equal(owner, "petterfranzen", href);
    assert.ok(!repo || REPOS.includes(repo), `${href} is not on the list of public repositories`);
  }
  const profile = "a[href='https://github.com/petterfranzen']";
  for (const place of [".topbar", ".hero", ".ends"]) assert.equal(await page.locator(`${place} ${profile}`).count(), 1, `no GitHub link in ${place}`);
  // "Source" beside "Open" or "Play", for every project.
  for (const project of [".land-head", ".feature-switchyard", ".feature-sunhouse", ".bench"]) {
    assert.deepEqual(await page.locator(`${project} .ways a`).evaluateAll((links) => links.map((a) => a.firstChild.data.trim())), [
      project.startsWith(".feature") ? "Play" : "Open",
      "Source",
    ]);
  }
  assert.equal(await page.locator(".house-ways a[href='https://github.com/petterfranzen/agent-manager']").count(), 1);
  await context.close();
});

await check("no email, phone or company names are published", async () => {
  const { context, page } = await open();
  const text = await page.locator("body").innerText();
  assert.ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(text), "an email address is on the page");
  const withoutDates = text.replace(/\d{4}-\d{2}-\d{2}/g, "");
  assert.ok(!/(?:\+?\d[\d\s().-]{7,}\d)/.test(withoutDates), "a phone number is on the page");
  for (const name of ["Google", "Amazon", "Spotify", "Klarna", "Ericsson", "Microsoft", "Apple", "Meta"]) {
    assert.ok(!new RegExp(`\\b${name}\\b`, "i").test(text), `a company name is on the page: ${name}`);
  }
  await context.close();
});

await check("nothing throws, and no request leaves the page", async () => {
  const { context, page, errors } = await open();
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(900);
  assert.deepEqual(errors, []);
  const thirdParty = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(BASE) && !url.startsWith("data:")) thirdParty.push(url);
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  assert.deepEqual(thirdParty, []);
  await context.close();
});

await check("no sideways scroll at 1280, 390, 360 and 320", async () => {
  for (const width of [1280, 390, 360, 320]) {
    const { context, page } = await open({ viewport: { width, height: 800 } });
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      window.scrollTo(600, 0);
      const moved = window.scrollX;
      window.scrollTo(0, 0);
      return {
        scroll: doc.scrollWidth,
        body: document.body.scrollWidth,
        client: doc.clientWidth,
        moved,
      };
    });
    assert.ok(
      overflow.scroll <= overflow.client + 1,
      `${width}px: document scrolls sideways (${overflow.scroll} > ${overflow.client})`,
    );
    assert.ok(
      overflow.body <= overflow.client + 1,
      `${width}px: body scrolls sideways (${overflow.body} > ${overflow.client})`,
    );
    assert.equal(overflow.moved, 0, `${width}px: the page can be panned sideways`);
    await context.close();
  }
});

await check("only the scenery is pinned, and scrolling stays smooth with the parallax on", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    const result = await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      const sticky = [...document.querySelectorAll("main *")].filter((el) => {
        const position = getComputedStyle(el).position;
        return (position === "sticky" || position === "fixed") && !el.matches(".stage[aria-hidden='true']");
      }).length;
      const height = document.documentElement.scrollHeight;
      let last = performance.now();
      let worst = 0;
      for (let y = 0; y < height; y += 40) {
        window.scrollTo(0, y);
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const now = performance.now();
        worst = Math.max(worst, now - last);
        last = now;
      }
      return { sticky, worst };
    });
    assert.equal(result.sticky, 0, `${viewport.width}px: something in main is pinned`);
    // Generous for a shared CI runner; the old pinned strips ran to several hundred ms.
    assert.ok(result.worst < 150, `${viewport.width}px: a scroll frame took ${Math.round(result.worst)}ms`);
    await context.close();
  }
});

await check("the top bar stays on one line and inside the gutters at 320px", async () => {
  const { context, page } = await open({ viewport: { width: 320, height: 568 } });
  for (const path of ["/", "/how-this-was-built/"]) {
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    const { lines, right, overlap } = await page.evaluate(() => {
      const words = document.createRange();
      words.selectNodeContents(document.querySelector(".brand-name"));
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      return { lines: words.getClientRects().length, right: box(".toplink-main").right, overlap: box(".brand").right > box(".toplink").left };
    });
    assert.equal(lines, 1, `${path}: the brand wraps`);
    assert.equal(overlap, false, `${path}: the brand runs into the links`);
    assert.ok(right <= 312, `${path}: the GitHub button ends at ${right}`);
  }
  await context.close();
});

const matrix = (page, selector) =>
  page.locator(selector).first().evaluate((el) => {
    const { a, f } = new DOMMatrix(getComputedStyle(el).transform);
    return { scale: a, y: f };
  });

await check("scrolling flies through the letters, each plate and the sky at its own rate", async () => {
  for (const [viewport, kind] of [[{ width: 1280, height: 800 }, "wide"], [{ width: 390, height: 844 }, "tall"]]) {
    const { context, page } = await open({ viewport });
    const at = async (y) => {
      await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
      await page.waitForTimeout(150);
      const [front, back, sky] = await Promise.all([`.${kind}.plate-front`, `.${kind}.plate-back`, ".far-sky"].map((s) => matrix(page, s)));
      return { front: front.scale, back: back.scale, sky: sky.scale };
    };
    const start = await at(0);
    assert.equal(start.front, 1, "the letters do not start at rest");
    const later = await at(viewport.height * 0.6);
    assert.ok(later.front > later.back && later.back > 1.5, `the plates are at ${JSON.stringify(later)}`);
    assert.ok(later.sky < start.sky, "the sky does not open up");
    await at(viewport.height * 1.3);
    assert.equal(await page.locator(`.${kind}.plate-front`).evaluate((el) => getComputedStyle(el).opacity), "0", "the plate is still in the way");
    await context.close();
  }
});

await check("browsers without scroll-driven animations get the same flight from the script", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // Take the feature away: from the stylesheet, and from CSS.supports.
  await context.route("**/*.css", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/(animation|view)-(timeline|range)/g, "x-$1-$2") });
  });
  await context.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...query) => !String(query[0]).includes("timeline") && supports(...query);
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  assert.equal((await matrix(page, ".wide.plate-front")).scale, 1);
  await page.evaluate(() => window.scrollTo({ top: 480, behavior: "instant" }));
  await page.waitForTimeout(200);
  assert.ok((await matrix(page, ".wide.plate-front")).scale > 1.5, "the letters stay put");
  await context.close();
});

await check("reduced motion gets a still page with everything visible", async () => {
  const { context, page } = await open({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "something is still animated");
  for (const selector of [".wide.plate-front", ".far-sky", ".skyline-far"]) {
    assert.equal(await page.locator(selector).evaluate((el) => getComputedStyle(el).transform), "none", `${selector} moves`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  // The sky really shows through the letters: some of the first screen is ember, not ink.
  const lit = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: 128, height: 80 });
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, 128, 80);
    const { data } = context.getImageData(0, 0, 128, 80);
    let warm = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 120 && data[i + 2] < 120) warm++;
    return warm / (data.length / 4);
  }, (await page.screenshot()).toString("base64"));
  assert.ok(lit > 0.15, `only ${Math.round(lit * 100)}% of the first screen is sky`);
  assert.equal(await page.locator(".stage").first().evaluate((el) => getComputedStyle(el).position), "absolute");
  await context.close();
});

await check("words are never faded out once the page has them on screen", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    for (const selector of ["h2", ".statement", ".facts li", ".floor", ".feature-words", ".bench", ".tile", ".merged li"]) {
      const last = page.locator(selector).last();
      await last.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(60);
      const opacity = await last.evaluate((el) => {
        let product = 1;
        for (let node = el; node instanceof Element; node = node.parentElement) product *= Number(getComputedStyle(node).opacity);
        return product;
      });
      assert.equal(opacity, 1, `${viewport.width}px: ${selector} is at ${opacity}`);
    }
    await context.close();
  }
});

await check("a link in the menu lands on the words, clear of the bar and the clouds", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    for (const id of ["flight", "agents", "games", "experiments"]) {
      await page.goto(`${BASE}/#${id}`);
      await page.evaluate(() => (document.documentElement.style.scrollBehavior = "auto"));
      await page.evaluate((hash) => document.getElementById(hash).scrollIntoView(), id);
      await page.waitForTimeout(100);
      const heading = page.locator(`#${id}`).locator("xpath=self::h2|.//h2").first();
      const { top, bottom } = await heading.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom };
      });
      assert.ok(top >= 60 && bottom <= viewport.height, `${viewport.width}px: #${id} rests with its heading at ${top}-${bottom}`);
    }
    await context.close();
  }
});

await check("everything is visible in print", async () => {
  for (const path of ["/", "/how-this-was-built/"]) {
    const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("h1").isVisible(), true, `${path}: the name does not print`);
    assert.equal(await page.locator(".skip-link").isVisible(), false, `${path}: the skip link prints`);
    if (path === "/") {
      const pdf = (await page.pdf({ format: "A4" })).toString("latin1");
      assert.equal(pdf.match(/\/Type\s*\/Page\b/g)?.length, 1, "the summary no longer fits one sheet");
    }
    await context.close();
  }
});

await check("the letters fill the window and leave room for the words at every size", async () => {
  const sizes = [
    [320, 568], [360, 740], [390, 844], [640, 360], [760, 1024], [844, 390], [900, 700], [1024, 600], [1024, 768],
    [1180, 600], [1280, 800], [1440, 900], [1700, 1270], [1920, 1080], [2560, 1440],
  ];
  const { context, page } = await open();
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(50);
    const { letters, words, ways } = await page.evaluate(() => {
      const box = (el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return { left, right, top, bottom };
      };
      const plate = [...document.querySelectorAll(".plate-front svg")].find((el) => el.getBoundingClientRect().width);
      return { letters: box(plate), words: box(document.querySelector(".hero-words")), ways: box(document.querySelector(".hero .ways")) };
    });
    const where = `${width}x${height}: ${JSON.stringify({ letters, words, ways })}`;
    assert.ok(letters.left >= 0 && letters.right <= width, `the name is cut off at ${where}`);
    assert.ok(letters.top >= 56 && letters.bottom <= Math.min(words.top, ways.top), `the words run into the name at ${where}`);
    assert.ok(letters.right - letters.left > width * 0.42, `the name is timid at ${where}`);
    assert.ok(Math.max(words.bottom, ways.bottom) <= height, `the first screen does not hold it all at ${where}`);
  }
  await context.close();
});

await check("the page reads with JavaScript off", async () => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  const text = await page.locator("body").innerText();
  for (const phrase of [/Petter Franzén/, /I run AI agents/, /Flight\s+Tracker/, /Ishikawa/, /Sets the rules/, /Switchyard/, /Sunhouse/, /Dinner planner/, /Latest merged/]) {
    assert.match(text, phrase);
  }
  assert.ok((await page.locator(".crew li").count()) > 0, "no crew without JavaScript");
  assert.ok((await page.locator(".tile img").count()) > 0, "no screenshots without JavaScript");
  assert.ok((await page.locator(".langs li").count()) > 0, "no languages without JavaScript");
  await context.close();
});

await check("phone copy is at least 16px and targets are 44px", async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const result = await page.evaluate(() => {
    const px = (selector) => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    return {
      sizes: { pitch: px(".pitch"), titles: px(".titles"), lead: px(".lead"), rules: px(".rules li"), floor: px(".floor-line"), facts: px(".facts li"), idea: px(".feature-idea"), tile: px(".tile-title") },
      targets: { brand: box(".brand"), github: box(".toplink-main"), linkedin: box(".toplink"), showAll: box(".more-pool summary"), button: box(".land .button"), pause: box(".replay-bar button"), merged: box(".merged a") },
    };
  });
  for (const [name, size] of Object.entries(result.sizes)) assert.ok(size >= 16, `${name} copy is ${size}px on a phone`);
  for (const [name, rect] of Object.entries(result.targets)) {
    assert.ok(rect.height >= 44, `${name} is ${Math.round(rect.height)}px tall on a phone`);
  }
  await context.close();
});

await check("dark for everyone: the scene has one light", async () => {
  const { context, page } = await open({ colorScheme: "light" });
  const { ground, scheme } = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return { ground: style.backgroundColor, scheme: style.colorScheme };
  });
  assert.equal(ground, "rgb(5, 7, 10)");
  assert.equal(scheme, "dark");
  await context.close();
});

await check("keyboard only: the skip link reaches the content", async () => {
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  await page.keyboard.press("Tab");
  const cls = await page.evaluate(() => document.activeElement?.className ?? "");
  assert.match(cls, /skip-link/, `the first Tab landed on "${cls}", not the skip link`);
  const box = await page.locator(".skip-link").boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, "the skip link is not visible while focused");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash === "#main", null, { timeout: 4000 });
  await context.close();
});

await check("the tab key walks every link in order, and each one shows on screen", async () => {
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  await page.evaluate(() => (document.documentElement.style.scrollBehavior = "auto"));
  const total = await page.evaluate(() => [...document.querySelectorAll("a[href], button, summary")].filter((el) => el.checkVisibility()).length);
  let last = -1;
  for (let i = 0; i < total; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const el = document.activeElement;
      const { top, bottom, left, right } = el.getBoundingClientRect();
      const all = [...document.querySelectorAll("a[href], button, summary")].filter((node) => node.checkVisibility());
      return { order: all.indexOf(el), seen: bottom > 0 && top < innerHeight && right > 0 && left < innerWidth, name: el.textContent.trim().slice(0, 30) };
    });
    assert.ok(at.order > last, `focus went from ${last} to ${at.order} (${at.name})`);
    assert.ok(at.seen, `"${at.name}" takes focus off screen`);
    last = at.order;
  }
  await context.close();
});

await check("the house has a floor per agent, the loop and the rules", async () => {
  const { context, page } = await open();
  assert.equal(await page.locator(".flow li").count(), 5);
  assert.deepEqual(await page.locator(".crew-name").allInnerTexts(), ["Ishikawa", "Batou", "Tachikoma", "Togusa"]);
  assert.match(await page.locator("#agents-title").innerText(), /four agents/);
  assert.ok((await page.locator(".rules li").count()) >= 3);
  await context.close();
});

await check("the Flight Tracker act has its facts and live link", async () => {
  const { context, page } = await open();
  assert.equal(await page.locator(".facts li").count(), 3);
  assert.equal(await page.locator(".land a.button-main[href^='https://flight.']").count(), 1);
  await context.close();
});

/** Whether the canvas over the map has anything on it, and a fingerprint of what. */
const drawing = (page) =>
  page.locator(".flight-shot canvas").evaluate((canvas) => {
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum = (sum * 31 + data[i] + data[i + 1]) % 1e9;
    return sum;
  });

const toMap = async (page) => {
  await page.locator(".facts li").nth(1).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.locator(".replay-bar button").waitFor({ state: "visible" });
};

await check("the flights over the map are invented, and say so", async () => {
  const { replay, still } = makeFlights();
  const committed = (file) => readFileSync(new URL(`../public/apps/${file}`, import.meta.url), "utf8");
  assert.ok(committed("flight-replay.json") === replay, "flight-replay.json is not what npm run make:flights writes");
  assert.ok(committed("flight-still.svg") === still, "flight-still.svg is not what npm run make:flights writes");
  const tags = JSON.parse(replay).tracks.map(([tag]) => tag).filter((tag) => typeof tag === "string");
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  for (const tag of tags) assert.match(tag, /^SIM-\d+$/);
  assert.match(await page.locator(".credit").innerText(), /simulation.*not real traffic/i);
  await context.close();
});

await check("the flight replay moves, stops when paused, and rests out of view", async () => {
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  await toMap(page);
  await page.waitForFunction(() => document.querySelector(".flight-shot").dataset.replaying);
  await page.waitForTimeout(300);
  const first = await drawing(page);
  assert.notEqual(first, 0, "nothing is drawn");
  await page.waitForTimeout(500);
  assert.notEqual(await drawing(page), first, "the aircraft do not move");
  await page.locator(".replay-bar button").click();
  await page.waitForTimeout(100);
  const paused = await drawing(page);
  await page.waitForTimeout(400);
  assert.equal(await drawing(page), paused, "pausing does not stop it");
  assert.equal(await page.locator(".replay-bar button").getAttribute("aria-label"), "Play the simulation");
  await page.locator(".replay-bar button").click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(200);
  const away = await drawing(page);
  await page.waitForTimeout(400);
  assert.equal(await drawing(page), away, "it keeps drawing out of view");
  await context.close();
});

await check("the flight replay waits for a press under reduced motion", async () => {
  const { context, page } = await open({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  await toMap(page);
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".flight-shot").getAttribute("data-replaying"), null, "it started by itself");
  assert.equal(await page.locator(".still").evaluate((el) => getComputedStyle(el).visibility), "visible");
  await page.locator(".replay-bar button").click();
  await page.waitForFunction(() => document.querySelector(".flight-shot").dataset.replaying);
  await context.close();
});

await check("without its flights the map keeps the still picture", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/flight-replay.json", (route) => route.abort());
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator(".facts li").nth(1).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(500);
  assert.equal(await page.locator(".still").evaluate((el) => el.naturalWidth > 0 && getComputedStyle(el).visibility), "visible");
  assert.equal(await page.locator(".replay-bar button").isVisible(), false);
  assert.deepEqual(errors, []);
  await context.close();
});

await check("the first screen says who, what, and where to click, without waiting", async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }, { width: 2560, height: 1440 }]) {
    const { context, page } = await open({ viewport });
    for (const selector of [".pitch", ".titles", ".hero .button[href*='linkedin.com/in/petterf']", ".hero .button[href='https://github.com/petterfranzen']"]) {
      const { bottom, opacity } = await page.locator(selector).evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, opacity: getComputedStyle(el.closest(".hero")).opacity }));
      assert.ok(bottom <= viewport.height, `${viewport.width}px: ${selector} is below the first screen`);
      assert.equal(opacity, "1");
    }
    await context.close();
  }
});

/**
 * What a visit may weigh, in kB as stored in dist/. HTML, CSS, JavaScript, JSON
 * and SVG are uncompressed here; the network sends about a third of that.
 */
const BUDGET = { opening: 400, page: 1350, scripts: 8 };

await check(`the page stays within its weight budget (${BUDGET.opening} kB to open, ${BUDGET.page} kB in all)`, async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const sizes = [];
    page.on("response", (response) => sizes.push(response.body().then((body) => [response.url(), body.length / 1024], () => ["", 0])));
    const weigh = async (only = /./) =>
      (await Promise.all(sizes)).filter(([url]) => only.test(url)).reduce((sum, [, size]) => sum + size, 0);
    await page.goto(BASE, { waitUntil: "networkidle" });
    const opening = await weigh();
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 300) {
        window.scrollTo({ top: y, behavior: "instant" });
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    });
    await page.waitForLoadState("networkidle");
    const [whole, scripts] = [await weigh(), await weigh(/\.js$/)];
    console.log(`       ${viewport.width}px: ${opening.toFixed(0)} kB to open, ${whole.toFixed(0)} kB in all, ${scripts.toFixed(1)} kB of scripts`);
    assert.ok(opening <= BUDGET.opening, `${viewport.width}px: opening weighs ${opening.toFixed(0)} kB`);
    assert.ok(whole <= BUDGET.page, `${viewport.width}px: the page weighs ${whole.toFixed(0)} kB`);
    assert.ok(scripts <= BUDGET.scripts, `${viewport.width}px: scripts weigh ${scripts.toFixed(1)} kB`);
    await context.close();
  }
});

await check("a shared link has a title, a line and a picture that exists", async () => {
  const { context, page } = await open();
  const meta = (property) => page.locator(`meta[property="${property}"]`).getAttribute("content");
  assert.match(await meta("og:title"), /Petter Franzén/);
  assert.ok((await meta("og:description")).length > 20);
  const image = new URL(await meta("og:image"));
  assert.equal(image.protocol, "https:");
  const response = await page.request.get(new URL(image.pathname, BASE).href);
  assert.match(response.headers()["content-type"], /^image\//, "the preview picture is missing");
  await context.close();
});

const PAGES_NIGHT = /^https:\/\/petterfranzen\.github\.io\/ghost-in-the-machine\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/$/;

await check("the featured projects and every pool tile link to their apps", async () => {
  const { context, page } = await open();
  const featured = await page.locator(".feature-title").allInnerTexts();
  assert.deepEqual(featured, ["Switchyard", "Sunhouse"]);
  await page.locator(".more-pool summary").click();
  const links = await page.locator(".feature .button-main, .tile a").evaluateAll((anchors) =>
    anchors.map((a) => ({ href: a.href, target: a.target, rel: a.rel, img: a.querySelector("img")?.getAttribute("src") ?? null })),
  );
  const count = Number((await page.locator(".more-pool .when-closed").textContent()).replace(/\D/g, ""));
  assert.equal(links.length, count + featured.length, "a tile is missing");
  for (const link of links) {
    assert.match(link.href, PAGES_NIGHT, `${link.href} is not a Pages app`);
    assert.equal(link.target, "_blank");
    assert.match(link.rel, /\bnoopener\b/);
  }
  const shots = links.filter((link) => link.img);
  assert.ok(shots.length > links.length / 2, "most tiles have no screenshot");
  for (const { img } of shots.slice(0, 5)) {
    assert.match(img, /^\/(nights|games)\/[\w-]+\.webp$/);
    const response = await page.request.get(new URL(img, BASE).href);
    assert.equal(response.status(), 200, `${img} is ${response.status()}`);
  }
  await context.close();
});

await check("the footer links to a working How this was built page", async () => {
  const { context, page } = await open();
  const link = page.locator("footer a[href='/how-this-was-built/']");
  assert.equal(await link.count(), 1, "the footer does not link to /how-this-was-built/");
  const text = await link.innerText();
  assert.match(text, /How this was built/);
  const footer = await page.locator("footer").evaluate((el) => el.tagName.toLowerCase());
  assert.equal(footer, "footer");
  await context.close();
});

await check("the How this was built page reads and stays public-safe", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (!message.location().url.startsWith(BASE)) return;
    errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto(`${BASE}/how-this-was-built/`, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200);
  assert.match(await page.title(), /How this was built/);
  assert.equal((await page.locator("h1").innerText()).replace(/\s+/g, " ").trim(), "How this was built");

  const words = (await page.locator("main").innerText()).split(/\s+/).filter(Boolean).length;
  assert.ok(words >= 400 && words <= 600, `the page runs to ${words} words, outside 400-600`);

  const text = await page.locator("body").innerText();
  assert.ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(text), "an email address is on the page");
  assert.ok(!/\b\d{1,3}(?:\.\d{1,3}){3}\b/.test(text), "an IP address is on the page");
  assert.ok(!/\b(?:sk-|ghp_|gho_|github_pat_|Bearer )/i.test(text), "something token-shaped is on the page");
  for (const name of ["Google", "Amazon", "Spotify", "Klarna", "Ericsson", "Microsoft", "Apple", "Meta"]) {
    assert.ok(!new RegExp(`\\b${name}\\b`, "i").test(text), `a company name is on the page: ${name}`);
  }

  const external = await page
    .locator("a[href^='http']")
    .evaluateAll((links) => links.map((link) => link.href));
  for (const href of external) {
    assert.ok(
      href.startsWith("https://www.linkedin.com/in/petterf/") || REPOS.concat("").some((repo) => href === `https://github.com/petterfranzen${repo && `/${repo}`}`),
      `the page links out to ${href}, which is not on the allowed list`,
    );
  }

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  assert.ok(overflow.scroll <= overflow.client + 1, `the page scrolls sideways (${overflow.scroll} > ${overflow.client})`);
  assert.deepEqual(errors, []);
  await context.close();
});

await browser.close();

if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("\nall checks passed");
}
