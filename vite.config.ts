import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { clouds, flyby, githubMark, plates, traffic } from "./src/build/world.js";

type Standing = "liked" | "reviewed" | "pending";

interface Night {
  date: string;
  slug: string;
  title: string;
  language: string;
  idea: string;
  verdict: string;
  standing: Standing;
  url: string;
  /** Root-relative path of a committed screenshot, when there is one. */
  thumbnail?: string;
}

/** An agent, and the room of the house it works in (src/world/room-*.webp). */
interface Crew {
  name: string;
  role: string;
  room: string;
  line: string;
}

/** A game shown large in the workshop. */
interface Featured {
  slug: string;
  kind: string;
  line: string;
}

/** Something smaller on the workshop's bench: a title, a line and two links. */
interface Bench {
  title: string;
  status: string;
  line: string;
  url: string;
  source: string;
}

interface Merged {
  repo: string;
  title: string;
  date: string;
  url: string;
}

const read = <T,>(file: string): T => JSON.parse(readFileSync(path.resolve(file), "utf8")) as T;

const escape = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Where the site lives. Link previews (LinkedIn, Slack) need absolute addresses;
 * nothing else on the pages does. Change it here when the domain moves.
 */
const SITE = "https://marblehouse.tech";
const GITHUB = "https://github.com/petterfranzen";
const LINKEDIN = "https://www.linkedin.com/in/petterf/";
/** Pool tiles shown before "Show all". */
const POOL_FIRST = 12;
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** "four" for 4, so a sentence can carry a count without anyone typing it. */
const inWords = (n: number) => NUMBER_WORDS[n] ?? String(n);

/** The language's family name: "TypeScript (Phaser 3)" -> "TypeScript". */
const family = (language: string) => language.replace(/\s*\(.*\)\s*$/, "");

/** Thumbnails are 640×400 WebP; the attributes reserve their box before they load. */
const THUMB_WIDTH = 640;
const THUMB_HEIGHT = 400;

const away = (href: string, text: string, css = "", sr = "") =>
  `<a${css ? ` class="${css}"` : ""} href="${escape(href)}" target="_blank" rel="noopener noreferrer">${text}${sr ? ` <span class="sr-only">${escape(sr)}</span>` : ""}</a>`;

/** The bar both pages share. GitHub is the loudest thing in it. */
const topbar = (home: string) => `<header class="topbar">
      <a class="brand" href="${home || "#top"}">
        <span class="brand-name">Petter Franzén</span>
        <span class="altitude" aria-hidden="true"${home ? " hidden" : ""}>11 000 m</span>
      </a>
      <nav class="topnav" aria-label="Sections">
        <a href="${home}#flight">Flight Tracker</a>
        <a href="${home}#agents">Agents</a>
        <a href="${home}#games">Games</a>
        <a href="${home}#experiments">Experiments</a>
      </nav>
      ${away(LINKEDIN, "LinkedIn", "toplink")}
      ${away(GITHUB, `${githubMark}GitHub`, "toplink toplink-main")}
    </header>`;

const footer = `<footer class="site-footer">
      <a href="/how-this-was-built/">How this was built</a>
      ${away(`${GITHUB}/portfolio`, "Source of this page")}
      <a href="#top">Back to the sky</a>
    </footer>`;

/** A committed screenshot for the night, if the build-time list or public/nights has one. */
function thumbnailOf(night: Night): string | undefined {
  if (night.thumbnail) return night.thumbnail;
  const file = `public/nights/${night.slug}.webp`;
  return existsSync(path.resolve(file)) ? `/nights/${night.slug}.webp` : undefined;
}

const shot = (night: Night, eager = false) => {
  const src = thumbnailOf(night);
  return src
    ? `<img src="${escape(src)}" width="${THUMB_WIDTH}" height="${THUMB_HEIGHT}" loading="${eager ? "eager" : "lazy"}" decoding="async" alt="" />`
    : `<span class="shot-none" aria-hidden="true">${escape(family(night.language))}</span>`;
};

const room = (name: string) =>
  `<div class="room" aria-hidden="true"><img src="/src/world/room-${escape(name)}.webp" width="1380" height="570" alt="" loading="lazy" decoding="async" /></div>`;

/**
 * The house, cut open: the person who sets the rules on the roof, one agent on
 * each floor, and the coordinator at the street door where the work leaves.
 */
const house = (crew: Crew[]) => `<div class="house">
            <div class="roof">
              <img src="/src/world/roof.webp" width="1500" height="600" alt="" aria-hidden="true" loading="lazy" decoding="async" />
            </div>
            <div class="floors">
              <div class="shaft" aria-hidden="true"><i></i><i></i><i></i></div>
              <div class="floor floor-top">
                <h3><b aria-hidden="true">${crew.length + 1}</b> Petter</h3>
                <p class="floor-role">Sets the rules</p>
                <ul class="rules" aria-label="The rules">
                  <li>A hard monthly budget, and a daily cap per agent.</li>
                  <li>No one reviews their own work.</li>
                  <li>Agents never merge, and hold no deploy keys.</li>
                  <li>Every run is logged, with its cost.</li>
                </ul>
              </div>
              <ol class="crew" aria-label="The crew">
                ${crew
                  .map(
                    (agent, i) => `<li class="floor">${room(agent.room)}
                  <h3><b aria-hidden="true">${crew.length - i}</b> <span class="crew-name">${escape(agent.name)}</span></h3>
                  <p class="floor-role">${escape(agent.role)}</p>
                  <p class="floor-line">${escape(agent.line)}</p>
                </li>`,
                  )
                  .join("\n                ")}
              </ol>
              <div class="floor floor-street">${room("door")}
                <h3><b aria-hidden="true">0</b> The coordinator</h3>
                <p class="floor-role">Reviews and merges</p>
                <p class="floor-line">Another AI. Reads every change, and nothing leaves the house without it.</p>
              </div>
              <p class="ways house-ways">
                ${away(`${GITHUB}/agent-manager`, "Source", "button button-main", "of the agents' house, agent-manager")}
                ${away(`${GITHUB}/agent-manager/blob/main/docs/DECISIONS.md`, "Decision log", "button")}
              </p>
            </div>
          </div>`;

const featuredGames = (featured: Featured[], nights: Night[]) =>
  featured
    .map(({ slug, kind, line }) => {
      const night = nights.find((candidate) => candidate.slug.endsWith(`-${slug}`));
      if (!night) throw new Error(`content/featured.json names ${slug}, which is not in the experiment list`);
      const title = escape(night.title);
      return `<article class="feature feature-${slug}">
          <div class="feature-shots">
            <img class="feature-screen" src="/games/${slug}-1280.webp" srcset="/games/${slug}-720.webp 720w, /games/${slug}-1280.webp 1280w" sizes="(min-width: 60rem) 62vw, 96vw" width="1280" height="800" loading="lazy" decoding="async" alt="${title}, mid-game on a desktop" />
            <img class="feature-phone" src="/games/${slug}-phone.webp" width="390" height="780" loading="lazy" decoding="async" alt="The same moment on a phone" />
          </div>
          <div class="feature-words">
            <h3 class="feature-title">${title}</h3>
            <p class="feature-kind">${escape(kind)}</p>
            <p class="feature-idea">${escape(line)}</p>
            <p class="ways">
              ${away(night.url, "Play", "button button-main", night.title)}
              ${away(`${GITHUB}/ghost-in-the-machine/tree/main/nights/${night.slug}`, "Source", "button", `of ${night.title}`)}
            </p>
          </div>
        </article>`;
    })
    .join("\n        ");

const benchItems = (bench: Bench[]) =>
  bench
    .map(
      ({ title, status, line, url, source }) => `<article class="bench">
          <h3>${escape(title)}</h3>
          <p class="bench-status">${escape(status)}</p>
          <p class="bench-line">${escape(line)}</p>
          <p class="ways">
            ${away(url, "Open", "button button-main", title)}
            ${away(source, "Source", "button", `of ${title}`)}
          </p>
        </article>`,
    )
    .join("\n        ");

const mergedList = (merged: Merged[]) => {
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `<ol>${merged
    .map(
      ({ repo, title, date, url }) =>
        `<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer"><time datetime="${date}">${day.format(new Date(date))}</time> <b>${escape(repo)}</b> <span>${escape(title)}</span></a></li>`,
    )
    .join("")}</ol>`;
};

/** The ones Petter liked first, then the newest. */
const byLiking = (a: Night, b: Night) => Number(b.standing === "liked") - Number(a.standing === "liked");

const poolTile = (night: Night) => `<li class="tile${night.standing === "liked" ? " tile-liked" : ""}">
            <a href="${escape(night.url)}" target="_blank" rel="noopener noreferrer">
              ${shot(night)}
              <span class="tile-title">${escape(night.title)}<span class="sr-only"> (opens in a new tab)</span></span>
              <span class="tile-meta">${escape(family(night.language))}${night.standing === "liked" ? ' <span class="badge">Liked</span>' : ""}</span>
            </a>
          </li>`;

const langChips = (nights: Night[]) => {
  const counts = new Map<string, number>();
  for (const night of nights) counts.set(family(night.language), (counts.get(family(night.language)) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, n]) => `<li>${escape(name)}${n > 1 ? ` <span class="n">×${n}</span>` : ""}</li>`)
    .join("");
};

/** What LinkedIn and Slack show when someone shares the page. */
const social = [
  ["og:type", "website"],
  ["og:url", `${SITE}/`],
  ["og:title", "Petter Franzén, engineering manager"],
  ["og:description", "I run AI agents like a small engineering team. Come down through the clouds and see the lab."],
  ["og:image", `${SITE}/card.png`],
  ["og:image:width", "1200"],
  ["og:image:height", "630"],
]
  .map(([property, content]) => `<meta property="${property}" content="${content}" />`)
  .concat('<meta name="twitter:card" content="summary_large_image" />')
  .join("\n    ");

/**
 * Bakes the build-time content into the pages.
 *
 * Everything that grows or changes without anyone editing the HTML (the
 * experiments, the crew, the projects, every count) is written in here rather
 * than fetched by the browser or typed by hand, so the page stays complete with
 * JavaScript off.
 */
function content(): Plugin {
  return {
    name: "portfolio-content",
    transformIndexHtml: {
      order: "pre",
      handler(html, { path: page }) {
        const crew = read<Crew[]>("content/crew.json");
        const nights = read<{ experiments: Night[] }>("src/experiments.generated.json").experiments;
        const featured = read<Featured[]>("content/featured.json");
        const replay = read<{ from: string; step: number; steps: number }>("public/apps/flight-replay.json");
        // The moment the still picture shows (scripts/make-flights.mjs).
        const stillAt = new Date(Date.parse(replay.from) + Math.floor(replay.steps / 2) * replay.step * 1000);
        const pool = nights.filter((night) => !featured.some(({ slug }) => night.slug.endsWith(`-${slug}`))).sort(byLiking);
        const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });
        const families = new Set(nights.map((night) => family(night.language))).size;
        const parts: Record<string, string> = {
          topbar: topbar(page.startsWith("/how-this-was-built") ? "/" : ""),
          footer,
          social,
          plates: plates(),
          traffic: traffic(),
          flyby: flyby(),
          clouds: clouds(),
          "clouds-dark": clouds(true),
          "github-mark": githubMark,
          "replay-time": clock.format(stillAt),
          "total-count": String(nights.length),
          house: house(crew),
          "crew-count": inWords(crew.length),
          "Crew-count": inWords(crew.length).replace(/^./, (c) => c.toUpperCase()),
          featured: featuredGames(featured, nights),
          bench: benchItems(read<Bench[]>("content/bench.json")),
          "pool-count": String(pool.length),
          "pool-first": pool.slice(0, POOL_FIRST).map(poolTile).join(""),
          "pool-rest": pool.slice(POOL_FIRST).map(poolTile).join(""),
          "lang-count": String(families),
          langs: langChips(nights),
          merged: mergedList(read<Merged[]>("src/merged.generated.json")),
        };
        return html.replace(/<!--([\w-]+)-->/g, (comment, name: string) => parts[name] ?? comment);
      },
    },
  };
}

export default defineConfig({
  plugins: [content()],
  build: {
    target: "es2022",
    cssTarget: "chrome111",
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: path.resolve("index.html"),
        "how-this-was-built": path.resolve("how-this-was-built/index.html"),
      },
    },
  },
});
