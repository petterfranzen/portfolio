/**
 * The hero's scene, drawn as inline SVG at build time: a night sky over
 * Stockholm with a sun that sets behind the skyline as the page scrolls.
 * Deterministic (seeded), so the same source always builds the same page.
 * Purely decorative: the whole scene is aria-hidden.
 */
const W = 1600;
const H = 320;

/** mulberry32: a tiny seeded generator, so builds are reproducible. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Skyline {
  body: string;
  windows: string[];
}

/** A run of plain blocks, some with an antenna or a stepped roof. */
function blocks(seed: number, min: number, max: number, wide: number, lit: number): Skyline {
  const rnd = seeded(seed);
  let body = `M0 ${H}`;
  const windows: string[] = ["", "", ""];
  let x = 0;
  while (x < W) {
    const w = Math.min(Math.round(wide * (0.6 + rnd())), W - x);
    const h = Math.round(min + rnd() * (max - min));
    const top = H - h;
    const kind = rnd();
    if (kind < 0.25 && w > 30) {
      const step = Math.round(w * 0.25);
      body += `V${top + 14}H${x + step}V${top}H${x + w - step}V${top + 14}H${x + w}`;
    } else if (kind < 0.42) {
      const mid = x + Math.round(w / 2);
      body += `V${top}H${mid}V${top - 26}H${mid + 2}V${top}H${x + w}`;
    } else {
      body += `V${top}H${x + w}`;
    }
    for (let wy = top + 22; wy < H - 12; wy += 13) {
      for (let wx = x + 7; wx < x + w - 8; wx += 11) {
        if (rnd() < lit) windows[Math.floor(rnd() * rnd() * 3)] += `M${wx} ${wy}h4v5h-4z`;
      }
    }
    x += w;
  }
  return { body: `${body}V${H}z`, windows };
}

/** Landmarks, simplified to silhouettes and standing on the baseline. */
const cityHall = (x: number) =>
  `M${x} ${H}V170H${x + 34}V${H}zM${x + 3} 170V138H${x + 31}V170zM${x + 8} 138L${x + 12} 116H${x + 22}L${x + 26} 138zM${x + 16} 116V84H${x + 18}V116z` +
  // the three crowns
  `M${x + 9} 84l2 6h12l2-6-4 3-4-5-4 5zM${x + 34} ${H}V236H${x + 150}V${H}z`;
const kaknas = (x: number) =>
  `M${x} ${H}V96H${x + 22}V${H}zM${x - 12} 96V64H${x + 34}V96zM${x - 6} 64V54H${x + 28}V64zM${x + 9} 54V6H${x + 12}V54z`;
const globe = (x: number) => `M${x} ${H}V262a62 62 0 0 1 124 0V${H}z`;
const spire = (x: number) =>
  `M${x} ${H}V206H${x + 26}V${H}zM${x + 2} 206L${x + 13} 98L${x + 24} 206zM${x + 12} 98V84H${x + 14}V98z`;
const dome = (x: number) =>
  `M${x} ${H}V236H${x + 74}V${H}zM${x + 14} 236V218a23 26 0 0 1 46 0V236zM${x + 32} 194V178H${x + 42}V194zM${x + 36} 178V160H${x + 38}V178z`;

/**
 * The blocks repeat to both sides, so the picture keeps its height and nothing
 * is cut off however wide the window is. The landmarks stand once, in front.
 */
const svg = (id: string, skyline: Skyline, landmarks: string) =>
  `<svg class="skyline" viewBox="0 0 ${W} ${H}" focusable="false"><g id="${id}"><path class="mass" d="${skyline.body}"/>` +
  skyline.windows.map((d, i) => `<path class="lit lit-${i}" d="${d}"/>`).join("") +
  `</g><use href="#${id}" x="${-W}"/><use href="#${id}" x="${W}"/><path class="mass" d="${landmarks}"/></svg>`;

const plane = `<svg viewBox="0 0 24 24" focusable="false"><path d="M22 12 14 9.6 9.4 3H7.2l2.4 6.4-4.8.3L2.8 7H1.4l1 5-1 5h1.4l2-2.7 4.8.3L7.2 21h2.2l4.6-6.6z"/></svg>`;

const flyer = (name: string, tag: string) =>
  `<div class="layer sky-lane ${name}"><span class="flyer">${plane}<i>${tag}</i></span></div>`;

/** Every layer moves at its own rate on scroll; the CSS sets how far. */
export const scene = (): string =>
  `<div class="scene" aria-hidden="true">` +
  `<div class="layer sun"><span></span></div>` +
  `<div class="layer far">${svg("far", blocks(9, 60, 130, 46, 0.1), kaknas(1130) + globe(330))}</div>` +
  flyer("lane-a", "SAS1427") +
  flyer("lane-b", "NAX4KP") +
  `<div class="layer near">${svg("near", blocks(27, 26, 84, 64, 0.16), cityHall(930) + spire(700) + dome(1290))}</div>` +
  `<div class="water"><span></span></div>` +
  `</div>`;

/** Specks and light trails behind the whole page, at three depths. */
export const backdrop = (): string =>
  `<div class="backdrop" aria-hidden="true"><i class="depth-2"></i><i class="depth-2 depth-2-b"></i><i class="trail"></i><i class="trail trail-b"></i></div>`;
