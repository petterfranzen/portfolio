import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * Where the site lives. Link previews (LinkedIn, Slack) need absolute addresses;
 * nothing else on the pages does. Change it here when the domain moves.
 */
const SITE = "https://marblehouse.tech";
/** What LinkedIn and Slack show when someone shares the page. */
const social = [
  ["og:type", "website"],
  ["og:url", `${SITE}/`],
  ["og:title", "Petter Franzén, Engineering Manager in Stockholm"],
  ["og:description", "A few things from my lab: Flight tracker, Dinner planner, Switchyard, Sunhouse, Koi Drift, Lantern Moss, Snow Garden and Vim Quest."],
  ["og:image", `${SITE}/card.png`],
  ["og:image:width", "1200"],
  ["og:image:height", "630"],
]
  .map(([property, content]) => `<meta property="${property}" content="${content}" />`)
  .concat('<meta name="twitter:card" content="summary_large_image" />')
  .join("\n    ");

/** Experiments the page shows by name; the count is of the others. */
const FEATURED = ["switchyard", "sunhouse", "koi-drift", "lantern-moss", "snow-garden"];

/** Writes the preview tags and the number of experiments into the HTML, so nobody types a count by hand. */
function bakedContent(): Plugin {
  return {
    name: "baked-content",
    transformIndexHtml(html) {
      const { experiments } = JSON.parse(readFileSync(path.resolve("src/experiments.generated.json"), "utf8")) as {
        experiments: { slug: string }[];
      };
      const others = experiments.filter(({ slug }) => !FEATURED.some((name) => slug.endsWith(`-${name}`)));
      return html.replace("<!--social-->", social).replace("<!--more-count-->", String(others.length));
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
  plugins: [bakedContent(), fingerprintBoot()],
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
