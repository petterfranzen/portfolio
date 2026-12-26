/**
 * Plays half an hour of invented traffic over the picture of Flight Tracker's
 * map. The file ships with the site (scripts/make-flights.mjs), so
 * nothing here depends on the live app.
 *
 * It stays out of the way: nothing is fetched until the map is near the
 * window, nothing is drawn while it is out of view or while the page is being
 * scrolled, and the canvas is redrawn 24 times a second at most. Until then,
 * and without JavaScript, the page shows one still moment of the same half hour.
 */
interface Replay {
  /** When the clock starts, ISO, UTC. */
  from: string;
  /** Seconds between positions. */
  step: number;
  steps: number;
  /** Positions run from 0 to this across the width, and down the height. */
  grid: number;
  /** [flight number?, first step, x, y, dx, dy, dx, dy, …] */
  tracks: (string | number)[][];
}

interface Track {
  tag: string | null;
  first: number;
  /** x, y pairs, 0..1. */
  at: Float32Array;
}

const SPEED = 60;
const FRAME_MS = 1000 / 24;
/** Scrolling has the machine to itself: the aircraft wait until it has been still this long. */
const SCROLL_REST_MS = 150;
const TRAIL_STEPS = 2.5;
const PLANE = "#3ce0ff";
const TAGGED = "#ffb63c";

function unpack({ tracks, grid }: Replay): Track[] {
  return tracks.map((packed) => {
    const tag = typeof packed[0] === "string" ? packed[0] : null;
    const [first = 0, ...steps] = (tag ? packed.slice(1) : packed) as number[];
    const at = new Float32Array(steps.length);
    let x = 0;
    let y = 0;
    for (let i = 0; i < steps.length; i += 2) {
      x += steps[i] ?? 0;
      y += steps[i + 1] ?? 0;
      at[i] = x / grid;
      at[i + 1] = y / grid;
    }
    return { tag, first, at };
  });
}

/** A coordinate `s` steps into a track: axis 0 is x, 1 is y. */
function along(at: Float32Array, s: number, axis: 0 | 1): number {
  const last = at.length / 2 - 1;
  const clamped = Math.max(0, Math.min(last, s));
  const i = Math.min(last - 1, Math.floor(clamped));
  const a = at[i * 2 + axis] ?? 0;
  const b = at[i * 2 + 2 + axis] ?? a;
  return a + (b - a) * (clamped - i);
}

/** The radar's turning wedge, and the haze the far edge of the map goes up in. */
function sweep(context: CanvasRenderingContext2D, now: number): void {
  const { width, height } = context.canvas;
  const turn = context.createConicGradient(now * 0.7, width / 2, height / 2);
  turn.addColorStop(0, "transparent");
  turn.addColorStop(0.82, "transparent");
  turn.addColorStop(0.996, "rgba(60, 224, 255, 0.2)");
  turn.addColorStop(1, "rgba(60, 224, 255, 0.6)");
  context.fillStyle = turn;
  context.beginPath();
  context.arc(width / 2, height / 2, height / 2, 0, Math.PI * 2);
  context.fill();
}

/** The same colours as .plane::after in style.css, which this replaces. */
function haze(context: CanvasRenderingContext2D): void {
  const { width, height } = context.canvas;
  const fade = context.createLinearGradient(0, 0, 0, height);
  for (const [at, alpha] of [[0.01, 1], [0.08, 0.88], [0.22, 0.45], [0.42, 0]] as const) fade.addColorStop(at, `rgba(124, 36, 19, ${alpha})`);
  context.globalAlpha = 1;
  context.fillStyle = fade;
  context.fillRect(0, 0, width, height * 0.42);
}

/**
 * One frame, map included: a single opaque layer costs a phone far less than a
 * see-through canvas over a picture under a gradient.
 */
function draw(context: CanvasRenderingContext2D, map: HTMLImageElement, tracks: Track[], now: number, steps: number): void {
  const { width, height } = context.canvas;
  const size = Math.max(5.5 * Math.min(2, devicePixelRatio), width / 150);
  context.globalAlpha = 1;
  context.drawImage(map, 0, 0, width, height);
  sweep(context, now);
  // Back to the start at the end: fade over the join.
  context.globalAlpha = Math.min(1, now * 2, (steps - 1 - now) * 2);

  const trails = new Path2D();
  const planes = new Path2D();
  const tagged = new Path2D();
  const labels: [string, number, number][] = [];
  for (const { tag, first, at } of tracks) {
    const s = now - first;
    const last = at.length / 2 - 1;
    if (s < 0 || s > last) continue;
    const x = along(at, s, 0) * width;
    const y = along(at, s, 1) * height;
    const back = Math.max(0, s - TRAIL_STEPS);
    trails.moveTo(along(at, back, 0) * width, along(at, back, 1) * height);
    for (let i = Math.ceil(back); i < s; i++) trails.lineTo((at[i * 2] ?? 0) * width, (at[i * 2 + 1] ?? 0) * height);
    trails.lineTo(x, y);

    const dx = (along(at, s + 0.6, 0) - along(at, s - 0.6, 0)) * width;
    const dy = (along(at, s + 0.6, 1) - along(at, s - 0.6, 1)) * height;
    const length = Math.hypot(dx, dy) || 1;
    // Grow in and out, for aircraft that appear or land mid-picture.
    const r = size * Math.min(1, 0.2 + s * 2, 0.2 + (last - s) * 2);
    const [ux, uy] = [(dx / length) * r, (dy / length) * r];
    // The app's own dart: nose, wing, notch, wing.
    const dart = tag ? tagged : planes;
    dart.moveTo(x + ux, y + uy);
    dart.lineTo(x - 0.85 * ux - 0.7 * uy, y - 0.85 * uy + 0.7 * ux);
    dart.lineTo(x - 0.45 * ux, y - 0.45 * uy);
    dart.lineTo(x - 0.85 * ux + 0.7 * uy, y - 0.85 * uy - 0.7 * ux);
    dart.closePath();
    if (tag) labels.push([tag, x + size * 1.5, y + size * 0.6]);
  }
  context.strokeStyle = "rgba(60, 224, 255, 0.4)";
  context.lineWidth = Math.max(1, size / 7);
  context.stroke(trails);
  context.strokeStyle = "#04070a";
  context.lineWidth = size / 4;
  for (const [path, colour] of [[planes, PLANE], [tagged, TAGGED]] as const) {
    context.stroke(path);
    context.fillStyle = colour;
    context.fill(path);
  }
  if (labels.length && width > 700) {
    context.font = `600 ${Math.round(size * 1.25)}px ui-monospace, Menlo, Consolas, monospace`;
    context.lineWidth = size / 3;
    for (const label of labels) {
      context.strokeText(...label);
      context.fillText(...label);
    }
  }
  haze(context);
}

export function initReplay(): void {
  const stage = document.querySelector<HTMLElement>(".flight-shot");
  const canvas = stage?.querySelector("canvas");
  const context = canvas?.getContext("2d", { alpha: false });
  const map = stage?.querySelector("img");
  const button = document.querySelector<HTMLButtonElement>(".replay-bar button");
  const clock = document.querySelector(".replay-bar time");
  if (!stage || !canvas || !context || !map || !button || !clock) return;

  let replay: Replay | null = null;
  let tracks: Track[] = [];
  let visible = false;
  let wanted = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let position = 0;
  let last = 0;
  let frame = 0;
  let scrolled = -Infinity;
  const local = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });

  const tick = (at: number): void => {
    frame = requestAnimationFrame(tick);
    if (!replay || at - last < FRAME_MS - 2 || at - scrolled < SCROLL_REST_MS) return;
    // After a pause or a slow frame, go on from where it stopped.
    position += (Math.min(at - last, 100) / 1000) * (SPEED / replay.step);
    if (position >= replay.steps - 1) position = 0;
    last = at;
    draw(context, map, tracks, position, replay.steps);
    // Only now: before its first frame the opaque canvas is a black map.
    stage.dataset.replaying ??= "true";
    const time = local.format(Date.parse(replay.from) + position * replay.step * 1000);
    if (clock.textContent !== time) clock.textContent = time;
  };

  /** Runs only while it is wanted, loaded and on screen. */
  const update = (): void => {
    const run = wanted && visible && replay !== null;
    if (run && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    button.setAttribute("aria-label", wanted ? "Pause the simulation" : "Play the simulation");
    button.dataset.playing = String(wanted);
  };

  const fit = (): void => {
    // The layout size: the map is tilted, so its box on screen says little.
    const box = { width: stage.offsetWidth, height: stage.offsetHeight };
    const scale = Math.min(devicePixelRatio, 2, 1500 / Math.max(1, box.width));
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    if (replay && stage.dataset.replaying) draw(context, map, tracks, position, replay.steps);
  };

  const load = async (): Promise<void> => {
    try {
      const response = await fetch(stage.dataset.replay ?? "");
      if (!response.ok) throw new Error(String(response.status));
      replay = (await response.json()) as Replay;
      tracks = unpack(replay);
      await map.decode();
      // Start from the moment the still picture shows.
      position = Math.floor(replay.steps / 2);
      fit();
      new ResizeObserver(fit).observe(stage);
      update();
    } catch {
      button.hidden = true; // the still picture stays
    }
  };

  // There from the start, so tabbing through the page cannot pass it by.
  update();
  button.hidden = false;
  addEventListener("scroll", () => (scrolled = performance.now()), { passive: true });
  button.addEventListener("click", () => {
    wanted = !wanted;
    update();
  });
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      near.disconnect();
      void load();
    },
    { rootMargin: "300px" },
  );
  near.observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false;
    update();
  }).observe(stage);
}
