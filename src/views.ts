/**
 * Where the camera stands for each part of the page. A section names its view
 * in `data-view`; scrolling flies between them (src/airspace.ts).
 *
 * The map is one unit wide and 0.625 high, north at y = 0. `h` is the height
 * above it, `tilt` how far the camera looks down (0 is the horizon, 1.57 is
 * straight down). `f`, `cx` and `cy` are the focal length and the point the
 * camera aims at, as shares of the screen.
 */
export interface View {
  x: number;
  y: number;
  h: number;
  tilt: number;
  f: number;
  cx: number;
  cy: number;
  /** How quickly the ground fades with distance. */
  haze: number;
  /** City lights, 0 to 1. */
  city: number;
  /** Where the lock looks for an aircraft, as shares of the screen: between the words. */
  fx: number;
  fy: number;
  /** Whether there is a lock on the traffic here, 0 to 1. A framed picture has its own. */
  lock: number;
}

/** [upright screens, wide screens] */
export const VIEWS: Record<string, [View, View]> = {
  top: [
    { x: 0.575, y: 0.56, h: 0.175, tilt: 0.42, f: 0.74, cx: 0.5, cy: 0.63, haze: 1.35, city: 0, fx: 0.5, fy: 0.55, lock: 1 },
    { x: 0.53, y: 0.56, h: 0.135, tilt: 0.36, f: 1, cx: 0.62, cy: 0.74, haze: 1.35, city: 0, fx: 0.68, fy: 0.6, lock: 1 },
  ],
  flight: [
    { x: 0.625, y: 0.4, h: 0.15, tilt: 0.62, f: 0.8, cx: 0.5, cy: 0.5, haze: 0.7, city: 0, fx: 0.5, fy: 0.34, lock: 1 },
    { x: 0.56, y: 0.42, h: 0.16, tilt: 0.66, f: 0.95, cx: 0.66, cy: 0.6, haze: 0.7, city: 0, fx: 0.66, fy: 0.5, lock: 1 },
  ],
  dinner: [
    { x: 0.655, y: 0.178, h: 0.07, tilt: 1.3, f: 0.8, cx: 0.5, cy: 0.45, haze: 0.2, city: 1, fx: 0.5, fy: 0.4, lock: 0 },
    { x: 0.65, y: 0.178, h: 0.075, tilt: 1.3, f: 0.95, cx: 0.34, cy: 0.5, haze: 0.2, city: 1, fx: 0.4, fy: 0.5, lock: 0 },
  ],
  switchyard: [
    { x: 0.47, y: 0.42, h: 0.1, tilt: 0.95, f: 0.8, cx: 0.5, cy: 0.5, haze: 0.8, city: 0, fx: 0.5, fy: 0.4, lock: 0 },
    { x: 0.5, y: 0.42, h: 0.11, tilt: 0.95, f: 0.95, cx: 0.5, cy: 0.5, haze: 0.8, city: 0, fx: 0.5, fy: 0.5, lock: 0 },
  ],
  sunhouse: [
    { x: 0.52, y: 0.5, h: 0.05, tilt: 0.45, f: 0.75, cx: 0.5, cy: 0.5, haze: 1.2, city: 0, fx: 0.5, fy: 0.4, lock: 0 },
    { x: 0.52, y: 0.5, h: 0.05, tilt: 0.45, f: 0.9, cx: 0.5, cy: 0.5, haze: 1.2, city: 0, fx: 0.5, fy: 0.5, lock: 0 },
  ],
  "vim-quest": [
    { x: 0.6, y: 0.45, h: 0.025, tilt: 0.25, f: 0.7, cx: 0.5, cy: 0.5, haze: 1.6, city: 0.15, fx: 0.5, fy: 0.4, lock: 0 },
    { x: 0.6, y: 0.45, h: 0.025, tilt: 0.25, f: 0.85, cx: 0.5, cy: 0.5, haze: 1.6, city: 0.15, fx: 0.5, fy: 0.5, lock: 0 },
  ],
  signoff: [
    { x: 0.56, y: 0.37, h: 0.006, tilt: -0.1, f: 0.62, cx: 0.5, cy: 0.74, haze: 2.2, city: 0.3, fx: 0.5, fy: 0.6, lock: 1 },
    { x: 0.56, y: 0.37, h: 0.006, tilt: -0.1, f: 0.8, cx: 0.6, cy: 0.72, haze: 2.2, city: 0.3, fx: 0.66, fy: 0.5, lock: 1 },
  ],
};
