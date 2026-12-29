import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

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

interface Crew {
  name: string;
  role: string;
  line: string;
}

const read = <T,>(file: string): T =>
  JSON.parse(readFileSync(path.resolve(file), "utf8")) as T;

const escape = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

interface Landed {
  repo: string;
  n: number;
  title: string;
  /** The day it was merged, YYYY-MM-DD. */
  landed: string;
}

interface Featured {
  slug: string;
  line: string;
}

/**
 * Where the site lives. Link previews (LinkedIn, Slack) need absolute addresses;
 * nothing else on the pages does. Change it here when the domain moves.
 */
const SITE = "https://marblehouse.tech";
/** The strip board of landed pull requests (content/board.html). False leaves the section out. */
const BOARD = true;
/** Pool tiles shown before "Show all". */
const POOL_FIRST = 8;
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen"];

/** "four" for 4, so a sentence can carry a count without anyone typing it. */
const inWords = (n: number) => NUMBER_WORDS[n] ?? String(n);

/** The language's family name: "TypeScript (Phaser 3)" -> "TypeScript". */
const family = (language: string) => language.replace(/\s*\(.*\)\s*$/, "");

/** Thumbnails are 640×400 WebP; the attributes reserve their box before they load. */
const THUMB_WIDTH = 640;
const THUMB_HEIGHT = 400;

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

const crewList = (crew: Crew[]) =>
  crew
    .map(
      (agent) =>
        `<li><span class="crew-name">${escape(agent.name)}</span><span class="crew-role">${escape(agent.role)}</span></li>`,
    )
    .join("");

const featuredCards = (featured: Featured[], nights: Night[]) =>
  featured
    .map(({ slug, line }) => {
      const night = nights.find((candidate) => candidate.slug.endsWith(`-${slug}`));
      if (!night) throw new Error(`content/featured.json names ${slug}, which is not in the experiment list`);
      return `<li class="feature">
            <a href="${escape(night.url)}" target="_blank" rel="noopener noreferrer">
              <img src="/games/${slug}-1280.webp" srcset="/games/${slug}-720.webp 720w, /games/${slug}-1280.webp 1280w" sizes="(min-width: 60rem) 46vw, 96vw" width="1280" height="800" loading="lazy" decoding="async" alt="${escape(night.title)}, mid-game" />
              <span class="feature-title">${escape(night.title)}</span>
              <span class="feature-idea">${escape(line)}</span>
              <span class="feature-go" data-href="${escape(night.url)}">Play ${escape(night.title)}</span>
            </a>
          </li>`;
    })
    .join("");

const PROJECTS: Record<string, string> = {
  "flight-tracker": "Flight tracker",
  "dinner-planner": "Dinner planner",
  "ghost-in-the-machine": "Games",
  portfolio: "This site",
};
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const landedStrips = (landed: Landed[]) =>
  landed
    .map(
      ({ repo, n, title, landed: date }) => `<li class="strip ${repo}">
            <a href="https://github.com/petterfranzen/${repo}/pull/${n}" target="_blank" rel="noopener noreferrer">
              <span class="strip-no">${n}</span>
              <span class="strip-title">${escape(title)} <span class="strip-repo">${PROJECTS[repo]}</span></span>
              <span class="strip-stage"><span>Landed</span> <time datetime="${date}">${day.format(new Date(date))}</time></span>
            </a>
          </li>`,
    )
    .join("");

/** The ones Petter liked first, then the newest. */
const byLiking = (a: Night, b: Night) => Number(b.standing === "liked") - Number(a.standing === "liked");

const poolTile = (night: Night) => `<li class="tile">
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
  ["og:title", "Petter Franzén: engineering leadership and a lab of AI agents"],
  ["og:description", "What happens when you run AI agents like a small engineering team."],
  ["og:image", `${SITE}/card.png`],
  ["og:image:width", "1200"],
  ["og:image:height", "630"],
]
  .map(([property, content]) => `<meta property="${property}" content="${content}" />`)
  .concat('<meta name="twitter:card" content="summary_large_image" />')
  .join("\n    ");

/**
 * Bakes the build-time content into index.html.
 *
 * Everything that grows or changes without anyone editing this repo — the
 * experiments, the crew and every count on the page — is written into the
 * HTML here rather than fetched by the browser or typed in by hand, so the
 * page stays readable with JavaScript off.
 */
function section9Content(): Plugin {
  let crew: Crew[] = [];
  let nights: Night[] = [];
  let featured: Featured[] = [];
  let landed: Landed[] = [];

  return {
    name: "section9-content",
    buildStart() {
      crew = read<Crew[]>("content/crew.json");
      nights = read<{ experiments: Night[] }>("src/experiments.generated.json").experiments;
      featured = read<Featured[]>("content/featured.json");
      landed = read<Landed[]>("src/landed.generated.json");
    },
    transformIndexHtml(html) {
      const pool = nights.filter((night) => !featured.some(({ slug }) => night.slug.endsWith(`-${slug}`))).sort(byLiking);
      const families = new Set(nights.map((night) => family(night.language))).size;
      return html
        .replace("<!--board-->", BOARD ? readFileSync(path.resolve("content/board.html"), "utf8").trim() : "")
        .replace("<!--landed-->", landedStrips(landed))
        .replace("<!--landed-count-->", inWords(landed.length).replace(/^./, (c) => c.toUpperCase()))
        .replace("<!--social-->", social)
        .replaceAll("<!--total-count-->", String(nights.length))
        .replace("<!--crew-->", crewList(crew))
        .replaceAll("<!--Crew-count-->", inWords(crew.length).replace(/^./, (c) => c.toUpperCase()))
        .replaceAll("<!--crew-count-->", inWords(crew.length))
        .replace("<!--featured-->", featuredCards(featured, nights))
        .replaceAll("<!--pool-count-->", String(pool.length))
        .replace("<!--pool-first-->", pool.slice(0, POOL_FIRST).map(poolTile).join(""))
        .replace("<!--pool-rest-->", pool.slice(POOL_FIRST).map(poolTile).join(""))
        .replaceAll("<!--lang-count-->", String(families))
        .replace("<!--langs-->", langChips(nights));
    },
  };
}

/**
 * Gives /boot.js a fingerprinted copy under /assets/, which nginx lets browsers
 * keep. It blocks the first paint, so as an uncached file it cost every page
 * view a round trip to the server.
 */
function fingerprintBoot(): Plugin {
  const source = readFileSync(path.resolve("public/boot.js"), "utf8");
  const file = `assets/boot-${createHash("sha256").update(source).digest("hex").slice(0, 8)}.js`;
  return {
    name: "fingerprint-boot",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: file, source });
    },
    transformIndexHtml: {
      order: "post",
      handler: (html) =>
        html
          .replace('src="/boot.js"', `src="/${file}"`)
          // Added after bundling: Vite would take the page for an asset to inline.
          .replace("<!--prefetch-->", '<link rel="prefetch" href="/how-this-was-built/" />'),
    },
  };
}

export default defineConfig({
  plugins: [section9Content(), fingerprintBoot()],
  build: {
    // The CSP allows fonts from this origin only, so even the small ones stay files.
    assetsInlineLimit: 0,
    target: "es2022",
    cssTarget: "chrome111",
    rollupOptions: {
      // Two documents: the portfolio, and the plain prose page that explains
      // how it is made. Each gets its own hashed assets.
      input: {
        index: path.resolve("index.html"),
        "how-this-was-built": path.resolve("how-this-was-built/index.html"),
      },
    },
  },
});
