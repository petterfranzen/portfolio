/**
 * Where everything is on Dinner planner's house, for each shape of frame.
 * scripts/draw-dinner.mjs draws from it, and the smoke test checks with it that
 * no frame cuts a window or the list.
 *
 * A window is x, y, width, height, its dinner, what hangs on its wall and
 * whether it has curtains. Tonight's comes first.
 */
export const HOUSES = {
  wide: {
    width: 1500,
    height: 1000,
    files: [[1500, 0.82], [2400, 0.7]],
    windows: [
      [1130, 88, 290, 320, "noodles", "shelf"],
      [90, 88, 290, 320, "salad", "pans"],
      [437, 88, 290, 320, "stew", "clock", true],
      [783, 88, 290, 320, "fish", "picture"],
      [90, 545, 290, 320, "tacos", "shelf", true],
      [437, 545, 290, 320, "chicken", "picture"],
      [783, 545, 290, 320, "pizza", "pans", true],
    ],
    door: { x: 1172, y: 540, width: 206 },
    list: { x: 1214, y: 580, width: 126 },
    creeper: { x: 1454, y: 0, height: 1000, leaves: 44 },
  },
  square: {
    width: 1200,
    height: 1120,
    files: [[800, 0.8], [1200, 0.72], [1600, 0.7]],
    windows: [
      [780, 58, 285, 250, "noodles", "shelf"],
      [60, 58, 285, 250, "salad", "pans"],
      [420, 58, 285, 250, "stew", "", true],
      [60, 420, 285, 250, "fish", "picture"],
      [420, 420, 285, 250, "tacos", "clock", true],
      [60, 782, 285, 250, "chicken", ""],
      [420, 782, 285, 250, "pizza", "", true],
    ],
    door: { x: 802, y: 446, width: 242 },
    list: { x: 846, y: 488, width: 154 },
    creeper: { x: 1140, y: 0, height: 1120, leaves: 50 },
  },
  tall: {
    width: 800,
    height: 1125,
    files: [[800, 0.8], [1200, 0.7]],
    windows: [
      [60, 400, 325, 286, "noodles", "shelf"],
      [60, 52, 200, 262, "salad", "pans"],
      [300, 52, 200, 262, "stew", "", true],
      [540, 52, 200, 262, "fish", "picture"],
      [445, 400, 295, 286, "tacos", "clock", true],
      [60, 782, 200, 262, "chicken", ""],
      [300, 782, 200, 262, "pizza", "", true],
    ],
    door: { x: 560, y: 758, width: 162 },
    list: { x: 592, y: 778, width: 98 },
    creeper: { x: 776, y: 0, height: 1125, leaves: 50 },
  },
};

/** What must be seen whole, as [left, top, right, bottom]: the windows with their frames and sills, and the list. */
export function wholeParts({ windows, list }) {
  return [
    ...windows.map(([x, y, w, h]) => [x - 18, y - 14, x + w + 18, y + h + 28]),
    // Hung a little askew.
    [list.x - list.width * 0.09, list.y, list.x + list.width * 1.02, list.y + list.width * 1.53],
  ];
}
