/**
 * The height the page is laid out for.
 *
 * Phone browsers slide their bars away while the reader scrolls. Some (Vivaldi
 * on iPhone, among others) resize the page itself when they do, so every unit
 * and media query that looks at the height changes in the middle of a scroll,
 * and all that is above the reader grows. So the height is taken once, and
 * again only when the window really changes: another width (rotation, split
 * view), or more height than bars take. Without JavaScript it is 100svh.
 */

/** More than the bars of any phone browser, in CSS pixels: Vivaldi's take about 160 on an iPhone. */
const BARS = 240;

/** `height` is what the page is laid out for; the scene draws `spare` more below it, for when the bars are gone. */
export const steady = { width: 0, height: 0, spare: 0 };

const root = document.documentElement;
const held: { media: string; hold(media: string): void }[] = [];

function find(sheet: CSSStyleSheet) {
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return; // Not ours: a browser extension's, say.
  }
  for (const rule of rules) {
    if (rule instanceof CSSMediaRule) held.push({ media: rule.media.mediaText, hold: (text) => (rule.media.mediaText = text) });
  }
}

function take(width: number, height: number, desktop: boolean) {
  Object.assign(steady, { width, height, spare: desktop ? 0 : BARS });
  root.style.setProperty("--h", `${height}px`);
  root.style.setProperty("--spare", `${steady.spare}px`);
  // The rules and picture sources that ask for the height get today's answer.
  // Paper has a size of its own, so in print they still ask.
  for (const { media, hold } of held) {
    const print = media.split(",").map((one) => `print and ${one.trim()}`);
    hold([matchMedia(media).matches ? "screen" : "not all", ...print].join(", "));
  }
}

function look() {
  const width = innerWidth;
  // 100svh in pixels (style.css): the height with the bars out, where the browser knows it.
  const height = parseFloat(getComputedStyle(root).minHeight) || innerHeight;
  // A window on a desk has no bars that slide, and follows the mouse, however narrow it is.
  // An iPad with a trackpad has the same pointer, but still the browsers of a phone: only those know a touch callout.
  const desktop = matchMedia("(hover: hover) and (pointer: fine)").matches && !CSS.supports("-webkit-touch-callout", "none");
  // The page opened without the bars. At its top nothing is above the reader, so there it can make room for them.
  const late = scrollY <= 0 && height < steady.height;
  if (width === steady.width && (height === steady.height || (!desktop && !late && Math.abs(height - steady.height) <= BARS))) return;
  if (width !== steady.width) return take(width, height, desktop);

  // Only the height: what the reader looks at stays where it is.
  const middle = height / 2;
  const reading = [...document.querySelectorAll(".view")].find((view) => view.getBoundingClientRect().bottom > middle);
  const top = reading?.getBoundingClientRect().top ?? 0;
  take(width, height, desktop);
  if (reading && scrollY > 0) scrollBy({ top: reading.getBoundingClientRect().top - top, behavior: "instant" });
}

export function holdSteady() {
  for (const sheet of document.styleSheets) find(sheet);
  for (const source of document.querySelectorAll<HTMLSourceElement>("source[media]")) {
    held.push({ media: source.media, hold: (text) => (source.media = text) });
  }
  held.splice(0, held.length, ...held.filter(({ media }) => /height|aspect|orientation/.test(media)));
  look();
  addEventListener("resize", look);
  addEventListener("scroll", () => scrollY <= 0 && look(), { passive: true });
}
