/** What the Flight Tracker picture shows, and where a position falls on it. */

/** Southern Scandinavia. Zoom is the app's own (256 px tiles). */
export const VIEW = { lat: 57.4, lon: 14.6, zoom: 6.5 };
export const WIDTH = 1440;
export const HEIGHT = 900;

/** Web Mercator, as 0..1 of the world. */
const mercator = (lat, lon) => {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [lon / 360 + 0.5, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
};
const WORLD = 256 * 2 ** VIEW.zoom;
const CENTRE = mercator(VIEW.lat, VIEW.lon);

/** Kilometres per pixel in the middle of the picture. */
export const KM_PER_PX = (40075 * Math.cos((VIEW.lat * Math.PI) / 180)) / WORLD;

/** A position in pixels on the picture. */
export const project = (lat, lon) => {
  const [x, y] = mercator(lat, lon);
  return [(x - CENTRE[0]) * WORLD + WIDTH / 2, (y - CENTRE[1]) * WORLD + HEIGHT / 2];
};
