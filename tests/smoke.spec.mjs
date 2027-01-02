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
import { HOUSES, wholeParts } from "../scripts/lib/dinner-house.mjs";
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

async function open(options = {}, before) {
  const context = await browser.newContext(options);
  if (before) await context.addInitScript(before);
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
  for (const id of ["top", "flight", "dinner", "switchyard", "sunhouse", "koi-drift", "lantern-moss", "snow-garden", "vim-quest", "contact"]) {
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
  assert.ok(!hrefs.some((href) => /docker-monitor|localhost/i.test(href)));
  const allowed = [
    /^https:\/\/(flight|dinner)\.marblehouse\.tech\/$/,
    /^https:\/\/www\.linkedin\.com\/in\/petterf\/$/,
    /^https:\/\/petterfranzen\.github\.io\/ghost-in-the-machine\//,
    /^https:\/\/games\.marblehouse\.tech\/[a-z-]+\/$/,
    /^https:\/\/github\.com\/petterfranzen$/,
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
  const path = "/how-this-was-built/";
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

/** Everything on the page that a reader can see move, the pictures' files, and the camera's stops. */
const layout = (page) =>
  page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const canvas = document.querySelector("canvas.airspace");
    const boxes = [...document.querySelectorAll("main, main *, footer, footer *")].map((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return { name: `${el.tagName}.${el.className} in #${el.closest("[id]")?.id}`, box: [left, top, width, height] };
    });
    const air = [...document.querySelectorAll(".view")].map((view) => {
      const { top, bottom, maskImage } = getComputedStyle(view, "::before");
      return `${top} ${bottom} ${maskImage}`;
    });
    return {
      boxes,
      still: {
        air,
        files: [...document.images].map((img) => img.currentSrc),
        canvas: [canvas.clientWidth, canvas.clientHeight],
        camera: document.documentElement.dataset.camera,
      },
      covered: canvas.getBoundingClientRect().bottom >= innerHeight,
    };
  });

/** What differs between two looks at the page, by more than 2px. */
const moved = (before, after) => [
  ...before.boxes
    .map(({ name, box }, i) => [name, Math.max(...box.map((n, side) => Math.abs(n - after.boxes[i].box[side])))])
    .filter(([, by]) => by > 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name, by]) => `${name} by ${Math.round(by)}px`),
  ...Object.keys(before.still).filter((key) => JSON.stringify(before.still[key]) !== JSON.stringify(after.still[key])),
  ...(after.covered ? [] : ["the scene ends above the edge of the screen"]),
];

// Some phone browsers (Vivaldi on iPhone) resize the page when their bars slide
// away. Chromium hides part of what that does by anchoring the scroll; WebKit does not.
const iPad = () => {
  const supports = CSS.supports.bind(CSS);
  CSS.supports = (...asked) => asked[0] === "-webkit-touch-callout" || supports(...asked);
};

await check("nothing moves when a phone's bars slide away and come back", async () => {
  const out = [];
  for (const [width, height, trackpad] of [[440, 770], [390, 664], [360, 560], [740, 330], [820, 1000, true]]) {
    // An iPad with a trackpad has a desktop's pointer, and is told apart by a property only its browsers know.
    const { context, page } = await open({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: !trackpad }, trackpad && iPad);
    await page.addStyleTag({ content: "* { overflow-anchor: none !important; scroll-behavior: auto !important }" });
    // Lazy pictures arrive first: they are not what is tested here.
    await page.evaluate(() => Promise.all([...document.images].map((img) => ((img.loading = "eager"), img.decode()))));
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    // Not the last 240px: there a taller screen shows the end of the page, and it has to move.
    for (const y of [0, 0.12, 0.23, 0.31, 0.44, 0.58, 0.71, 0.86, 1].map((share) => Math.round(share * (end - 240)))) {
      await page.evaluate(async (to) => {
        scrollTo(0, to);
        // Until the camera has arrived.
        for (let was = null; was !== document.documentElement.dataset.camera; ) {
          was = document.documentElement.dataset.camera;
          await new Promise((done) => setTimeout(done, 700));
        }
      }, y);
      const before = await layout(page);
      for (const bars of [60, 120, 160, 240, 0]) {
        await page.setViewportSize({ width, height: height + bars });
        out.push(...moved(before, await layout(page)).map((what) => `${width}x${height} at ${y}, bars ${bars}: ${what}`));
      }
    }
    await context.close();
  }
  assert.equal(out.length, 0, `${out.length} things move:\n       ${out.slice(0, 12).join("\n       ")}`);
});

await check("the page takes a new height on a rotation, a keyboard, a split view and a desk", async () => {
  const fits = (page) =>
    page.evaluate(async () => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const [hero, canvas] = [".hero", "canvas.airspace"].map((one) => document.querySelector(one));
      const upright = matchMedia("(orientation: portrait)").matches;
      return {
        hero: parseFloat(getComputedStyle(hero).minHeight) - innerHeight,
        files: [...document.querySelectorAll(".game img")].every((img) => img.currentSrc.includes("-phone") === upright),
        canvas: canvas.clientWidth === innerWidth && canvas.clientHeight >= innerHeight,
      };
    });
  const { context, page } = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await page.setViewportSize({ width: 390, height: 664 });
  assert.equal((await fits(page)).hero, 0, "bars that arrive just after the page opened");
  await page.setViewportSize({ width: 390, height: 780 });
  await show(page, "#switchyard");
  await page.setViewportSize({ width: 390, height: 600 });
  assert.equal((await fits(page)).hero, 64, "bars that arrive further down wait");
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  assert.equal((await fits(page)).hero, 0, "back at the top the opening fits between the bars");
  await context.close();
  for (const [what, touch, ...sizes] of [
    ["rotation", true, [390, 664], [750, 340], [390, 664]],
    ["keyboard", true, [390, 664], [390, 330], [390, 664]],
    ["split view", true, [1180, 740], [580, 740], [1180, 740]],
    ["stage manager", true, [1000, 1100], [1000, 700]],
    ["desktop", false, [1280, 800], [1280, 740], [1280, 900]],
    ["narrow desktop", false, [900, 900], [900, 700], [900, 900]],
    ["small desktop", false, [720, 950], [720, 760], [720, 800]],
  ]) {
    const [first, ...rest] = sizes.map(([width, height]) => ({ width, height }));
    const { context, page } = await open({ viewport: first, hasTouch: touch, isMobile: touch });
    await page.evaluate(() => Promise.all([...document.images].map((img) => ((img.loading = "eager"), img.decode()))));
    for (const size of rest) {
      const place = `${what}, ${size.width}x${size.height}`;
      await show(page, "#switchyard");
      const read = () => page.locator("#switchyard h2").evaluate((el) => el.getBoundingClientRect().top / innerHeight);
      const same = page.viewportSize().width === size.width;
      await page.setViewportSize(size);
      assert.deepEqual(await fits(page), { hero: 0, files: true, canvas: true }, place);
      const at = await read();
      if (same) assert.ok(at > -0.5 && at < 1, `${place}: the reader is somewhere else (${at.toFixed(2)})`);
    }
    await context.close();
  }
});

await check("the aircraft fly, and rest behind a game or in a hidden tab", async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open({ viewport });
    assert.equal(await page.locator("html.flying").count(), 1, "the scene did not start");
    assert.ok(await draws(page), "nothing moves");
    await show(page, "#switchyard");
    // The camera first flies there, in about ten pictures: a second or more without a graphics chip.
    for (let tries = 0; tries < 8 && (await draws(page)); tries++);
    assert.equal(await draws(page, 1500), false, "it keeps drawing while a game has the screen");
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

await check("the corners close around a project's picture, and are there without motion", async () => {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const { context, page } = await open({ reducedMotion, viewport: { width: 390, height: 844 } });
    for (const id of ["dinner", "switchyard", "sunhouse", "koi-drift", "lantern-moss", "snow-garden", "vim-quest"]) {
      await show(page, `#${id} .frame`);
      await page.waitForTimeout(400);
      const corners = await page.locator(`#${id} .frame`).evaluate((el) => {
        const { opacity, transform } = getComputedStyle(el, "::after");
        return `${opacity} ${transform.replace("matrix(1, 0, 0, 1, 0, 0)", "none")}`;
      });
      assert.equal(corners, "1 none", `#${id}, ${reducedMotion}`);
    }
    await context.close();
  }
});

await check("project names fit a narrow phone", async () => {
  const { context, page } = await open({ viewport: { width: 320, height: 568 } });
  for (const h2 of await page.locator("main h2").all()) {
    const [wide, room] = await h2.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    assert.ok(wide <= room, `${await h2.innerText()} is ${wide}px in ${room}px`);
  }
  await context.close();
});

await check("no text or button leaves the screen or its column, from 320 to 1600px", async () => {
  const { context, page } = await open({ reducedMotion: "reduce" });
  const out = [];
  for (const path of ["/", "/how-this-was-built/"]) {
    await page.goto(new URL(path, BASE).href, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    // Upright and desktop windows, then phones on their sides.
    for (const [height, last] of [[800, 1600], [390, 960]]) {
      for (let width = 320; width <= last; width += 20) {
        await page.setViewportSize({ width, height });
        const found = await page.evaluate(() => {
          const screen = document.documentElement.clientWidth;
          const wrong = [];
          if (document.documentElement.scrollWidth > screen) wrong.push("the page scrolls sideways");
          for (const el of document.querySelectorAll("h1, h2, h3, p, li, a, .button")) {
            if (el.closest(".skip-link") || !el.checkVisibility()) continue;
            // Its own column, and the section's: a column can be pushed out whole.
            let [left, right] = [0, screen];
            for (const column of [el.parentElement, el.parentElement.closest(".view")]) {
              if (!column) continue;
              const box = column.getBoundingClientRect();
              const style = getComputedStyle(column);
              left = Math.max(left, box.left + parseFloat(style.paddingLeft));
              right = Math.min(right, box.right - parseFloat(style.paddingRight));
            }
            // What the words take, not only the box they are meant to be in.
            const text = document.createRange();
            text.selectNodeContents(el);
            for (const box of [el.getBoundingClientRect(), ...text.getClientRects()]) {
              // Big headings hang a few pixels to the left, so that their stems line up.
              if (box.left < left - 6 || box.right > right + 1) {
                wrong.push(`"${el.textContent.trim().slice(0, 24)}" is at ${Math.round(box.left)}-${Math.round(box.right)} in ${Math.round(left)}-${Math.round(right)}`);
                break;
              }
            }
          }
          return wrong;
        });
        out.push(...found.map((what) => `${path} at ${width}x${height}: ${what}`));
      }
    }
  }
  assert.deepEqual(out, []);
  await context.close();
});

await check("reduced motion gets a still page with everything visible", async () => {
  const { context, page } = await open({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  assert.equal(await page.locator("html.still").count(), 1);
  assert.equal(await page.locator("html.flying").count(), 0);
  assert.equal(await draws(page), false, "the scene draws");
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "animations are running");
  for (const id of ["top", "flight", "dinner", "contact"]) {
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
    assert.deepEqual(errors, []);
    await context.close();
  }
});

await check("a lost scene leaves the page where it was, with the stills behind it", async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 } });
  await show(page, "#switchyard");
  const place = () => page.evaluate(() => [scrollY, document.documentElement.scrollHeight]);
  const before = await place();
  await page.evaluate(() => {
    const gl = document.querySelector("canvas.airspace").getContext("webgl2");
    window.scene = gl.getExtension("WEBGL_lose_context");
    window.scene.loseContext();
  });
  await page.waitForSelector("html.still");
  assert.deepEqual(await place(), before, "the page moved when the scene was lost");
  assert.ok(await page.locator("#flight .poster img").isVisible(), "no still picture took over");
  await page.waitForTimeout(100);
  await page.evaluate(() => window.scene.restoreContext());
  await page.waitForSelector("html.flying");
  assert.deepEqual(await place(), before, "the page moved when the scene came back");
  await context.close();
});

await check("everything is visible in print", async () => {
  for (const path of ["/", "/how-this-was-built/"]) {
    const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    const faded = await page.locator("h2, .line, .flow li, .cards li").evaluateAll(
      (els) => els.filter((el) => getComputedStyle(el).opacity !== "1").length,
    );
    assert.equal(faded, 0, `${path}: content is faded out`);
    assert.equal(await page.locator(".skip-link").isVisible(), false, `${path}: the skip link prints`);
    if (path === "/") {
      const plate = await page.locator(".ghost").first().evaluate((el) => getComputedStyle(el, "::before").display);
      assert.equal(plate, "none", "GitHub and LinkedIn are blacked out when backgrounds print");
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
  for (const phrase of [/Petter\s+Franzén/, /Flight\s+tracker/, /Dinner\s+planner/, /Switchyard/, /Sunhouse/, /Koi Drift/, /Lantern Moss/, /Snow Garden/, /Vim\s+Quest/]) {
    assert.match(text, phrase);
  }
  assert.ok(await page.locator("#flight .poster img").isVisible(), "no still picture without JavaScript");
  await context.close();
});

await check("phone copy is at least 16px and targets are 44px", async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const result = await page.evaluate(() => {
    const px = (selector) => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    return {
      sizes: { role: px(".role"), pitch: px(".pitch"), line: px(".line"), button: px(".button"), more: px(".more a") },
      targets: { button: box(".flight .button"), more: box(".more a"), contact: box(".signoff .button") },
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

await check("eight projects, each with its name, one line, one button and a picture", async () => {
  const { context, page } = await open();
  const projects = {
    flight: "https://flight.marblehouse.tech/",
    dinner: "https://dinner.marblehouse.tech/",
    switchyard: "https://games.marblehouse.tech/switchyard/",
    sunhouse: "https://games.marblehouse.tech/sunhouse/",
    "koi-drift": "https://games.marblehouse.tech/koi-drift/",
    "lantern-moss": "https://games.marblehouse.tech/lantern-moss/",
    "snow-garden": "https://games.marblehouse.tech/snow-garden/",
    "vim-quest": "https://games.marblehouse.tech/vim-quest/",
  };
  for (const [id, href] of Object.entries(projects)) {
    const section = page.locator(`#${id}`);
    assert.equal(await section.locator("h2").count(), 1, `#${id} has no name`);
    assert.equal(await section.locator(".line").count(), 1, `#${id} needs one line`);
    const links = await section.locator("a").evaluateAll((all) => all.map((a) => [a.href, a.target, a.rel]));
    assert.deepEqual(links, [[href, "_blank", "noopener noreferrer"]]);
    assert.match(await section.locator("a").evaluate((a) => a.ariaLabel ?? a.textContent), /^(Open|Play) \w+ ?\w*$/);
  }
  for (const img of await page.locator("main img").all()) {
    await img.evaluate((el) => ((el.loading = "eager"), el.decode()));
  }
  for (const img of await page.locator(".field img").all()) {
    assert.ok(((await img.getAttribute("alt")) ?? "").length > 20, "a project picture is not described");
  }
  await context.close();
});

await check("Dinner planner shows all seven windows and the list, whole, on every screen", async () => {
  const sizes = [
    [320, 568], [360, 640], [390, 844], [430, 932], [667, 375], [844, 390],
    [768, 1024], [1024, 1366], [1280, 800], [2560, 1080],
    // As phone browsers show them, with their bars; the squarer ones; and where the drawing changes.
    [320, 844], [344, 882], [390, 664], [412, 780], [932, 430], [600, 600], [540, 720], [800, 600], [360, 750], [959, 1200], [1024, 420],
  ];
  const { context, page } = await open({ reducedMotion: "reduce" });
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.locator("#dinner").scrollIntoViewIfNeeded();
    const seen = await page.locator(".fit img").evaluate(async (img) => {
      img.loading = "eager";
      // A picture picks its file after the resize, not during it.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      await img.decode();
      const [x, y] = getComputedStyle(img).objectPosition.split(" ").map((part) => parseFloat(part) / 100);
      return { file: img.currentSrc, width: img.clientWidth, height: img.clientHeight, x, y };
    });
    const house = HOUSES[seen.file.match(/dinner-house-(\w+)-\d+\.webp$/)?.[1]];
    assert.ok(house, `${width}x${height}: ${seen.file} is not a house`);
    const scale = Math.max(seen.width / house.width, seen.height / house.height);
    const left = (house.width * scale - seen.width) * seen.x;
    const top = (house.height * scale - seen.height) * seen.y;
    const parts = wholeParts(house);
    assert.equal(parts.length, 8);
    for (const [x1, y1, x2, y2] of parts) {
      const gap = { left: x1 * scale - left, top: y1 * scale - top, right: left + seen.width - x2 * scale, bottom: top + seen.height - y2 * scale };
      // Two of the frame's corners are cut off, 18px each way.
      const inside = Math.min(...Object.values(gap)) >= 0 && gap.top + gap.right >= 18 && gap.bottom + gap.left >= 18;
      assert.ok(inside, `${width}x${height}: the frame cuts the part at ${x1},${y1} of ${seen.file}`);
    }
  }
  await context.close();
});

await check("the four small games fit one phone screen, and the page is no long scroll", async () => {
  for (const [width, height] of [[390, 664], [390, 844], [440, 770], [1280, 800]]) {
    const { context, page } = await open({ viewport: { width, height } });
    const [games, all] = await page.evaluate(() => [document.querySelector("#games").offsetHeight, document.documentElement.scrollHeight]);
    assert.ok(games <= height, `${width}x${height}: the games take ${games}px`);
    assert.ok(all <= height * 8.5, `${width}x${height}: the page is ${(all / height).toFixed(1)} screens long`);
    await context.close();
  }
});

await check("the four small games line up on phones: each line is one row, so the pictures are as tall", async () => {
  for (const width of [360, 390, 440]) {
    const { context, page } = await open({ viewport: { width, height: 800 } });
    const tall = await page.locator("#games .frame").evaluateAll((all) => all.map((frame) => frame.offsetHeight));
    assert.ok(Math.max(...tall) - Math.min(...tall) <= 1, `${width}px: the pictures are ${tall.join(", ")}px tall`);
    await context.close();
  }
});

await check("the page is short: at most 120 words, credits aside", async () => {
  const { context, page } = await open();
  const words = await page.locator("main").evaluate((main) => {
    const copy = main.cloneNode(true);
    for (const el of copy.querySelectorAll(".credit")) el.remove();
    return copy.textContent.split(/\s+/).filter(Boolean).length;
  });
  console.log(`       ${words} words`);
  assert.ok(words <= 120, `${words} words`);
  await context.close();
});

await check("the other experiments are counted from the data, and the agents' story is linked", async () => {
  const { experiments } = JSON.parse(readFileSync(new URL("../src/experiments.generated.json", import.meta.url), "utf8"));
  const { context, page } = await open();
  const pool = page.locator("#contact a[href='https://petterfranzen.github.io/ghost-in-the-machine/']");
  assert.equal(await pool.innerText(), `${experiments.length - 5} smaller experiments`);
  assert.equal(await page.locator("#contact a[href='/how-this-was-built/']").count(), 1);
  await context.close();
});

await check("the flights are invented, nothing claims otherwise, and the map is credited", async () => {
  const committed = readFileSync(new URL("../public/apps/flight-replay.json", import.meta.url), "utf8");
  assert.ok(committed === makeFlights(), "flight-replay.json is not what npm run make:flights writes");
  for (const [tag] of JSON.parse(committed).tracks) if (typeof tag === "string") assert.match(tag, /^SIM-\d+$/);
  const { context, page } = await open();
  assert.match(await page.locator(".hero .credit").innerText(), /OpenFreeMap.*OpenMapTiles.*OpenStreetMap/);
  assert.doesNotMatch(await page.locator("body").innerText(), /(live|real)[ -](time )?(air )?(traffic|flights|data)/i);
  await context.close();
});

await check("the first screen says who, and links to LinkedIn and GitHub", async () => {
  const sizes = [[390, 844], [360, 640], [320, 568], [844, 390], [768, 1024], [1280, 800], [2560, 1440]];
  for (const [width, height] of sizes) {
    const { context, page } = await open({ viewport: { width, height } });
    const wanted = ["h1", ".hero a[href*='linkedin.com/in/petterf']", ".hero a[href='https://github.com/petterfranzen']"];
    // A phone on its side has room for the name and the links.
    if (height > 400) wanted.push(".role", ".pitch", ".hero .credit");
    for (const selector of wanted) {
      const bottom = await page.locator(selector).evaluate((el) => el.getBoundingClientRect().bottom);
      assert.ok(bottom <= height, `${width}x${height}: ${selector} ends at ${Math.round(bottom)}`);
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
