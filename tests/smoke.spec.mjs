/**
 * A short journey through Section 9, against a real build.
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
  for (const id of ["top", "section9", "flight", "pool"]) {
    assert.equal(await page.locator(`#${id}`).count(), 1, `missing #${id}`);
  }
  const text = await page.locator("body").innerText();
  for (const word of [/Engineering Manager/, /Principal Engineer/, /Solutions Architect/, /Stockholm/i]) {
    assert.match(text, word);
  }
  await context.close();
});

await check("only public, ready apps are linked", async () => {
  const { context, page } = await open();
  const hrefs = await page.locator("a[href^='http']").evaluateAll((links) => links.map((link) => link.href));
  assert.ok(hrefs.some((href) => href.startsWith("https://flight.marblehouse.tech")));
  assert.ok(hrefs.some((href) => href.includes("linkedin.com/in/petterf")));
  assert.ok(hrefs.some((href) => href.startsWith("https://petterfranzen.github.io/ghost-in-the-machine/")));
  assert.ok(!hrefs.some((href) => /vim-quest|docker-monitor|localhost/i.test(href)));
  for (const href of hrefs.filter((href) => /dinner/i.test(href))) assert.equal(href, "https://dinner.marblehouse.tech/");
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
  await page.waitForTimeout(3200);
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

await check("nothing in the content is pinned, and scrolling stays smooth with the parallax on", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    const result = await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      const sticky = [...document.querySelectorAll("main *")].filter((el) => {
        const position = getComputedStyle(el).position;
        return position === "sticky" || position === "fixed";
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
    const { lines, right } = await page.evaluate(() => {
      const words = document.createRange();
      words.selectNodeContents(document.querySelector(".brand-name"));
      return { lines: words.getClientRects().length, right: document.querySelector("#theme-toggle").getBoundingClientRect().right };
    });
    assert.equal(lines, 1, `${path}: the brand wraps`);
    assert.ok(right <= 304, `${path}: the theme button ends at ${right}`);
  }
  await context.close();
});

/** The vertical offset an element's transform gives it, in px. */
const shift = (page, selector) =>
  page.locator(selector).first().evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);

await check("the hero's layers and the backdrop move at different rates on scroll", async () => {
  for (const path of ["/", "/how-this-was-built/"]) {
    const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
    await page.waitForFunction(() => window.scrollY > 350);
    await page.waitForTimeout(150);
    const sun = await shift(page, ".sun");
    const far = await shift(page, ".far");
    const near = await shift(page, ".near");
    assert.ok(sun > far && far > near && near > 0, `${path}: sun ${sun}, far ${far}, near ${near}`);
    const depths = [await shift(page, ".depth-2"), await shift(page, ".trail")];
    assert.ok(depths[0] < 0 && depths[1] < depths[0], `${path}: backdrop ${depths}`);
    await context.close();
  }
});

await check("reduced motion gets a still page with everything visible", async () => {
  const { context, page } = await open({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
  await page.waitForTimeout(150);
  for (const selector of [".sun", ".far", ".near", ".trail"]) {
    assert.equal(await shift(page, selector), 0, `${selector} moves`);
  }
  const running = await page.evaluate(() => document.getAnimations().length);
  assert.equal(running, 0, `${running} animations are running`);
  const faded = await page.locator(".section-head, .flow li, .feature, .crew li").evaluateAll(
    (els) => els.filter((el) => getComputedStyle(el).opacity !== "1").length,
  );
  assert.equal(faded, 0, "content is hidden");
  await context.close();
});

await check("content that slides in is fully visible once it is on screen", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    for (const selector of [".section-head", ".flow li", ".crew li", ".rules li", ".facts li", ".feature"]) {
      const last = page.locator(selector).last();
      await last.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(100);
      const opacity = Number(await last.evaluate((el) => getComputedStyle(el).opacity));
      assert.ok(opacity > 0.99, `${viewport.width}px: ${selector} is at ${opacity}`);
    }
    await context.close();
  }
});

await check("everything is visible in print", async () => {
  for (const path of ["/", "/how-this-was-built/"]) {
    const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    const faded = await page.locator(".section-head, .flow li, .feature, .crew li, .rules li, .facts li, .cards li").evaluateAll(
      (els) => els.filter((el) => getComputedStyle(el).opacity !== "1").length,
    );
    assert.equal(faded, 0, `${path}: content is faded out`);
    assert.equal(await page.locator(".skip-link").isVisible(), false, `${path}: the skip link prints`);
    if (path === "/") {
      for (const format of ["A4", "Letter"]) {
        const pdf = (await page.pdf({ format })).toString("latin1");
        assert.equal(pdf.match(/\/Type\s*\/Page\b/g)?.length, 1, `the summary no longer fits one ${format} sheet`);
      }
    }
    await context.close();
  }
});

await check("the sun fits on a phone", async () => {
  for (const path of ["/", "/how-this-was-built/"]) {
    for (const width of [320, 390]) {
      const { context, page } = await open({ viewport: { width, height: 844 } });
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const right = await page.locator(".sun span").evaluate((el) => el.getBoundingClientRect().right);
      assert.ok(right <= width, `${path} at ${width}px: the sun ends at ${right}`);
      await context.close();
    }
  }
});

await check("the hero's words are clear of the sun and the aircraft at every size", async () => {
  const sizes = [
    [320, 568], [390, 844], [640, 360], [760, 1024], [768, 1024], [844, 390], [900, 700], [1024, 600], [1024, 768],
    [1179, 800], [1180, 600], [1180, 820], [1280, 800], [1440, 900], [1799, 1000], [1800, 1000], [1920, 1080], [2560, 1440],
  ];
  const { context, page } = await open();
  for (const path of ["/", "/how-this-was-built/"]) {
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const touching = await page.evaluate(() => {
        // The words themselves, not the boxes they sit in.
        const words = [];
        const walker = document.createTreeWalker(document.querySelector(".hero"), NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!node.data.trim() || node.parentElement.closest(".scene")) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const box of range.getClientRects()) words.push([node.data.trim(), box]);
        }
        const sun = document.querySelector(".sun span").getBoundingClientRect();
        // Aircraft cross the whole window, so only their height matters.
        const lanes = [...document.querySelectorAll(".sky-lane")].map((el) => el.getBoundingClientRect()).filter((box) => box.height);
        const over = (a, b) => a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left;
        return words
          .filter(([, box]) => over(box, sun) || lanes.some((lane) => box.top < lane.bottom && box.bottom > lane.top))
          .map(([text]) => text);
      });
      assert.deepEqual(touching, [], `${path} at ${width}x${height}`);
    }
  }
  await context.close();
});

await check("the page reads with JavaScript off", async () => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  const text = await page.locator("body").innerText();
  for (const phrase of [/Petter Franzén/, /This is my lab/, /Flight Tracker/, /The crew/i, /The rules/i, /Switchyard/, /Sunhouse/]) {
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
      sizes: { pitch: px(".pitch"), lead: px(".lead"), rules: px(".rules li"), facts: px(".facts li"), idea: px(".feature-idea"), tile: px(".tile-title") },
      targets: { brand: box(".brand"), theme: box("#theme-toggle"), showAll: box(".more-pool summary"), button: box(".flight .button"), linkedin: box(".toplink"), pause: box(".replay-bar"), way: box(".hero-stats a") },
    };
  });
  for (const [name, size] of Object.entries(result.sizes)) assert.ok(size >= 16, `${name} copy is ${size}px on a phone`);
  for (const [name, rect] of Object.entries(result.targets)) {
    assert.ok(rect.height >= 44, `${name} is ${Math.round(rect.height)}px tall on a phone`);
  }
  await context.close();
});

await check("the theme switch flips the document theme", async () => {
  const { context, page } = await open();
  const before = await page.locator("html").getAttribute("data-theme");
  await page.locator("#theme-toggle").click();
  await page.waitForTimeout(600);
  const after = await page.locator("html").getAttribute("data-theme");
  assert.notEqual(after, before);
  assert.ok(["light", "dark"].includes(after));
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

await check("Section 9 shows the loop, a crew baked from the roster and the rules", async () => {
  const { context, page } = await open();
  assert.equal(await page.locator(".flow li").count(), 5);
  const crew = await page.locator(".crew-name").allInnerTexts();
  assert.deepEqual(crew, ["Batou", "Togusa", "Tachikoma", "Ishikawa"]);
  assert.match(await page.locator("#s9-title").innerText(), /four agents/);
  assert.ok((await page.locator(".rules li").count()) >= 3);
  await context.close();
});

await check("the Flight Tracker section has its picture, facts and live link", async () => {
  const { context, page } = await open();
  const img = page.locator(".flight-shot img").first();
  assert.match((await img.getAttribute("alt")) ?? "", /Flight Tracker/);
  assert.equal(await page.locator(".facts li").count(), 3);
  assert.equal(await page.locator(".flight a.button[href^='https://flight.']").count(), 1);
  assert.equal(await page.locator(".flight a.button[href^='https://dinner.']").count(), 1);
  await context.close();
});

/** Whether the canvas over the map has anything on it, and a fingerprint of what. */
const drawing = (page) =>
  page.locator(".flight-shot canvas").evaluate((canvas) => {
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) sum = (sum * 31 + i) % 1e9;
    return sum;
  });

const toMap = async (page) => {
  await page.locator(".flight-shot").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.locator(".replay-bar button").waitFor({ state: "visible" });
};

await check("the flights over the map are invented, and say so", async () => {
  const { replay, still } = makeFlights();
  const committed = (file) => readFileSync(new URL(`../public/apps/${file}`, import.meta.url), "utf8");
  assert.ok(committed("flight-replay.json") === replay, "flight-replay.json is not what npm run make:flights writes");
  assert.ok(committed("flight-still.svg") === still, "flight-still.svg is not what npm run make:flights writes");
  const tags = JSON.parse(replay).tracks.map(([tag]) => tag).filter((tag) => typeof tag === "string");
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  for (const tag of [...tags, ...(await page.locator(".flyer i").allInnerTexts())]) assert.match(tag, /^SIM-\d+$/);
  assert.match(await page.locator(".flight figcaption").innerText(), /simulation.*not real traffic/i);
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
  await page.locator(".flight-shot").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(500);
  assert.equal(await page.locator(".still").evaluate((el) => el.naturalWidth > 0 && getComputedStyle(el).visibility), "visible");
  assert.equal(await page.locator(".replay-bar button").isVisible(), false);
  assert.deepEqual(errors, []);
  await context.close();
});

await check("the first screen says who, how to reach him, and where to go", async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }, { width: 2560, height: 1440 }]) {
    const { context, page } = await open({ viewport });
    for (const selector of ["h1", ".titles", ".hero .button[href*='linkedin.com/in/petterf']", ".hero-stats li:last-child"]) {
      const bottom = await page.locator(selector).evaluate((el) => el.getBoundingClientRect().bottom);
      assert.ok(bottom <= viewport.height, `${viewport.width}px: ${selector} is below the first screen`);
    }
    for (const link of await page.locator(".hero-stats a").all()) {
      const target = await link.getAttribute("href");
      assert.equal(await page.locator(`section${target}`).count(), 1, `${target} leads nowhere`);
    }
    await context.close();
  }
});

/**
 * What a visit may weigh, in kB as stored in dist/. HTML, CSS, JavaScript, JSON
 * and SVG are uncompressed here; the network sends about a third of that.
 */
const BUDGET = { opening: 180, page: 520, scripts: 8 };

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
  const links = await page.locator(".feature a, .tile a").evaluateAll((anchors) =>
    anchors.map((a) => ({ href: a.href, target: a.target, rel: a.rel, img: a.querySelector("img")?.getAttribute("src") ?? null })),
  );
  const count = Number((await page.locator("#all-title .count").innerText()).replace(/\D/g, ""));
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
  assert.equal((await page.locator("h1").innerText()).trim(), "How this was built");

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
      href.startsWith("https://www.linkedin.com/in/petterf/"),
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

await check("the theme is shared between the two pages", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/how-this-was-built/`, { waitUntil: "networkidle" });
  const toggle = page.locator("#theme-toggle");
  await toggle.click();
  // The swap runs inside a view transition, so it lands a frame or two after
  // the click: wait for the choice to be saved before reading it.
  await page.waitForFunction(() => localStorage.getItem("theme") === document.documentElement.dataset.theme);
  const chosen = await page.locator("html").getAttribute("data-theme");
  assert.ok(["light", "dark"].includes(chosen), `the new page set theme "${chosen}"`);
  await page.goto(BASE, { waitUntil: "networkidle" });
  assert.equal(await page.locator("html").getAttribute("data-theme"), chosen, "the choice did not carry to the portfolio");
  await context.close();
});


await check("both pages apply a saved dark theme before first paint", async () => {
  // Under the served CSP (tests/serve-dist.mjs in CI) a blocked boot script
  // leaves the page in the default theme and logs a violation.
  const context = await browser.newContext({ colorScheme: "light" });
  await context.addInitScript(() => localStorage.setItem("theme", "dark"));
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  for (const path of ["/", "/how-this-was-built/"]) {
    await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    assert.equal(theme, "dark", `${path} did not apply the saved theme`);
  }
  assert.deepEqual(errors, [], "a script was blocked or threw");
  await context.close();
});

await browser.close();

if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("\nall checks passed");
}
