/**
 * Turns a daylight picture of a game into the same place at night, so that it
 * belongs under the scene on the page: pale and blue surfaces go dark, and
 * whatever has a strong colour of its own keeps it and glows. Nothing is drawn
 * in or taken out.
 */
export async function atNight(browser, picture, mime = "image/png") {
  const page = await browser.newPage();
  try {
    const url = await page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      const canvas = () => Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
      const ramp = (from, to, value) => {
        const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
        return t * t * (3 - 2 * t);
      };
      const night = canvas();
      night.drawImage(image, 0, 0);
      const base = night.getImageData(0, 0, width, height);
      const lit = new ImageData(width, height);
      for (let i = 0; i < base.data.length; i += 4) {
        const rgb = [base.data[i] / 255, base.data[i + 1] / 255, base.data[i + 2] / 255];
        const [r, g, b] = rgb;
        const top = Math.max(r, g, b);
        const strength = top ? (top - Math.min(r, g, b)) / top : 0;
        const light = 0.3 * r + 0.59 * g + 0.11 * b;
        const glow = ramp(0.5, 0.72, strength) * ramp(0.35, 0.65, top) * (b >= g ? 0.12 : 1);
        const dark = light ** 2;
        const moon = [0.02 + 0.2 * dark, 0.025 + 0.25 * dark, 0.05 + 0.4 * dark];
        rgb.forEach((own, c) => {
          base.data[i + c] = 255 * ((moon[c] + 0.1 * own * light) * (1 - glow) + own * glow);
          lit.data[i + c] = 255 * own * glow;
        });
        lit.data[i + 3] = 255;
      }
      night.putImageData(base, 0, 0);
      const lamps = canvas();
      lamps.putImageData(lit, 0, 0);
      night.globalCompositeOperation = "lighter";
      for (const [spread, share] of [[0.008, 0.14], [0.035, 0.4]]) {
        night.filter = `blur(${Math.round(spread * Math.max(width, height))}px)`;
        night.globalAlpha = share;
        night.drawImage(lamps.canvas, 0, 0);
      }
      return night.canvas.toDataURL("image/png");
    }, `data:${mime};base64,${picture.toString("base64")}`);
    return Buffer.from(url.split(",")[1], "base64");
  } finally {
    await page.close();
  }
}
