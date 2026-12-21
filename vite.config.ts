import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { backdrop, flyovers, scene } from "./src/build/scene.js";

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

/** The projects the agents are improving now, shown large (Petter, 13 Dec). */
const FEATURED = ["switchyard", "sunhouse"];
/** Pool tiles shown before "Show all". */
const POOL_FIRST = 8;
/** A featured card's blurb: the idea's first sentence, cut at about this length. */
const BLURB_CHARS = 140;



const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** "four" for 4, so a sentence can carry a count without anyone typing it. */
const inWords = (n: number) => NUMBER_WORDS[n] ?? String(n);

/** The first sentence of an idea, shortened at a word boundary if it runs long. */
function blurb(idea: string, title: string): string {
  // Ideas often open with the title ("Sunhouse: a garden…"); the card already shows it.
  const lead = idea.replace(new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[—:–-]\\s*`, "i"), "");
  const trimmed = lead.charAt(0).toUpperCase() + lead.slice(1);
  const first = trimmed.split(/(?<=[.!?])\s+/)[0] ?? trimmed;
  if (first.length <= BLURB_CHARS) return first;
  // Too long: end at the last clause break that fits ("A garden deck-builder in a
  // botanical field journal - over three years…" -> "…field journal."), else at a word.
  const head = first.slice(0, BLURB_CHARS);
  const clause = Math.max(head.lastIndexOf(" - "), head.lastIndexOf(" — "), head.lastIndexOf(", "), head.lastIndexOf("; "));
  if (clause > 40) return `${head.slice(0, clause)}.`;
  return `${head.replace(/\s+\S*$/, "")}…`;
}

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

const heroStats = (crew: Crew[], nights: Night[]) =>
  [
    { value: crew.length, label: "agents" },
    { value: nights.length, label: "experiments" },
    { value: new Set(nights.map((night) => family(night.language))).size, label: "languages" },
  ]
    .map((stat) => `<div><dt>${escape(stat.label)}</dt><dd>${stat.value}</dd></div>`)
    .join("");

const crewList = (crew: Crew[]) =>
  crew
    .map(
      (agent) =>
        `<li><span class="crew-name">${escape(agent.name)}</span><span class="crew-role">${escape(agent.role)}</span></li>`,
    )
    .join("");

const isFeatured = (night: Night) => FEATURED.some((name) => night.slug.endsWith(`-${name}`));

const featuredCards = (nights: Night[]) =>
  FEATURED.map((name) => nights.find((night) => night.slug.endsWith(`-${name}`)))
    .filter((night): night is Night => Boolean(night))
    .map(
      (night) => `<li class="feature">
            <a href="${escape(night.url)}" target="_blank" rel="noopener noreferrer">
              ${shot(night)}
              <span class="feature-body">
                <span class="feature-title">${escape(night.title)} <span aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span></span>
                <span class="feature-idea">${escape(blurb(night.idea, night.title))}</span>
                <span class="feature-lang">${escape(night.language)}</span>
              </span>
            </a>
          </li>`,
    )
    .join("");

const STANDING_LABEL: Record<Standing, string> = {
  liked: "Liked",
  reviewed: "Reviewed",
  pending: "",
};

const poolTile = (night: Night) => `<li class="tile">
            <a href="${escape(night.url)}" target="_blank" rel="noopener noreferrer" title="${escape(night.idea)}">
              ${shot(night)}
              <span class="tile-title">${escape(night.title)}<span class="sr-only"> (opens in a new tab)</span></span>
              <span class="tile-meta">${escape(family(night.language))}${STANDING_LABEL[night.standing] ? ` <span class="badge" data-standing="${night.standing}">${STANDING_LABEL[night.standing]}</span>` : ""}</span>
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

  return {
    name: "section9-content",
    buildStart() {
      crew = read<Crew[]>("content/crew.json");
      nights = read<{ experiments: Night[] }>("src/experiments.generated.json").experiments;
    },
    transformIndexHtml(html) {
      const pool = nights.filter((night) => !isFeatured(night));
      const families = new Set(nights.map((night) => family(night.language))).size;
      return html
        .replace("<!--scene-->", scene())
        .replace("<!--backdrop-->", backdrop())
        .replace("<!--flyovers-->", flyovers())
        .replace("<!--hero-stats-->", heroStats(crew, nights))
        .replace("<!--crew-->", crewList(crew))
        .replaceAll("<!--Crew-count-->", inWords(crew.length).replace(/^./, (c) => c.toUpperCase()))
        .replaceAll("<!--crew-count-->", inWords(crew.length))
        .replace("<!--featured-->", featuredCards(nights))
        .replaceAll("<!--pool-count-->", String(pool.length))
        .replace("<!--pool-first-->", pool.slice(0, POOL_FIRST).map(poolTile).join(""))
        .replace("<!--pool-rest-->", pool.slice(POOL_FIRST).map(poolTile).join(""))
        .replace("<!--lang-count-->", String(families))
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
