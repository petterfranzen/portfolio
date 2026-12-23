/**
 * The decorative parts of the page, written into the HTML at build time: the
 * plate the name is cut from, the aircraft, the cloud banks between two acts.
 * All of it is aria-hidden; the words live in index.html.
 */
import letters from "./letters.json" with { type: "json" };

/**
 * The name, cut out of a black plate. The plate continues past the drawing as
 * a box shadow (style.css), so one small drawing covers a window of any shape.
 */
const plate = (kind: "wide" | "tall", name: string) => {
  const { width, height, d } = letters[kind];
  return (
    `<div class="plate ${kind} ${name}"><svg viewBox="0 0 ${width} ${height}" focusable="false">` +
    `<path fill-rule="evenodd" d="M-2-2H${width + 2}V${height + 2}H-2Z${d}"/></svg></div>`
  );
};

/** Two plates, one behind the other: flying through them shows how thick the letters are. */
export const plates = (): string =>
  (["wide", "tall"] as const).map((kind) => plate(kind, "plate-back") + plate(kind, "plate-front")).join("");

/** Flight Tracker's dart, nose to the right. */
const dart = `<svg viewBox="0 0 40 28" focusable="false"><path d="M40 14 3 0l8 14L3 28z"/></svg>`;

export const traffic = (): string =>
  `<div class="traffic">${["a", "b", "c", "d", "e"].map((name) => `<i class="jet jet-${name}"><b></b>${dart}</i>`).join("")}</div>`;

export const flyby = (): string => `<i class="flyby">${dart}</i><i class="flyby flyby-b">${dart}</i>`;

const cloud = (kind: "a" | "b", n: number) =>
  `<img class="puff puff-${n}" src="/src/world/cloud-${kind}.webp" width="1300" height="${kind === "a" ? 587 : 545}" alt="" loading="lazy" decoding="async" />`;

/** The bank of cloud that hides the seam between two acts. */
export const clouds = (dark = false): string =>
  `<div class="seam${dark ? " seam-dark" : ""}" aria-hidden="true"><div class="murk"></div>${(["a", "b", "a"] as const).map((kind, i) => cloud(kind, i + 1)).join("")}</div>`;

/** GitHub's mark, for links to GitHub. */
export const githubMark = `<svg class="mark" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8"/></svg>`;
