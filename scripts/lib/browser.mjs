/** What the capture scripts share: a Chromium, and PNG frames scaled down to WebP. */
import { rename, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

export const launch = () =>
  chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--hide-scrollbars", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

/** Scales a PNG to width x height (null for one of them keeps its shape), encodes it as WebP and writes it in one step. */
export async function saveWebp(browser, png, file, width, height, quality) {
  const page = await browser.newPage();
  try {
    const encoded = await page.evaluate(
      async ({ src, width, height, quality }) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        width ??= Math.round((height * image.naturalWidth) / image.naturalHeight);
        height ??= Math.round((width * image.naturalHeight) / image.naturalWidth);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, width, height);
        return canvas.toDataURL("image/webp", quality);
      },
      { src: `data:image/png;base64,${png.toString("base64")}`, width, height, quality },
    );
    const bytes = Buffer.from(encoded.split(",")[1], "base64");
    await writeFile(`${file}.tmp`, bytes);
    await rename(`${file}.tmp`, file);
    return bytes.length;
  } finally {
    await page.close();
  }
}
