/**
 * The airspace behind the page: Scandinavia as a dark red relief, with invented
 * traffic above it. Scrolling moves the camera from one section's view to the
 * next (src/views.ts); nothing in the page itself is pinned.
 *
 * It spares the battery: at most 30 pictures a second unless the page is being
 * scrolled, none at all while the tab is hidden, while only opaque sections are
 * on screen, or while the traffic is paused. Without WebGL 2, without
 * JavaScript or with reduced motion, the pictures in the HTML stay instead.
 */
import { GROUND_VERTEX, groundFragment, MARK_VERTEX, markFragment, TRAIL_FRAGMENT, TRAIL_VERTEX } from "./shaders.js";
import { VIEWS, type View } from "./views.js";

type Point = [x: number, y: number, h: number];

interface Track {
  points: Point[];
  /** Steps from the start of the loop to the moment the page opens. */
  phase: number;
}

interface Replay {
  grid: number;
  tracks: (string | number)[][];
}

/** The moment on the traffic's clock that the still pictures show, in steps. */
const OPENING = 14.6;
const STEPS_PER_SECOND = 0.4;
/** Steps between a landing and the same track starting over. */
const GAP = 8;
/** Points between two known positions on a trail. */
const FINE = 3;
const IDLE_MS = 1000 / 31;
const MAX_PIXELS = 3.4e6;

/** Longitude and latitude to the map's own coordinates (Mercator). */
const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const Y_SCALE = (0.456 - 0.12) / (mercator(59.65) - mercator(55.62));
const place = (lon: number, lat: number): [number, number] => [
  0.6485 + (lon - 17.92) * 0.04488,
  0.12 + (mercator(59.65) - mercator(lat)) * Y_SCALE,
];

const AIRPORTS: [x: number, y: number, name: string][] = [
  [0.6485, 0.12, "ARN"], [0.6495, 0.146, ""], [0.343, 0.0715, "OSL"], [0.396, 0.2885, "GOT"],
  [0.412, 0.456, "CPH"], [0.963, 0.06, "HEL"], [0.955, 0.14, "TLL"], [0.919, 0.3515, "RIX"],
  [0.673, 0.553, "GDN"], [0.294, 0.61, "HAM"], [0.081, 0.062, "BGO"], [0.0985, 0.187, "SVG"],
];
const NAMES = AIRPORTS.map(([, , name]) => name).filter(Boolean);

/** The larger towns the dinner view flies over: where they are, and how wide. */
const CITIES: number[] = (
  [
    [18.06, 59.32, 0.0072], [17.95, 59.38, 0.0042], [18.1, 59.24, 0.004], [17.63, 59.2, 0.003],
    [17.64, 59.86, 0.0034], [16.55, 59.61, 0.0034], [16.51, 59.37, 0.0028], [17.01, 58.75, 0.0024],
    [16.19, 58.59, 0.0034], [18.7, 59.76, 0.002], [15.21, 59.27, 0.0036], [17.05, 59.38, 0.0018],
  ] as const
).flatMap(([lon, lat, wide]) => [...place(lon, lat), wide]);

const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function heightColour(h: number): [number, number, number] {
  const k = Math.min(1, h / 0.05);
  const [a, b, t] = k < 0.4
    ? ([[1, 0.275, 0.376], [1, 0.714, 0.235], k / 0.4] as const)
    : ([[1, 0.714, 0.235], [0.208, 0.851, 0.961], (k - 0.4) / 0.6] as const);
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

/** Gives the flat tracks a height: they climb from and sink to the airports they touch. */
function readTracks({ grid, tracks }: Replay): Track[] {
  const byAirport = (p: number[]) => AIRPORTS.some(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 0.03);
  return tracks.map((packed, n) => {
    const [first, ...deltas] = (typeof packed[0] === "string" ? packed.slice(1) : packed) as number[];
    let x = 0;
    let y = 0;
    const flat: [number, number][] = [];
    for (let i = 0; i < deltas.length; i += 2) {
      x += deltas[i];
      y += deltas[i + 1];
      flat.push([x / grid, (y / grid) * 0.625]);
    }
    const [start, end] = [flat[0], flat[flat.length - 1]];
    const cruise = 0.052 + (((n * 37) % 10) / 10) * 0.034;
    const climb = (p: number[], from: number[]) => ease(Math.hypot(p[0] - from[0], p[1] - from[1]) / 0.17);
    const [departs, lands] = [byAirport(start), byAirport(end)];
    return {
      phase: -first,
      points: flat.map((p) => {
        const share = Math.min(departs ? climb(p, start) : 1, lands ? climb(p, end) : 1);
        return [p[0], p[1], Math.max(0.0008, share * cruise)];
      }),
    };
  });
}

const along = (points: Point[], step: number): Point => {
  const i = Math.max(0, Math.min(points.length - 2, Math.floor(step)));
  const t = Math.max(0, Math.min(1, step - i));
  return [mix(points[i][0], points[i + 1][0], t), mix(points[i][1], points[i + 1][1], t), mix(points[i][2], points[i + 1][2], t)];
};

/** Every trail in one triangle strip, joined by triangles without an area. */
function trailMesh(tracks: Track[]) {
  const out: number[] = [];
  for (const { points, phase } of tracks) {
    const length = points.length - 1;
    const count = length * FINE;
    const vertex = (i: number, side: number) => {
      const at = (j: number) => along(points, Math.max(0, Math.min(count, j)) / FINE);
      out.push(...at(i - 1), ...at(i), ...at(i + 1), i / FINE, side, phase, length);
    };
    vertex(0, -1);
    for (let i = 0; i <= count; i++) {
      vertex(i, -1);
      vertex(i, 1);
    }
    vertex(count, 1);
  }
  return new Float32Array(out);
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source.replaceAll("GAP", GAP.toFixed(1)));
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
    if (gl.isContextLost()) return null;
    const log = gl.getAttachedShaders(made)?.map((shader) => gl.getShaderInfoLog(shader)).join("\n");
    throw new Error(`airspace: ${gl.getProgramInfoLog(made)}\n${log}`);
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(made),
    at: (name: string) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name));
      return places.get(name)!;
    },
  };
}

/** Numbers per mark: place (4), direction and kind (3), colour (4). */
const MARK = 11;
const LABEL_WIDE = 40;
const LABEL_HIGH = 16;

type Painter = { draw(view: View, now: number, width: number, height: number, scale: number): void };

function painter(gl: WebGL2RenderingContext, land: HTMLImageElement, tracks: Track[]): Painter | null {
  const ground = program(gl, GROUND_VERTEX, groundFragment(CITIES.length / 3));
  const trail = program(gl, TRAIL_VERTEX, TRAIL_FRAGMENT);
  const mark = program(gl, MARK_VERTEX, markFragment(NAMES.length));
  if (!ground || !trail || !mark) return null;

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, land);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // The airports' names, one under the other.
  const text = document.createElement("canvas");
  text.width = LABEL_WIDE * 3;
  text.height = LABEL_HIGH * 3 * NAMES.length;
  const pen = text.getContext("2d")!;
  pen.scale(3, 3);
  pen.font = "12px B612, sans-serif";
  pen.textBaseline = "middle";
  pen.fillStyle = "#fff";
  NAMES.forEach((name, i) => pen.fillText(name, 0, LABEL_HIGH * (i + 0.5)));
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, text);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const attributes = (sizes: number[], perInstance: boolean) => {
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
      if (perInstance) gl.vertexAttribDivisor(i, 1);
      offset += size * 4;
    });
  };
  const nothing = gl.createVertexArray();
  const mesh = trailMesh(tracks);
  const trails = gl.createVertexArray();
  gl.bindVertexArray(trails);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  attributes([3, 3, 3, 4], false);

  const marks = new Float32Array((tracks.length * 4 + AIRPORTS.length * 2) * MARK);
  const markArray = gl.createVertexArray();
  const markBuffer = gl.createBuffer();
  gl.bindVertexArray(markArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, markBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, marks.byteLength, gl.DYNAMIC_DRAW);
  attributes([4, 3, 4], true);

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    draw(view, now, width, height, scale) {
      const [sin, cos] = [Math.sin(view.tilt), Math.cos(view.tilt)];
      const f = view.f * height;
      const [cx, cy] = [view.cx * width, view.cy * height];
      const project = (x: number, y: number, h: number): Point | null => {
        const north = view.y - y;
        const up = h - view.h;
        const w = north * cos - up * sin;
        return w < 0.012 ? null : [cx + (f * (x - view.x)) / w, cy - (f * (up * cos + north * sin)) / w, w];
      };
      const aim = (shader: NonNullable<typeof ground>) => {
        shader.use();
        gl.uniform3f(shader.at("uCam"), view.x, view.y, view.h);
        gl.uniform4f(shader.at("uAim"), sin, cos, f, view.haze);
        gl.uniform2f(shader.at("uCentre"), cx, cy);
        gl.uniform2f(shader.at("uSize"), width, height);
      };

      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      aim(ground);
      gl.uniform1i(ground.at("uLand"), 0);
      gl.uniform1f(ground.at("uScale"), scale);
      gl.uniform1f(ground.at("uCity"), view.city);
      gl.uniform3fv(ground.at("uCities"), CITIES);
      gl.bindVertexArray(nothing);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      aim(trail);
      gl.uniform1f(trail.at("uNow"), now);
      gl.bindVertexArray(trails);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, mesh.length / 13);

      let count = 0;
      const add = (x: number, y: number, a: number, b: number, ux: number, uy: number, kind: number, rgb: readonly number[], alpha: number) =>
        marks.set([x, y, a, b, ux, uy, kind, rgb[0], rgb[1], rgb[2], alpha], MARK * count++);
      const planes: { at: Point; ahead: Point; below: Point; rgb: number[]; seen: number }[] = [];
      for (const { points, phase } of tracks) {
        const length = points.length - 1;
        const loop = length + GAP;
        const flown = (((now + phase) % loop) + loop) % loop;
        if (flown >= length) continue;
        const here = along(points, flown);
        const next = flown + 0.3 <= length ? along(points, flown + 0.3) : null;
        const back = next ? here : along(points, flown - 0.3);
        const at = project(...here);
        const [from, to] = [project(...back), project(...(next ?? here))];
        const below = project(here[0], here[1], 0);
        if (!at || !below || !from || !to || at[0] < -40 || at[0] > width + 40) continue;
        const seen = Math.min(1, flown / 0.8, (length - flown) / 0.8);
        planes.push({ at, below, rgb: heightColour(here[2]), seen, ahead: [to[0] - from[0], to[1] - from[1], 0] });
      }
      planes.sort((a, b) => b.at[2] - a.at[2]);
      for (const { at, below, rgb, seen } of planes) {
        const drop = Math.hypot(below[0] - at[0], below[1] - at[1]) || 1;
        add((at[0] + below[0]) / 2, (at[1] + below[1]) / 2, drop / 2, 0.45, (below[0] - at[0]) / drop, (below[1] - at[1]) / drop, 1, rgb, seen);
        const r = 1.1 * Math.min(3, 0.6 / at[2]);
        add(below[0], below[1], r * 2, r * mix(0.8, 2, Math.max(0, sin) ** 2), 1, 0, 2, rgb, 0.5 * seen);
      }
      for (const { at, rgb, seen } of planes) {
        const r = Math.min(26, 9 / at[2]);
        add(at[0], at[1], r, r, 1, 0, 0, rgb, 0.42 * seen);
      }
      for (const { at, ahead, rgb, seen } of planes) {
        const l = Math.hypot(ahead[0], ahead[1]) || 1;
        const r = Math.max(2.4, Math.min(11, 3.6 / at[2]));
        add(at[0], at[1], r, r * 0.62, ahead[0] / l, ahead[1] / l, 3, rgb, seen);
      }
      // Low over the ground, and over the city, the names would only be in the way.
      const named = ease((view.h - 0.04) / 0.03) * Math.max(0, 1 - 2 * view.city);
      for (const [x, y, name] of AIRPORTS) {
        const p = project(x, y, 0);
        if (!name || !named || !p || p[0] > width - 34 || p[0] < 4) continue;
        add(p[0], p[1], 5, 5 * mix(0.45, 1, Math.max(0, sin) ** 2), 1, 0, 4, [1, 1, 1], named);
        add(p[0] + 10 + LABEL_WIDE / 2, p[1], LABEL_WIDE / 2, LABEL_HIGH / 2, 1, 0, 5 + NAMES.indexOf(name), [1, 1, 1], named);
      }

      mark.use();
      gl.uniform2f(mark.at("uSize"), width, height);
      gl.uniform1f(mark.at("uScale"), scale);
      gl.uniform1i(mark.at("uText"), 1);
      gl.bindVertexArray(markArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, markBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, marks, 0, count * MARK);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    },
  };
}

/** Between two views: straight, except that the height changes by a constant share. */
const between = (a: View, b: View, t: number): View => ({
  x: mix(a.x, b.x, t),
  y: mix(a.y, b.y, t),
  h: a.h * (b.h / a.h) ** t,
  tilt: mix(a.tilt, b.tilt, t),
  f: mix(a.f, b.f, t),
  cx: mix(a.cx, b.cx, t),
  cy: mix(a.cy, b.cy, t),
  haze: mix(a.haze, b.haze, t),
  city: mix(a.city, b.city, t),
});

async function load(canvas: HTMLCanvasElement) {
  const land = new Image();
  land.src = canvas.dataset.land!;
  const [replay] = await Promise.all([
    fetch(canvas.dataset.tracks!).then((response) => {
      if (!response.ok) throw new Error(`${response.status}`);
      return response.json() as Promise<Replay>;
    }),
    land.decode(),
    document.fonts.load("12px B612"),
  ]);
  return { land, tracks: readTracks(replay) };
}

/** Starts the scene. False when the still pictures have to do. */
export async function initAirspace(): Promise<boolean> {
  const root = document.documentElement;
  const canvas = document.querySelector<HTMLCanvasElement>("canvas.airspace");
  if (!canvas || matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return false;

  let assets: Awaited<ReturnType<typeof load>>;
  try {
    assets = await load(canvas);
  } catch {
    return false;
  }
  let paint = painter(gl, assets.land, assets.tracks);
  if (!paint) return false;

  const sections = [...document.querySelectorAll<HTMLElement>("[data-view]")];
  const buttons = [...document.querySelectorAll<HTMLButtonElement>(".pause")];
  const onScreen = new Set<Element>();
  let stops: { at: number; view: View }[] = [];
  let [width, height, sharpness, scale] = [0, 0, Infinity, 1];
  let [now, camera, moving, before, painted] = [OPENING, NaN, 0, 0, 0];
  let paused = false;
  let frame = 0;

  const measure = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    scale = Math.min(devicePixelRatio || 1, 2, sharpness, Math.sqrt(MAX_PIXELS / (width * height)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const wide = width > height ? 1 : 0;
    const middle = innerHeight / 2;
    const last = root.scrollHeight - innerHeight;
    stops = sections.map((section) => {
      const box = section.getBoundingClientRect();
      const at = box.top + scrollY + box.height / 2 - middle;
      return { at: Math.max(0, Math.min(last, at)), view: VIEWS[section.dataset.view!][wide] };
    });
  };
  const viewAt = (y: number) => {
    const i = stops.findIndex(({ at }) => at > y);
    if (i === 0) return stops[0].view;
    if (i < 0) return stops[stops.length - 1].view;
    const [a, b] = [stops[i - 1], stops[i]];
    return between(a.view, b.view, ease((y - a.at) / (b.at - a.at)));
  };

  // A device that cannot keep up gets fewer pixels, within about a second. One
  // that is held back by something else (30 pictures a second in low power mode)
  // gets its pixels back. The middle value, so that one hiccup counts for little.
  let times: number[] = [];
  let [spent, was, sharper] = [0, 0, 0];
  const forget = () => {
    times = [];
    spent = 0;
  };
  const adapt = (ms: number) => {
    if (sharpness < 0) return;
    times.push(ms);
    spent += ms;
    if (times.length < 40 && spent < 1000) return;
    const typical = times.sort((a, b) => a - b)[times.length >> 1];
    forget();
    if (was && typical > was * 0.85) {
      sharpness = sharper;
      measure();
      sharpness = -1;
    } else if (typical > 21 && scale > 0.5) {
      [was, sharper] = [typical, scale];
      sharpness = Math.max(0.5, scale * (typical > 60 ? 0.5 : 0.75));
      measure();
    } else {
      was = 0;
    }
  };

  const tick = (time: number) => {
    frame = 0;
    if (!paint || document.hidden || !onScreen.size) {
      before = 0;
      return;
    }
    const passed = before ? time - before : 0;
    const steering = Math.abs(scrollY - camera) > 0.5;
    if (steering) moving = time;
    const lively = time - moving < 200;
    if (!lively && passed && time - painted < IDLE_MS - 4) {
      frame = requestAnimationFrame(tick);
      return;
    }
    if (lively && passed) adapt(passed);
    else forget();
    painted = time;
    before = time;
    if (!paused) now += (Math.min(passed, 100) / 1000) * STEPS_PER_SECOND;
    camera = steering && passed ? mix(camera, scrollY, 1 - Math.exp(-Math.min(passed, 100) / 70)) : scrollY;
    paint.draw(viewAt(camera), now, width, height, scale);
    root.dataset.frames = String(Number(root.dataset.frames ?? 0) + 1);
    if (!paused || lively) frame = requestAnimationFrame(tick);
    else before = 0;
  };
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  /** Draws at once: resizing a canvas empties it, and a pause must not leave it so. */
  const refit = () => {
    measure();
    if (paint) paint.draw(viewAt(scrollY), now, width, height, scale);
    wake();
  };

  const watch = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) onScreen[isIntersecting ? "add" : "delete"](target);
    // Coming back from an opaque section, the camera is already there.
    if (!frame) camera = NaN;
    wake();
    // A pixel in from the edges: a section that only touches the screen is not on it.
  }, { rootMargin: "-1px" });
  sections.forEach((section) => watch.observe(section));

  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener("click", () => {
      paused = !paused;
      for (const each of buttons) {
        each.setAttribute("aria-label", paused ? "Play the traffic" : "Pause the traffic");
        each.classList.toggle("is-paused", paused);
      }
      wake();
    });
  }
  addEventListener("scroll", wake, { passive: true });
  document.addEventListener("visibilitychange", wake);
  new ResizeObserver(refit).observe(document.body);
  new ResizeObserver(refit).observe(canvas);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    paint = null;
    root.classList.replace("flying", "still");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    paint = painter(gl, assets.land, assets.tracks);
    root.classList.replace("still", "flying");
    refit();
  });

  refit();
  root.classList.add("flying");
  return true;
}
