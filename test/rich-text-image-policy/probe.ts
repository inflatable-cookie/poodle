import { isUnparsedObject, parseObject } from "../fixtures/json";
import { requireValue } from "../fixtures/require-value";
import type { BrowserType, Page } from "playwright";

import {
  check,
  deadline,
  failureCount,
  finish,
  rewindFailures,
  selectedEngines,
  withBrowser,
  withPreviews,
} from "../browser-probe";
import { specimenUrl } from "../visual/capture";
import { SMOKE_AXES } from "../visual/config";
import type { Framework } from "../visual/config";

/**
 * Headless Chromium + WebKit proof for the RichTextEditor Image Policy
 * specimen (g18.014):
 *
 *   effigy test:rich-text-image-policy
 *
 * jsdom cannot prove the two things this task exists for: that the seeded and
 * inserted fixtures actually decode and paint (non-zero `naturalWidth` and a
 * non-zero box), and that the host-owned async request inserts exactly one
 * image at the selection retained when Insert image was pressed even though
 * the caret moves before the picker resolves. Both real previews are driven
 * through their public `#components/rich-text-editor` routes, and every
 * network request is recorded so the offline fixture claim is checked rather
 * than assumed.
 */

const engines = selectedEngines();

interface Geometry {
  complete: boolean;
  naturalWidth: number;
  naturalHeight: number;
  width: number;
  height: number;
  alt: string | null;
  src: string | null;
}

async function readImages(page: Page): Promise<Array<Geometry>> {
  return page.evaluate(() => {
    const frame = document.querySelector("[data-part='image-policy-editor']");
    if (!frame) {
      return [];
    }
    return [...frame.querySelectorAll("img")].map((image) => {
      const rect = image.getBoundingClientRect();
      return {
        complete: image.complete,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        alt: image.getAttribute("alt"),
        src: image.getAttribute("src"),
      };
    });
  });
}

function describe(image: Geometry): string {
  return `alt=${JSON.stringify(image.alt)} natural=${image.naturalWidth}x${image.naturalHeight} box=${image.width}x${image.height}`;
}

function loaded(image: Geometry): boolean {
  return (
    image.complete &&
    image.naturalWidth > 0 &&
    image.naturalHeight > 0 &&
    image.width > 0 &&
    image.height > 0
  );
}

async function hostNodes(page: Page) {
  const text = await page.evaluate(
    () => document.querySelector("[data-part='image-host-document']")?.textContent ?? "",
  );
  const { content } = parseObject(text, "image-policy host document");
  if (!Array.isArray(content) || !content.every(isUnparsedObject)) {
    throw new Error("Image-policy host document has invalid content");
  }
  return content;
}

function paragraphText(value: unknown): string {
  if (!Array.isArray(value)) {
    return "";
  }
  return value
    .map((node: unknown) =>
      isUnparsedObject(node) && typeof node.text === "string" ? node.text : "",
    )
    .join("");
}

function isExternal(url: string, base: string): boolean {
  if (url.startsWith(base) || url.startsWith("data:") || url.startsWith("blob:")) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

async function runSpecimen(page: Page, base: string, framework: Framework): Promise<void> {
  console.log(`\n${framework}`);
  const requests: Array<string> = [];
  const imageRequests: Array<string> = [];
  page.on("request", (request) => {
    requests.push(request.url());
    if (request.resourceType() === "image") {
      imageRequests.push(request.url());
    }
  });

  await page.goto(specimenUrl(base, "rich-text-editor", SMOKE_AXES[0]), { waitUntil: "load" });
  const frame = page.locator("[data-part='image-policy-editor']");
  const toggle = page.locator("[data-part='images-toggle']");
  await toggle.waitFor({ state: "visible", timeout: 60_000 });
  await frame.locator(".ProseMirror").waitFor({ state: "visible", timeout: 60_000 });

  // Images on: the seeded fixture must decode and paint, not merely exist.
  await toggle.click();
  await frame.locator("img").first().waitFor({ state: "visible", timeout: 30_000 });
  const seeded = await readImages(page);
  const seededImage = requireValue(seeded[0], "seeded image");
  check(
    `${framework}: exactly one seeded image is mounted`,
    seeded.length === 1,
    `${seeded.length}`,
  );
  check(
    `${framework}: seeded fixture decodes`,
    seeded.length === 1 && loaded(seededImage),
    describe(seededImage),
  );
  check(
    `${framework}: seeded fixture is the 96x48 offline raster`,
    seeded.length === 1 && seededImage.naturalWidth === 96 && seededImage.naturalHeight === 48,
    describe(seededImage),
  );
  check(
    `${framework}: seeded fixture matches the host document`,
    seeded.length === 1 && seededImage.alt === "Revenue chart",
    describe(seededImage),
  );
  const insert = frame.locator("[data-command='insert-image'] button");
  check(`${framework}: images on admits the Insert image command`, (await insert.count()) === 1);

  // Plant a real caret at the end of the last paragraph, press Insert image,
  // and resolve the request from the modal picker. The insertion must land
  // at the original selection after focus moves into the picker.
  const paragraphs = frame.locator(".ProseMirror p");
  const paragraphCount = await paragraphs.count();
  await paragraphs.nth(paragraphCount - 1).click();
  await page.keyboard.press("End");
  const planted = await hostNodes(page);
  const targetIndex = planted.length - 1;
  const targetText = paragraphText(
    requireValue(planted[targetIndex], "selection paragraph").content,
  );

  await insert.click();
  const pending = await page
    .waitForFunction(
      () =>
        document.querySelector("[data-command='insert-image'] button")?.hasAttribute("disabled") ===
        true,
      undefined,
      { timeout: 5000, polling: 16 },
    )
    .then(() => true)
    .catch(() => false);
  check(`${framework}: an in-flight request disables Insert image`, pending);

  await page.locator("[data-part='image-picker-insert'] button").click();
  await page
    .waitForFunction(
      () => document.querySelectorAll("[data-part='image-policy-editor'] img").length === 2,
      undefined,
      { timeout: 15_000 },
    )
    .catch(() => {});

  const inserted = await readImages(page);
  check(
    `${framework}: one click inserts exactly one more image`,
    inserted.length === 2,
    `${inserted.length}`,
  );
  const picked = requireValue(inserted[1], "host-picked image");
  check(`${framework}: inserted fixture decodes`, loaded(picked), describe(picked));
  check(
    `${framework}: inserted fixture is the host-picked 96x48 raster`,
    picked.naturalWidth === 96 &&
      picked.naturalHeight === 48 &&
      picked.alt === "Revenue chart (host pick)",
    describe(picked),
  );
  check(
    `${framework}: inserted fixture is visibly distinct from the seeded one`,
    picked.src !== seeded[0]?.src,
  );

  const nodes = await hostNodes(page);
  const imageIndexes = nodes
    .map((node, index) => (node.type === "image" ? index : -1))
    .filter((index) => index >= 0);
  check(
    `${framework}: the host document carries exactly two image nodes`,
    imageIndexes.length === 2,
    `${imageIndexes.length}`,
  );
  const insertedIndex = imageIndexes[1] ?? -1;
  check(
    `${framework}: insertion lands after the seeded image, not at the fallback start`,
    insertedIndex > requireValue(imageIndexes[0], "seeded image index"),
    `indexes=${imageIndexes.join(",")}`,
  );
  const beforeInsert = nodes[insertedIndex - 1];
  check(
    `${framework}: insertion follows the planted selection's paragraph exactly`,
    beforeInsert?.type === "paragraph" && beforeInsert === nodes[targetIndex],
    `before="${beforeInsert?.type}" target=${targetIndex} inserted=${insertedIndex}`,
  );
  check(
    `${framework}: the planted paragraph text is intact`,
    paragraphText(nodes[targetIndex]?.content) === targetText && targetText.length > 0,
    targetText,
  );
  const rawAttrs = nodes[insertedIndex]?.attrs;
  const insertedAttrs = isUnparsedObject(rawAttrs) ? rawAttrs : {};
  check(
    `${framework}: the host document carries the callback's exact attributes`,
    insertedAttrs.alt === "Revenue chart (host pick)" &&
      String(insertedAttrs.src).startsWith("data:image/png;base64,"),
    JSON.stringify(insertedAttrs.alt),
  );

  // Toggle off/on and verify that both raster fixtures still decode after remount.
  await toggle.click();
  await page
    .waitForFunction(
      () => {
        const current = document.querySelector("[data-part='image-policy-editor']");
        return current !== null && current.querySelector("img") === null;
      },
      undefined,
      { timeout: 15_000 },
    )
    .catch(() => {});
  await toggle.click();
  await page
    .waitForFunction(
      () => document.querySelectorAll("[data-part='image-policy-editor'] img").length === 2,
      undefined,
      { timeout: 15_000 },
    )
    .catch(() => {});
  const remounted = await readImages(page);
  check(
    `${framework}: remount restores both decoded fixtures`,
    remounted.length === 2 && remounted.every(loaded),
    remounted.map(describe).join(" | "),
  );

  // Offline proof: the fixture must not resolve through DNS or any host.
  const external = requests.filter((url) => isExternal(url, base));
  check(
    `${framework}: makes no external request`,
    external.length === 0,
    external.slice(0, 3).join(", "),
  );
  check(
    `${framework}: issues no image request at all for the inline raster`,
    imageRequests.length === 0,
    imageRequests.slice(0, 3).join(", "),
  );
}

async function runSection(
  browserType: BrowserType,
  browserName: string,
  framework: Framework,
  base: string,
): Promise<void> {
  const attempts = 2;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const failuresBefore = failureCount();
    try {
      await withBrowser(browserType, async (browser) => {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        const page = await context.newPage();
        await deadline(
          180_000,
          "section watchdog: no completion within 180s",
          runSpecimen(page, base, framework),
        );
      });
      return;
    } catch (error) {
      if (attempt === attempts) {
        throw error;
      }
      rewindFailures(failuresBefore);
      console.log(
        `  retrying ${browserName}/${framework} on a fresh browser after: ${String(error).slice(0, 140)}`,
      );
    }
  }
}

await withPreviews(async (urls) => {
  for (const [browserName, browserType] of engines) {
    for (const framework of ["svelte", "react"] as Array<Framework>) {
      await runSection(browserType, browserName, framework, urls[framework]);
    }
  }
});

finish("rich-text image policy");
