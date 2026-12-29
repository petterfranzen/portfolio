/**
 * A visitor's journey through the page, against a real build.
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
  // WebGL in software, for machines without a graphics card.
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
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
  assert.equal((await page.locator("h1").innerText()).replace(/\s+/g, " ").trim(), "Petter Franzén");
  for (const id of ["top", "flight", "dinner", "games", "experiments", "section9", "contact"]) {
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
  const allowed = [
    /^https:\/\/(flight|dinner)\.marblehouse\.tech\/$/,
    /^https:\/\/www\.linkedin\.com\/in\/petterf\/$/,
    /^https:\/\/petterfranzen\.github\.io\/ghost-in-the-machine\//,
    /^https:\/\/github\.com\/petterfranzen$/,
    /^https:\/\/github\.com\/petterfranzen\/agent-manager\/blob\/main\/docs\/DECISIONS\.md$/,
    /^https:\/\/github\.com\/petterfranzen\/(portfolio|flight-tracker|dinner-planner|ghost-in-the-machine)\/pull\/\d+$/,
  ];
  for (const href of hrefs) assert.ok(allowed.some((rule) => rule.test(href)), `unexpected link: ${href}`);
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
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const thirdParty = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (!request.url().startsWith(BASE) && !/^(data|blob):/.test(request.url())) thirdParty.push(request.url());
  });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForTimeout(3200);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  assert.deepEqual(errors, []);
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

await check("nothing in the content is pinned, and scrolling stays smooth above the scene", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    const result = await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      const sticky = [...document.querySelectorAll("main *")].filter((el) => {
        const position = getComputedStyle(el).position;
        return position === "sticky" || position === "fixed";
      }).length;
      const height = document.documentElement.scrollHeight;
      // The runner has no graphics card. The scene notices within about a second
      // and draws fewer pixels, so give it that before measuring.
      for (const start = performance.now(); performance.now() - start < 2500; ) {
        window.scrollTo(0, 40 + ((performance.now() - start) % 200));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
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
    // Generous: a shared CI runner.
    assert.ok(result.worst < 250, `${viewport.width}px: a scroll frame took ${Math.round(result.worst)}ms`);
    await context.close();
  }
});

await check("the links at the top stay on one line and inside the gutters at 320px", async () => {
  const { context, page } = await open({ viewport: { width: 320, height: 568 } });
  for (const path of ["/", "/how-this-was-built/"]) {
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    const boxes = await page.locator(".topnav a").evaluateAll((links) =>
      links.map((link) => {
        const { left, right, height } = link.getBoundingClientRect();
        return { left, right, height };
      }),
    );
    for (const { left, right, height } of boxes) {
      assert.ok(left >= 15.5 && right <= 304.5, `${path}: a link runs from ${left} to ${right}`);
      assert.ok(height >= 44 && height < 46, `${path}: a link is ${height}px tall`);
    }
  }
  await context.close();
});

const frames = (page) => page.evaluate(() => Number(document.documentElement.dataset.frames ?? 0));

/** Whether the scene draws anything within the next while. */
const draws = async (page, wait = 500) => {
  const before = await frames(page);
  await page.waitForTimeout(wait);
  return (await frames(page)) > before;
};

const show = async (page, selector) => {
  await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(400);
};

await check("the aircraft fly, stop when paused, and rest when covered or hidden", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    assert.equal(await page.locator("html.flying").count(), 1, "the scene did not start");
    assert.ok(await draws(page), "nothing moves");
    const pause = page.locator(".hero .pause");
    await pause.click();
    await page.waitForTimeout(300);
    assert.equal(await draws(page), false, "pausing does not stop it");
    assert.equal(await pause.getAttribute("aria-label"), "Play the traffic");
    await pause.click();
    assert.ok(await draws(page), "playing does not start it again");
    await page.locator("#section9 h2").evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
    await page.waitForTimeout(600);
    assert.equal(await draws(page), false, "it keeps drawing behind an opaque section");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(300);
    assert.ok(await draws(page), "it does not wake up again");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { get: () => true, configurable: true });
      Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(200);
    assert.equal(await draws(page), false, "it keeps drawing in a hidden tab");
    await context.close();
  }
});

await check("reduced motion gets a still page with everything visible", async () => {
  const { context, page } = await open({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  assert.equal(await page.locator("html.still").count(), 1);
  assert.equal(await page.locator("html.flying").count(), 0);
  assert.equal(await draws(page), false, "the scene draws");
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "animations are running");
  assert.equal(await page.locator(".pause:visible, .replay:visible").count(), 0, "a button for motion that is not there");
  assert.equal(await page.locator(".strip[data-stage]").count(), 0, "the board moves");
  for (const id of ["top", "flight", "contact"]) {
    await show(page, `#${id}`);
    const img = page.locator(`#${id} .poster img`);
    assert.ok(await img.isVisible(), `#${id} has no still picture`);
    assert.ok(await img.evaluate((el) => el.naturalWidth > 0), `the still for #${id} is missing`);
  }
  await context.close();
});

await check("without WebGL or without its flights the page shows the stills", async () => {
  for (const broken of ["webgl", "flights"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    if (broken === "webgl") await page.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null));
    else await page.route("**/flight-replay.json", (route) => route.abort());
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
    assert.equal(await page.locator("html.still:not(.flying)").count(), 1, `${broken}: no stills`);
    assert.ok(await page.locator(".hero .poster img").isVisible(), `${broken}: the opening has no picture`);
    assert.equal(await page.locator(".pause:visible").count(), 0, `${broken}: a pause button with nothing to pause`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

await check("everything is visible in print", async () => {
  for (const path of ["/", "/how-this-was-built/"]) {
    const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    const faded = await page.locator("h2, .flow li, .feature, .crew li, .rules li, .facts li, .cards li").evaluateAll(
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

await check("the page reads with JavaScript off", async () => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  const text = await page.locator("body").innerText();
  for (const phrase of [/Petter\s+Franzén/, /This is my lab/, /Flight\s+tracker/, /Dinner\s+planner/, /The crew/i, /The rules/i, /Switchyard/, /Sunhouse/]) {
    assert.match(text, phrase);
  }
  assert.ok((await page.locator(".crew li").count()) > 0, "no crew without JavaScript");
  assert.ok((await page.locator(".tile img").count()) > 0, "no screenshots without JavaScript");
  assert.ok((await page.locator(".langs li").count()) > 0, "no languages without JavaScript");
  assert.ok(await page.locator("#flight .poster img").isVisible(), "no still picture without JavaScript");
  assert.equal(await page.locator(".pause:visible, .replay:visible").count(), 0, "a dead button without JavaScript");
  await context.close();
});

await check("phone copy is at least 16px and targets are 44px", async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const result = await page.evaluate(() => {
    const px = (selector) => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    return {
      sizes: { pitch: px(".pitch"), lead: px(".lead"), rules: px(".rules li"), facts: px(".facts li"), idea: px(".feature-idea"), tile: px(".tile-title"), strip: px(".strip-title") },
      targets: { nav: box(".topnav a"), showAll: box(".more-pool summary"), button: box(".flight .button"), pause: box(".pause"), strip: box(".strip a"), more: box(".more a"), footer: box("footer a") },
    };
  });
  for (const [name, size] of Object.entries(result.sizes)) assert.ok(size >= 16, `${name} copy is ${size}px on a phone`);
  for (const [name, rect] of Object.entries(result.targets)) {
    assert.ok(rect.height >= 44, `${name} is ${Math.round(rect.height)}px tall on a phone`);
  }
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

await check("the two apps have their words and live links", async () => {
  const { context, page } = await open();
  assert.equal(await page.locator(".facts li").count(), 3);
  assert.equal(await page.locator("#flight a.button[href^='https://flight.']").count(), 1);
  assert.equal(await page.locator("#dinner a.button[href^='https://dinner.']").count(), 1);
  assert.match((await page.locator(".tonight").getAttribute("alt")) ?? "", /noodles/);
  assert.equal(await page.locator(".days li").count(), 6);
  assert.match(await page.locator("#dinner figcaption").innerText(), /example/i);
  await context.close();
});

await check("the flights are invented, and the page says so", async () => {
  const committed = readFileSync(new URL("../public/apps/flight-replay.json", import.meta.url), "utf8");
  assert.ok(committed === makeFlights(), "flight-replay.json is not what npm run make:flights writes");
  for (const [tag] of JSON.parse(committed).tracks) if (typeof tag === "string") assert.match(tag, /^SIM-\d+$/);
  const { context, page } = await open();
  assert.match(await page.locator(".hero .credit").innerText(), /Simulated traffic.*OpenStreetMap/);
  assert.match(await page.locator("#flight .credit").innerText(), /simulation, not real flights/);
  await context.close();
});

const landed = JSON.parse(readFileSync(new URL("../src/landed.generated.json", import.meta.url), "utf8"));

// The board can be left out (BOARD in vite.config.ts); then there is nothing to check.
await check("the strip board shows the reviewed pull requests, all landed once it has played", async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 } });
  const strips = page.locator(".strip");
  if (await strips.count()) {
    assert.equal(await strips.count(), landed.length);
    const text = await page.locator("#board").innerText();
    assert.match(text, /replay, not live/);
    await show(page, ".strip:nth-child(3)");
    assert.ok((await page.locator(".strip[data-stage]").count()) > 0, "the board does not play");
    await page.waitForFunction(() => !document.querySelector(".strip[data-stage]"), null, { timeout: 8000 });
    await page.locator(".replay").click();
    assert.ok((await page.locator(".strip[data-stage]").count()) > 0, "Replay does nothing");
  }
  await context.close();
});

await check("the first screen says who, and leads to both apps, LinkedIn and GitHub", async () => {
  const sizes = [[390, 844], [360, 640], [320, 568], [844, 390], [768, 1024], [1280, 800], [2560, 1440]];
  for (const [width, height] of sizes) {
    const { context, page } = await open({ viewport: { width, height } });
    const wanted = ["h1", ".topnav a[href*='linkedin.com/in/petterf']", ".topnav a[href='https://github.com/petterfranzen']"];
    // A phone on its side has room for the name and the links only.
    if (height > 400) wanted.push(".role", ".pitch", ".hero .button[href*='flight.']", ".hero .button[href*='dinner.']", ".hero .credit");
    for (const selector of wanted) {
      const bottom = await page.locator(selector).evaluate((el) => el.getBoundingClientRect().bottom);
      assert.ok(bottom <= height, `${width}x${height}: ${selector} ends at ${Math.round(bottom)}`);
    }
    for (const link of await page.locator(".topnav a[href^='#']").all()) {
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
const BUDGET = { opening: 400, page: 900, scripts: 24 };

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
  const count = Number((await page.locator("#experiments .lead").innerText()).match(/\d+/)[0]);
  assert.equal(links.length, count, "a tile is missing");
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
      ["https://www.linkedin.com/in/petterf/", "https://github.com/petterfranzen"].includes(href),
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
