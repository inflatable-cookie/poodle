/**
 * Headless Chromium + WebKit proof for g18.017 block Slider fixed inline
 * presentation (stable glyph coordinates under
 * a moving fill boundary, split-colour crossover, whole-track collision
 * priority, RTL mirroring) extended with the g18.024 repair proof: short
 * step-aware default decimals and complete upright vertical rails for both
 * families — over paired Svelte and React fixtures.
 *
 *   bun test/block-slider-inline-probe/probe.ts --browser=chromium
 *   bun test/block-slider-inline-probe/probe.ts --browser=webkit
 */
import type { Page } from "playwright";

import { check, finish, selectedEngines, withBrowser, withFixture } from "../browser-probe";

const engines = selectedEngines();

type Rect = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
};

type Case = {
  capsule: Rect;
  fill: Rect;
  selectedLabel: Rect;
  selectedValue: Rect;
  remainderLabel: Rect;
  remainderValue: Rect;
  selectedLabelColor: string;
  remainderLabelColor: string;
  selectedValueColor: string;
  remainderValueColor: string;
  selectedLabelText: string;
  remainderLabelText: string;
  selectedValueText: string;
  thumb: Rect;
  thumbRadius: string;
  dir: string | null;
};

async function measure(page: Page, caseSel: string): Promise<Case> {
  return page.evaluate((caseSel) => {
    const root = document.querySelector<HTMLElement>(`${caseSel} .poodle-slider`);
    if (!root) {
      throw new Error("Missing fixture element: root");
    }
    const capsule = document.querySelector<HTMLElement>(`${caseSel} .poodle-slider__capsule`);
    if (!capsule) {
      throw new Error("Missing fixture element: capsule");
    }
    const fill = document.querySelector<HTMLElement>(`${caseSel} .poodle-slider__fill`);
    if (!fill) {
      throw new Error("Missing fixture element: fill");
    }
    const thumb = document.querySelector<HTMLElement>(`${caseSel} .poodle-slider__thumb`);
    if (!thumb) {
      throw new Error("Missing fixture element: thumb");
    }
    const selected = document.querySelector<HTMLElement>(
      `${caseSel} .poodle-slider__inline--selected`,
    );
    if (!selected) {
      throw new Error("Missing fixture element: selected");
    }
    const remainder = document.querySelector<HTMLElement>(
      `${caseSel} .poodle-slider__inline--remainder`,
    );
    if (!remainder) {
      throw new Error("Missing fixture element: remainder");
    }
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes this function with the page callback.
    const rect = (el: Element) => {
      const box = el.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      };
    };
    const selectedLabel = selected.querySelector<HTMLElement>(".poodle-slider__inline-label");
    if (!selectedLabel) {
      throw new Error("Missing fixture element: selectedLabel");
    }
    const selectedValue = selected.querySelector<HTMLElement>(".poodle-slider__inline-value");
    if (!selectedValue) {
      throw new Error("Missing fixture element: selectedValue");
    }
    const remainderLabel = remainder.querySelector<HTMLElement>(".poodle-slider__inline-label");
    if (!remainderLabel) {
      throw new Error("Missing fixture element: remainderLabel");
    }
    const remainderValue = remainder.querySelector<HTMLElement>(".poodle-slider__inline-value");
    if (!remainderValue) {
      throw new Error("Missing fixture element: remainderValue");
    }
    return {
      capsule: rect(capsule),
      fill: rect(fill),
      selectedLabel: rect(selectedLabel),
      selectedValue: rect(selectedValue),
      remainderLabel: rect(remainderLabel),
      remainderValue: rect(remainderValue),
      selectedLabelColor: getComputedStyle(selectedLabel).color,
      remainderLabelColor: getComputedStyle(remainderLabel).color,
      selectedValueColor: getComputedStyle(selectedValue).color,
      remainderValueColor: getComputedStyle(remainderValue).color,
      selectedLabelText: selectedLabel.textContent ?? "",
      remainderLabelText: remainderLabel.textContent ?? "",
      selectedValueText: selectedValue.textContent ?? "",
      thumb: rect(thumb),
      thumbRadius: getComputedStyle(thumb).borderRadius,
      dir: root.getAttribute("dir"),
    };
  }, caseSel);
}

/** RangeSlider block geometry: capsule, window fill and both handles. */
async function measureRange(
  page: Page,
  caseSel: string,
): Promise<{
  capsule: Rect;
  window: Rect;
  lowerThumb: Rect;
  upperThumb: Rect;
  lowerCenter: number;
  upperCenter: number;
}> {
  return page.evaluate((caseSel) => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes this function with the page callback.
    const rect = (el: Element) => {
      const box = el.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      };
    };
    const capsule = document.querySelector<HTMLElement>(`${caseSel} .poodle-range-slider__capsule`);
    if (!capsule) {
      throw new Error("Missing fixture element: capsule");
    }
    const positive = document.querySelector<HTMLElement>(
      `${caseSel} .poodle-range-slider__fill--positive`,
    );
    if (!positive) {
      throw new Error("Missing fixture element: positive");
    }
    const negative = document.querySelector<HTMLElement>(
      `${caseSel} .poodle-range-slider__fill--negative`,
    );
    if (!negative) {
      throw new Error("Missing fixture element: negative");
    }
    const windowEl = positive.getBoundingClientRect().width > 0 ? positive : negative;
    const lowerThumb = document.querySelector<HTMLElement>(
      `${caseSel} .poodle-range-slider__hit--lower .poodle-range-slider__thumb`,
    );
    if (!lowerThumb) {
      throw new Error("Missing fixture element: lowerThumb");
    }
    const upperThumb = document.querySelector<HTMLElement>(
      `${caseSel} .poodle-range-slider__hit--upper .poodle-range-slider__thumb`,
    );
    if (!upperThumb) {
      throw new Error("Missing fixture element: upperThumb");
    }
    const lowerBox = lowerThumb.getBoundingClientRect();
    const upperBox = upperThumb.getBoundingClientRect();
    return {
      capsule: rect(capsule),
      window: rect(windowEl),
      lowerThumb: rect(lowerThumb),
      upperThumb: rect(upperThumb),
      lowerCenter: lowerBox.left + lowerBox.width / 2,
      upperCenter: upperBox.left + upperBox.width / 2,
    };
  }, caseSel);
}

function sameRect(a: Rect, b: Rect, tolerance = 0.5): boolean {
  return (
    Math.abs(a.left - b.left) <= tolerance &&
    Math.abs(a.right - b.right) <= tolerance &&
    Math.abs(a.top - b.top) <= tolerance &&
    Math.abs(a.width - b.width) <= tolerance
  );
}

/** Journey cases sit at different page heights, so stability is x-axis only. */
function sameX(a: Rect, b: Rect, tolerance = 0.5): boolean {
  return Math.abs(a.left - b.left) <= tolerance && Math.abs(a.width - b.width) <= tolerance;
}

async function probeFramework(page: Page, engine: string, framework: string): Promise<void> {
  const prefix = `${engine} ${framework}`;
  const base = `[data-framework="${framework}"]`;

  // Inset marker line. The journey
  // values match the harness cases (10 / 50 / 90).
  for (const [caseName, value] of [
    ["slider-low", 10],
    ["slider-mid", 50],
    ["slider-high", 90],
  ] as const) {
    const caseSel = `${base} [data-case="${caseName}"]`;
    const metrics = await measure(page, caseSel);
    check(
      `${prefix} ${caseName} thumb is an inset marker line`,
      metrics.thumb.width <= 4 &&
        Math.abs(metrics.thumb.height - (metrics.capsule.height - 8)) <= 0.75 &&
        metrics.thumb.top - metrics.capsule.top >= 1.5 &&
        metrics.capsule.bottom - metrics.thumb.bottom >= 1.5,
      `${metrics.thumbRadius} ${metrics.thumb.width}x${metrics.thumb.height}`,
    );
    check(
      `${prefix} ${caseName} paints no external fallback`,
      (await page.locator(`${caseSel} .poodle-slider__fallback`).count()) === 0,
    );
    check(
      `${prefix} ${caseName} both layers carry the identical strings`,
      metrics.selectedLabelText === "Gain" &&
        metrics.selectedValueText === "67" &&
        sameRect(metrics.selectedLabel, metrics.remainderLabel) &&
        sameRect(metrics.selectedValue, metrics.remainderValue),
      `label="${metrics.selectedLabelText}" value="${metrics.selectedValueText}"`,
    );
    const boundaryX = metrics.capsule.left + (metrics.capsule.width * value) / 100;
    check(
      `${prefix} ${caseName} fill edge tracks the value`,
      Math.abs(metrics.fill.left + metrics.fill.width - boundaryX) <= 1.5,
      `fill edge ${metrics.fill.left + metrics.fill.width} vs ${boundaryX}`,
    );
    check(
      `${prefix} ${caseName} layers stay stacked above the fill paint`,
      metrics.selectedValue.top >= metrics.capsule.top &&
        metrics.selectedValue.bottom <= metrics.capsule.bottom,
    );
    if (caseName === "slider-low") {
      const inside =
        metrics.selectedLabel.left < boundaryX - 1 && metrics.selectedLabel.right > boundaryX + 1;
      check(`${prefix} low value crosses the label glyphs`, inside, `boundary ${boundaryX}`);
      check(
        `${prefix} crossover changes only the foreground`,
        metrics.selectedLabelColor !== metrics.remainderLabelColor,
        `${metrics.selectedLabelColor} vs ${metrics.remainderLabelColor}`,
      );
    }
    if (caseName === "slider-high") {
      // Collision docking (g18.026 family law): the high value docks before
      // the handle instead of straddling the fill boundary.
      check(
        `${prefix} high docked value stays left of the fill boundary`,
        metrics.selectedValue.right <= boundaryX + 1,
        `value right ${metrics.selectedValue.right} boundary ${boundaryX}`,
      );
    }
  }

  // Glyph stability: the label never moves. The value stays at the logical
  // end anchor until the marker enters its reserved box, then docks before
  // the handle (g18.026) rather than becoming illegible.
  const low = await measure(page, `${base} [data-case="slider-low"]`);
  const mid = await measure(page, `${base} [data-case="slider-mid"]`);
  const high = await measure(page, `${base} [data-case="slider-high"]`);
  check(
    `${prefix} label glyphs never move`,
    sameX(low.selectedLabel, mid.selectedLabel) && sameX(mid.selectedLabel, high.selectedLabel),
    `${low.selectedLabel.left}, ${mid.selectedLabel.left}, ${high.selectedLabel.left}`,
  );
  check(
    `${prefix} low and mid keep the value at the logical end anchor`,
    sameX(low.selectedValue, mid.selectedValue),
    `${low.selectedValue.left},${mid.selectedValue.left}`,
  );
  const highBoundaryX = high.capsule.left + (high.capsule.width * 90) / 100;
  check(
    `${prefix} high docks the value before the handle`,
    high.selectedValue.right < mid.selectedValue.left - 4 &&
      highBoundaryX - high.selectedValue.right >= 2 &&
      high.selectedValue.right <= highBoundaryX,
    `value right ${high.selectedValue.right} mid left ${mid.selectedValue.left} boundary ${highBoundaryX}`,
  );
  check(
    `${prefix} boundary moves across the journey`,
    low.fill.width < mid.fill.width && mid.fill.width < high.fill.width,
  );

  // Whole-track collision: label suppressed, exact value stays in-track.
  const collision = await measure(page, `${base} [data-case="slider-collision"]`);
  check(
    `${prefix} collision suppresses the optional label`,
    collision.selectedLabelText === "" && collision.remainderLabelText === "",
    collision.selectedLabelText,
  );
  check(
    `${prefix} collision keeps the exact numeric value in-track`,
    collision.selectedValueText === "12",
    collision.selectedValueText,
  );
  check(
    `${prefix} collision never creates a fallback line`,
    (await page
      .locator(`${base} [data-case="slider-collision"] .poodle-slider__fallback`)
      .count()) === 0,
  );

  // RTL: logical anchors stay stable, physical order mirrors.
  const rtl = await measure(page, `${base} [data-case="slider-rtl"]`);
  check(`${prefix} rtl marks the direction on the root`, rtl.dir === "rtl", `${rtl.dir}`);
  check(
    `${prefix} rtl keeps the label at the logical start`,
    rtl.selectedLabel.left > rtl.selectedValue.left &&
      rtl.capsule.right - rtl.selectedLabel.right < 24,
    `label ${rtl.selectedLabel.left}..${rtl.selectedLabel.right}`,
  );
  check(
    `${prefix} rtl keeps the value at the logical end`,
    rtl.selectedValue.left - rtl.capsule.left < 24,
    `value ${rtl.selectedValue.left}..${rtl.selectedValue.right}`,
  );
  check(
    `${prefix} rtl splits the foreground across the boundary`,
    rtl.selectedLabelColor !== rtl.remainderLabelColor,
  );

  // g18.024: fractional steps render short decimals — the default serializer
  // rounds snapped binary debris to the precision implied by min and step.
  const fraction = await measure(page, `${base} [data-case="slider-fraction"]`);
  check(
    `${prefix} a snapped 0.85 renders without a binary tail`,
    fraction.selectedValueText === "0.85",
    fraction.selectedValueText,
  );
  const rangeFractionSel = `${base} [data-case="range-fraction"]`;
  const rangeFractionTexts = await page.evaluate(
    (sel) =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          `${sel} .poodle-range-slider__inline--selected .poodle-range-slider__inline-value`,
        ),
      ).map((slot) => slot.textContent),
    rangeFractionSel,
  );
  check(
    `${prefix} both range endpoints render fixed-width decimals`,
    rangeFractionTexts.join("/") === "0.30/0.85",
    rangeFractionTexts.join("/"),
  );

  // Vertical block values flank the capsule, while the label centers inside it.
  const verticalCases = [
    { fixture: "slider-vertical", family: "slider", label: "Gain", upper: "50", lower: null },
    { fixture: "range-vertical", family: "range-slider", label: "Price", upper: "80", lower: "20" },
  ] as const;
  for (const vertical of verticalCases) {
    const metrics = await page
      .locator(`${base} [data-case="${vertical.fixture}"]`)
      .evaluate((fixture, family) => {
        const capsule = fixture.querySelector(`.poodle-${family}__capsule`);
        if (!capsule) {
          throw new Error(`missing ${family} capsule`);
        }
        const bounds = capsule.getBoundingClientRect();
        const readPart = (element: Element | null) => {
          if (!element) {
            return null;
          }
          const box = element.getBoundingClientRect();
          if (box.width <= 0 || box.height <= 0) {
            return null;
          }
          return {
            text: element.textContent ?? "",
            above: box.bottom <= bounds.top,
            below: box.top >= bounds.bottom,
            offsetX: (box.left + box.right - bounds.left - bounds.right) / 2,
            offsetY: (box.top + box.bottom - bounds.top - bounds.bottom) / 2,
            contained:
              box.top >= bounds.top &&
              box.bottom <= bounds.bottom &&
              box.left >= bounds.left &&
              box.right <= bounds.right,
          };
        };
        return {
          upper: readPart(fixture.querySelector(`.poodle-${family}__external-value--upper`)),
          label: readPart(
            capsule.querySelector(
              `.poodle-${family}__inline--selected .poodle-${family}__inline-label`,
            ),
          ),
          lower: readPart(fixture.querySelector(`.poodle-${family}__external-value--lower`)),
          fallbackCount: fixture.querySelectorAll(`.poodle-${family}__fallback`).length,
          width: bounds.width,
        };
      }, vertical.family);
    const name = `${prefix} vertical ${vertical.family}`;
    check(
      `${name} keeps the upper value above the capsule`,
      metrics.upper !== null &&
        metrics.upper.text === vertical.upper &&
        metrics.upper.above &&
        Math.abs(metrics.upper.offsetX) <= 1,
      JSON.stringify(metrics.upper),
    );
    check(
      `${name} centers its label inside the capsule`,
      metrics.label !== null &&
        metrics.label.text === vertical.label &&
        metrics.label.contained &&
        Math.abs(metrics.label.offsetX) <= 1 &&
        Math.abs(metrics.label.offsetY) <= 4,
      JSON.stringify(metrics.label),
    );
    check(`${name} renders no fallback`, metrics.fallbackCount === 0);
    if (vertical.lower !== null) {
      check(
        `${name} keeps the lower value below the capsule`,
        metrics.lower !== null &&
          metrics.lower.text === vertical.lower &&
          metrics.lower.below &&
          Math.abs(metrics.lower.offsetX) <= 1,
        JSON.stringify(metrics.lower),
      );
      check(
        `${name} rail is the shared 36px capsule width`,
        Math.abs(metrics.width - 36) <= 0.75,
        `${metrics.width}`,
      );
    }
  }

  // RangeSlider family parity (g18.026): the same capsule, window fill,
  // bounded inset line handles, composing
  // the shared handle primitive twice.
  const rangeSel = `${base} [data-case="range-block"]`;
  check(
    `${prefix} range keeps its selected-window inline label`,
    (await page.locator(`${rangeSel} .poodle-range-slider__inline--selected`).innerText()).includes(
      "Price",
    ),
  );
  check(
    `${prefix} range paints no fallback at the specimen width`,
    (await page.locator(`${rangeSel} .poodle-range-slider__fallback`).count()) === 0,
  );
  const rangeMetrics = await measureRange(page, rangeSel);
  const rangeStart = rangeMetrics.capsule.left + rangeMetrics.capsule.width * 0.2;
  const rangeEnd = rangeMetrics.capsule.left + rangeMetrics.capsule.width * 0.8;
  check(
    `${prefix} range window fill spans the pair exactly`,
    Math.abs(rangeMetrics.window.left - rangeStart) <= 1.5 &&
      Math.abs(rangeMetrics.window.right - rangeEnd) <= 1.5,
    `${rangeMetrics.window.left}..${rangeMetrics.window.right} vs ${rangeStart}..${rangeEnd}`,
  );
  for (const [name, thumb] of [
    ["lower", rangeMetrics.lowerThumb],
    ["upper", rangeMetrics.upperThumb],
  ] as const) {
    check(
      `${prefix} range ${name} handle is the shared inset marker line`,
      thumb.width <= 4 &&
        Math.abs(thumb.height - (rangeMetrics.capsule.height - 8)) <= 0.75 &&
        thumb.top >= rangeMetrics.capsule.top + 1.5 &&
        thumb.bottom <= rangeMetrics.capsule.bottom - 1.5,
      `${thumb.width}x${thumb.height}`,
    );
  }
  check(
    `${prefix} range handles stay inset toward the selected window`,
    rangeMetrics.lowerCenter > rangeStart + 3 &&
      rangeMetrics.lowerCenter < rangeStart + 8 &&
      rangeMetrics.upperCenter < rangeEnd - 3 &&
      rangeMetrics.upperCenter > rangeEnd - 8,
    `${rangeMetrics.lowerCenter},${rangeMetrics.upperCenter} window ${rangeStart}..${rangeEnd}`,
  );
  const extrema = await measureRange(page, `${base} [data-case="range-extrema"]`);
  check(
    `${prefix} extrema handles keep the same window inset`,
    Math.abs(extrema.lowerCenter - (extrema.capsule.left + 6)) <= 1.5 &&
      Math.abs(extrema.upperCenter - (extrema.capsule.right - 6)) <= 1.5,
    `${extrema.lowerCenter} ${extrema.upperCenter} capsule ${extrema.capsule.left}..${extrema.capsule.right}`,
  );
  check(
    `${prefix} extrema handles are fully inside the capsule`,
    extrema.lowerThumb.left >= extrema.capsule.left - 0.5 &&
      extrema.upperThumb.right <= extrema.capsule.right + 0.5,
    `${extrema.lowerThumb.left} ${extrema.upperThumb.right}`,
  );
  check(
    `${prefix} extrema window fill spans the capsule`,
    Math.abs(extrema.window.left - extrema.capsule.left) <= 1.5 &&
      Math.abs(extrema.window.right - extrema.capsule.right) <= 1.5,
    `${extrema.window.left}..${extrema.window.right}`,
  );

  const equality = await measureRange(page, `${base} [data-case="range-equality"]`);
  const equalityCenter = equality.capsule.left + equality.capsule.width / 2;
  check(
    `${prefix} equality handles part around the shared value without crossing`,
    equality.lowerCenter < equalityCenter &&
      equality.upperCenter > equalityCenter &&
      equality.upperCenter - equality.lowerCenter >= equality.lowerThumb.width - 0.5,
    `${equality.lowerCenter} ${equality.upperCenter} center ${equalityCenter}`,
  );

  const narrowLabel = await page.evaluate((sel) => {
    const root = document.querySelector<HTMLElement>(`${sel} .poodle-range-slider`);
    if (!root) {
      throw new Error("Missing fixture element: root");
    }
    const capsule = root.querySelector<HTMLElement>(".poodle-range-slider__capsule");
    if (!capsule) {
      throw new Error("Missing fixture element: capsule");
    }
    const row = document.querySelector<HTMLElement>(
      `${sel} .poodle-range-slider__inline--selected .poodle-range-slider__inline-row`,
    );
    if (!row) {
      throw new Error("Missing fixture element: row");
    }
    const label = row.querySelector<HTMLElement>(".poodle-range-slider__inline-label");
    if (!label) {
      throw new Error("Missing fixture element: label");
    }
    const lower = row.querySelector<HTMLElement>(".poodle-range-slider__inline-value--lower");
    if (!lower) {
      throw new Error("Missing fixture element: lower");
    }
    const upper = row.querySelector<HTMLElement>(".poodle-range-slider__inline-value--upper");
    if (!upper) {
      throw new Error("Missing fixture element: upper");
    }
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes this function with the page callback.
    const box = (node: HTMLElement) => {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, right: rect.right, text: node.textContent ?? "" };
    };
    return {
      label: box(label),
      lower: box(lower),
      upper: box(upper),
      lowerDocked: root.dataset.lowerValueDocked ?? "",
      upperDocked: root.dataset.upperValueDocked ?? "",
      font: getComputedStyle(capsule).font,
    };
  }, `${base} [data-case="range-narrow-label"]`);
  check(
    `${prefix} narrow centred label hides before either docked value overlaps it`,
    narrowLabel.label.text === "" ||
      (narrowLabel.lower.right + 4 <= narrowLabel.label.left &&
        narrowLabel.upper.left - 4 >= narrowLabel.label.right),
    JSON.stringify(narrowLabel),
  );

  const rangeVert = await measureRange(page, `${base} [data-case="range-vertical"]`);
  for (const [name, thumb] of [
    ["lower", rangeVert.lowerThumb],
    ["upper", rangeVert.upperThumb],
  ] as const) {
    check(
      `${prefix} vertical range ${name} handle is the shared inset marker line`,
      thumb.height <= 4 &&
        Math.abs(thumb.width - (rangeVert.capsule.width - 8)) <= 0.75 &&
        thumb.left >= rangeVert.capsule.left + 1.5 &&
        thumb.right <= rangeVert.capsule.right - 1.5,
      `${thumb.width}x${thumb.height}`,
    );
  }
  const rangeVertLowerY = rangeVert.lowerThumb.top + rangeVert.lowerThumb.height / 2;
  const rangeVertUpperY = rangeVert.upperThumb.top + rangeVert.upperThumb.height / 2;
  check(
    `${prefix} vertical range handles clamp inside the rail`,
    rangeVert.capsule.bottom - rangeVertLowerY >= 4 && rangeVertUpperY - rangeVert.capsule.top >= 4,
    `lower ${rangeVertLowerY} upper ${rangeVertUpperY} capsule ${rangeVert.capsule.top}..${rangeVert.capsule.bottom}`,
  );

  // Overlays must not steal the pointer: a click at the thumb dispatches.
  const midSel = `${base} [data-case="slider-mid"]`;
  const traceSel = `${midSel} [data-testid="trace"]`;
  await page.locator(midSel).scrollIntoViewIfNeeded();
  const before = Number(await page.locator(traceSel).getAttribute("data-hits"));
  const capsuleBox = await page.locator(`${midSel} .poodle-slider__capsule`).boundingBox();
  if (!capsuleBox) {
    throw new Error("missing capsule box");
  }
  await page.mouse.click(capsuleBox.x + capsuleBox.width / 2, capsuleBox.y + capsuleBox.height / 2);
  await page.waitForTimeout(120);
  const after = Number(await page.locator(traceSel).getAttribute("data-hits"));
  check(
    `${prefix} pointer still dispatches with text layers mounted`,
    after === before + 1,
    `hits ${before}->${after}`,
  );
}

await withFixture(import.meta.url, async (origin) => {
  for (const [name, engine] of engines) {
    console.log(`\n[block-slider-inline] ${name}`);
    await withBrowser(engine, async (browser) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(`${origin}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.locator('[data-framework="svelte"] [data-case="slider-low"]').waitFor();
      for (const framework of ["svelte", "react"]) {
        await probeFramework(page, name, framework);
      }
    });
  }
});

finish("block-slider-inline");
