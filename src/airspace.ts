/**
 * The airspace behind the page: Scandinavia as a dark red relief, with invented
 * traffic above it. Scrolling moves the camera from one section's view to the
 * next (src/views.ts); nothing in the page itself is pinned.
 *
 * A violet lock follows one aircraft at a time and draws where it goes next. It
 * is the machine's hand on the page: the pictures further down wear the same
 * corners (style.css), and pointing at an aircraft moves the lock there.
 *
 * It spares the battery: at most 30 pictures a second unless the page is being
 * scrolled, none at all while the tab is hidden or while a game's picture has
 * the screen. Without WebGL 2, without JavaScript or with reduced motion, the pictures in the HTML stay instead.
 */
import { GROUND_VERTEX, groundFragment, MARK_VERTEX, markFragment, TRAIL_FRAGMENT, TRAIL_VERTEX } from "./shaders.js";
import { steady } from "./steady.js";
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

const VIOLET = [0.647, 0.58, 1];
/** Half the lock's width in CSS pixels, and how long it takes to close, in ms. */
const LOCK = 23;
const LOCK_MS = 380;
/** The way ahead: how many dashes, and the steps from one to the next. */
const DASHES = 26;
const DASH = 0.3;
/** How often the lock looks for its aircraft's neighbours, in ms. */
const LOOK_MS = 2400;
/** How near an aircraft a pointer has to be, in CSS pixels. */
const REACH = 70;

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

interface Pointer {
  x: number;
  y: number;
}
interface Picture {
  view: View;
  /** The traffic's clock in steps, and the visitor's in ms. */
  now: number;
  time: number;
  width: number;
  /** What the views are composed for, and the canvas, which reaches below it. */
  height: number;
  deep: number;
  scale: number;
  /** An aircraft the visitor pointed at. */
  wish: Pointer | null;
  /** Nothing else will move, so the lock is drawn closed. */
  settled: boolean;
}
type Painter = { draw(picture: Picture): void };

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

  const marks = new Float32Array((tracks.length * 4 + AIRPORTS.length * 2 + DASHES + 4) * MARK);
  const markArray = gl.createVertexArray();
  const markBuffer = gl.createBuffer();
  gl.bindVertexArray(markArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, markBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, marks.byteLength, gl.DYNAMIC_DRAW);
  attributes([4, 3, 4], true);

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  /** The aircraft the lock is on, since when, and those it is linked to. */
  let [held, since, links, looked]: [number, number, number[], number] = [-1, 0, [], 0];
  /** The visitor chose it: then it may wander over the whole screen. */
  let chosen = false;

  return {
    draw({ view, now, time, width, height, deep, scale, wish, settled }) {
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
        gl.uniform2f(shader.at("uSize"), width, deep);
      };

      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      aim(ground);
      gl.uniform1i(ground.at("uLand"), 0);
      gl.uniform1f(ground.at("uScale"), scale);
      gl.uniform1f(ground.at("uHeight"), height);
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
      const planes: { id: number; flown: number; left: number; at: Point; ahead: Point; below: Point; rgb: number[]; seen: number }[] = [];
      for (const [id, { points, phase }] of tracks.entries()) {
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
        planes.push({ id, flown, left: length - flown, at, below, rgb: heightColour(here[2]), seen, ahead: [to[0] - from[0], to[1] - from[1], 0] });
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

      // The lock. It keeps its aircraft for as long as that is in the clear.
      const [fx, fy] = [view.fx * width, view.fy * height];
      const off = ({ at }: { at: Point }) => Math.hypot((at[0] - fx) / width, ((at[1] - fy) / height) * 1.6);
      const inside = ({ at }: { at: Point }) => at[0] > 0 && at[0] < width && at[1] > 0 && at[1] < height;
      const nearest = (list: typeof planes, far: (plane: (typeof planes)[number]) => number) =>
        list.reduce<(typeof planes)[number] | undefined>((best, plane) => (best && far(best) <= far(plane) ? best : plane), undefined);
      const take = (id: number) => {
        [held, since, looked] = [id, time, 0];
      };
      const shown = ease(view.lock * 2 - 1);
      let target = planes.find(({ id }) => id === held);
      if (!shown) {
        held = -1;
        target = undefined;
      } else {
        if (wish) {
          const far = ({ at }: { at: Point }) => Math.hypot(at[0] - wish.x, at[1] - wish.y);
          const wished = nearest(planes.filter((plane) => plane.left > 0.8 && far(plane) < REACH), far);
          if (wished && wished.id !== held) {
            take(wished.id);
            chosen = true;
            target = wished;
          }
        }
        if (!target || target.left < 0.6 || !inside(target) || (!chosen && off(target) > 0.38)) {
          const free = planes.filter((plane) => plane.left > 4 && plane.flown > 1 && inside(plane) && off(plane) < 0.3);
          // Rather a near one than a far one.
          target = nearest(free, (plane) => off(plane) + plane.at[2] * 0.25);
          take(target?.id ?? -1);
          chosen = false;
        }
      }
      if (target) {
        const { at, flown, left } = target;
        const closed = settled ? 1 : ease((time - since) / LOCK_MS);
        const line = (a: Point, b: Point, wide: number, alpha: number) => {
          const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (long > 0.5) add((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, long / 2, wide, (b[0] - a[0]) / long, (b[1] - a[1]) / long, 6, VIOLET, alpha * shown * closed);
        };
        // Where it goes next. The dashes lie still and the aircraft flies over them.
        const { points } = tracks[target.id];
        const first = Math.ceil(flown / DASH);
        for (let i = 0; i < DASHES * closed; i++) {
          const step = (first + i) * DASH;
          if (step + DASH / 2 > flown + left) break;
          const [a, b] = [project(...along(points, step)), project(...along(points, step + DASH / 2))];
          if (a && b && Math.hypot(a[0] - at[0], a[1] - at[1]) > LOCK) line(a, b, 1.4, 1 - i / DASHES);
        }
        // The traffic it has to keep clear of.
        if (!looked || time - looked > LOOK_MS) {
          looked = time || 1;
          const far = (plane: (typeof planes)[number]) => Math.hypot(plane.at[0] - at[0], plane.at[1] - at[1]);
          links = planes.filter((plane) => plane !== target && far(plane) > LOCK * 2 && far(plane) < height * 0.4)
            .sort((a, b) => far(a) - far(b)).slice(0, 3).map(({ id }) => id);
        }
        for (const other of planes) if (links.includes(other.id)) line(at, other.at, 0.6, 0.6 * other.seen);
        const r = LOCK * mix(3.2, 1, closed);
        add(at[0], at[1], r, r, 1, 0, 5, VIOLET, shown * closed);
        target.rgb = [1, 1, 1];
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
        add(p[0] + 10 + LABEL_WIDE / 2, p[1], LABEL_WIDE / 2, LABEL_HIGH / 2, 1, 0, 7 + NAMES.indexOf(name), [1, 1, 1], named);
      }

      mark.use();
      gl.uniform2f(mark.at("uSize"), width, deep);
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
  fx: mix(a.fx, b.fx, t),
  fy: mix(a.fy, b.fy, t),
  lock: mix(a.lock, b.lock, t),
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
  let stops: { at: number; view: View; rests: boolean }[] = [];
  let [width, height, deep, sharpness, scale] = [0, 0, 0, Infinity, 1];
  // Where the camera is, in stops: 1.5 is halfway from the second to the third.
  let [now, camera, moving, before, painted] = [OPENING, NaN, 0, 0, 0];
  let wish: Pointer | null = null;
  let frame = 0;

  const measure = () => {
    width = canvas.clientWidth;
    height = steady.height;
    deep = canvas.clientHeight;
    scale = Math.min(devicePixelRatio || 1, 2, sharpness, Math.sqrt(MAX_PIXELS / (width * deep)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(deep * scale);
    const wide = width > height ? 1 : 0;
    const middle = height / 2;
    const last = root.scrollHeight - height - steady.spare;
    stops = sections.map((section) => {
      const box = section.getBoundingClientRect();
      const at = box.top + scrollY + box.height / 2 - middle;
      return { at: Math.max(0, Math.min(last, at)), rests: section.matches(".game, .few"), view: VIEWS[section.dataset.view!][wide] };
    });
  };
  const placeAt = (y: number) => {
    const i = stops.findIndex(({ at }) => at > y);
    if (i === 0) return 0;
    if (i < 0) return stops.length - 1;
    return i - 1 + (y - stops[i - 1].at) / (stops[i].at - stops[i - 1].at);
  };
  const viewAt = (place: number) => {
    const i = Math.min(Math.floor(place), stops.length - 2);
    return between(stops[i].view, stops[i + 1].view, ease(place - i));
  };

  /** The games' framed pictures have the screen: the traffic behind it can wait. */
  const resting = () =>
    stops.reduce((a, b) => (Math.abs(b.at - scrollY) < Math.abs(a.at - scrollY) ? b : a)).rests;
  const show = (time: number, settled: boolean) => {
    root.dataset.camera = camera.toFixed(2);
    paint?.draw({ view: viewAt(camera), now, time, width, height, deep, scale, wish, settled });
    wish = null;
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
    if (!paint || document.hidden) {
      before = 0;
      return;
    }
    const passed = before ? time - before : 0;
    const place = placeAt(scrollY);
    const steering = Math.abs(place - camera) > 0.0005;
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
    now += (Math.min(passed, 100) / 1000) * STEPS_PER_SECOND;
    camera = steering ? mix(camera, place, 1 - Math.exp(-Math.min(passed || 16, 100) / 70)) : place;
    const still = !lively && resting();
    show(time, still);
    root.dataset.frames = String(Number(root.dataset.frames ?? 0) + 1);
    if (!still) frame = requestAnimationFrame(tick);
    else before = 0;
  };
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  /** Draws at once: resizing a canvas empties it. The camera then flies to its new place. */
  const refit = () => {
    measure();
    if (Number.isNaN(camera)) camera = placeAt(scrollY);
    show(performance.now(), false);
    wake();
  };

  // Pointing at an aircraft, or tapping it, puts the lock on it.
  const point = ({ clientX, clientY }: PointerEvent) => {
    wish = { x: clientX, y: clientY };
    wake();
  };
  addEventListener("pointermove", (event) => event.pointerType === "mouse" && point(event), { passive: true });
  addEventListener("pointerdown", point, { passive: true });

  addEventListener("scroll", wake, { passive: true });
  document.addEventListener("visibilitychange", wake);
  new ResizeObserver(refit).observe(document.body);
  new ResizeObserver(refit).observe(canvas);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    paint = null;
    root.classList.remove("flying");
    root.classList.add("still", "lost");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    paint = painter(gl, assets.land, assets.tracks);
    root.classList.remove("still", "lost");
    root.classList.add("flying");
    refit();
  });

  refit();
  root.classList.add("flying");
  return true;
}
