import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { themes } from "../artifacts/ts/themes";

const baseCss = readFileSync(new URL("../artifacts/css/poodle-tokens.css", import.meta.url), "utf8");
const themeCss = readFileSync(new URL("../artifacts/css/poodle-themes.css", import.meta.url), "utf8");
const layers = ["canvas", "surface", "panel", "elevated"] as const;

for (const [engine, browserType] of Object.entries({ chromium, webkit })) {
  test(`${engine} paints authored theme layers at full contrast`, async () => {
    const browser = await browserType.launch();
    try {
      const page = await browser.newPage();
      await page.setContent(`<style>${baseCss}\n${themeCss}</style><div id="sample"></div>`);
      for (const [name, theme] of [["", themes.iceberg], ...Object.entries(themes)] as const) {
        for (const layer of layers) {
          const expected = theme.overrides[`color.background.${layer}`];
          const actual = await page.evaluate(({ name, layer }) => {
            if (name) document.documentElement.dataset.theme = name;
            else delete document.documentElement.dataset.theme;
            document.documentElement.style.setProperty("--poodle-contrast", "1");
            const sample = document.querySelector<HTMLElement>("#sample")!;
            sample.style.backgroundColor = `var(--poodle-color-background-${layer})`;
            const canvas = document.createElement("canvas");
            const context = canvas.getContext("2d")!;
            context.fillStyle = getComputedStyle(sample).backgroundColor;
            context.fillRect(0, 0, 1, 1);
            return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
          }, { name, layer });
          const rgb = expected.match(/[\da-f]{2}/gi)!.map((part) => parseInt(part, 16));
          for (let channel = 0; channel < 3; channel++) {
            expect(Math.abs(actual[channel] - rgb[channel]), `${name || ":root"} ${layer}: ${actual} vs ${expected}`).toBeLessThanOrEqual(1);
          }
        }
      }
    } finally {
      await browser.close();
    }
  });
}
