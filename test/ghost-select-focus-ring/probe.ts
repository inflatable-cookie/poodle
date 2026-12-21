/**
 * Headless Chromium + WebKit proof for poodle#393, in Svelte and React:
 *
 * - a keyboard-focused ghost Select draws the focus ring, in native, custom
 *   and searchable modes and in the RichTextEditor and BlockEditor that embed
 *   it; pointer focus draws none; the ring takes no layout space and no
 *   clipping ancestor cuts it;
 * - the `--poodle-recipe-select-ghost-focus-*` hooks still apply;
 * - a MediaThumbnail state message fits inside its frame on a page with no
 *   global `box-sizing` reset.
 *
 * jsdom cannot prove computed outlines or box geometry.
 *
 *   bun test/ghost-select-focus-ring/probe.ts --browser=chromium
 *   bun test/ghost-select-focus-ring/probe.ts --browser=webkit
 */

import type { Page } from "playwright";

import { check, finish, selectedEngines, settle, withBrowser, withFixture } from "../browser-probe";

const engines = selectedEngines();
const themes = ["iceberg", "eclipse"] as const;
type Framework = "svelte" | "react";

type Ring = {
  modality: string;
  outlineStyle: string;
  outlineWidth: number;
  outlineColor: string;
  outlineOffset: number;
  borderRadius: string;
  boxShadow: string;
  rect: { x: number; y: number; width: number; height: number };
  /** Names the first clipping ancestor that cuts the ring box, or "". */
  clippedBy: string;
};

type Target = { name: string; scope: string; focusable: string };

const TARGETS: Array<Target> = [
  { name: "native", scope: '[data-case="native"]', focusable: ".poodle-select__control" },
  { name: "custom", scope: '[data-case="custom"]', focusable: ".poodle-select__trigger" },
  { name: "searchable", scope: '[data-case="searchable"]', focusable: ".poodle-select__input" },
  {
    name: "RichTextEditor text style menu",
    scope: '[data-case="editor"] .poodle-rich-text-editor__heading-select',
    focusable: ".poodle-select__trigger, .poodle-select__control",
  },
  {
    name: "BlockEditor type picker",
    scope: '[data-case="blocks"] .poodle-block-editor__type-select',
    focusable: ".poodle-select__trigger, .poodle-select__control",
  },
];

async function readRing(page: Page, framework: Framework, target: Target): Promise<Ring> {
  return page.evaluate(
    ({ fw, scope }) => {
      const root = document.querySelector<HTMLElement>(
        `[data-framework="${fw}"] ${scope} .poodle-select`,
      );
      if (!root) {
        throw new Error(`missing ${fw} ${scope} Select root`);
      }
      const style = getComputedStyle(root);
      const rect = root.getBoundingClientRect();
      const width = Number.parseFloat(style.outlineWidth) || 0;
      const offset = Number.parseFloat(style.outlineOffset) || 0;
      const reach = style.outlineStyle === "none" ? 0 : width + offset;
      const ring = {
        left: rect.left - reach,
        top: rect.top - reach,
        right: rect.right + reach,
        bottom: rect.bottom + reach,
      };
      let clippedBy = "";
      for (let el = root.parentElement; el && !clippedBy; el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") {
          continue;
        }
        const box = el.getBoundingClientRect();
        const inner = {
          left: box.left + el.clientLeft,
          top: box.top + el.clientTop,
          right: box.left + el.clientLeft + el.clientWidth,
          bottom: box.top + el.clientTop + el.clientHeight,
        };
        if (
          ring.left < inner.left - 0.5 ||
          ring.top < inner.top - 0.5 ||
          ring.right > inner.right + 0.5 ||
          ring.bottom > inner.bottom + 0.5
        ) {
          clippedBy = `${el.tagName.toLowerCase()}.${el.className}`;
        }
      }
      return {
        modality: document.documentElement.getAttribute("data-poodle-input-modality") ?? "",
        outlineStyle: style.outlineStyle,
        outlineWidth: width,
        outlineColor: style.outlineColor,
        outlineOffset: offset,
        borderRadius: style.borderTopLeftRadius,
        boxShadow: style.boxShadow,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        clippedBy,
      };
    },
    { fw: framework, scope: target.scope },
  );
}

function format(ring: Ring): string {
  return `modality=${ring.modality} outline=${ring.outlineStyle} ${ring.outlineWidth}px ${ring.outlineColor} offset=${ring.outlineOffset}px radius=${ring.borderRadius}`;
}

/** The computed colour the focus-ring token resolves to in this theme. */
async function focusRingColor(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.outlineColor = "var(--poodle-color-accent-focusRing)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).outlineColor;
    probe.remove();
    return colour;
  });
}

async function resetFocus(page: Page, framework: Framework): Promise<void> {
  await page.keyboard.press("Escape");
  await page.locator(`[data-framework="${framework}"] [data-before]`).click();
  await settle(page, 100);
}

let currentEngine = "chromium";

/**
 * Tab from the leading button until focus is inside `target`. WebKit on macOS
 * leaves `<button>` out of the Tab order unless the system setting is on, so
 * for the button triggers it focuses the target after a real key press: the
 * input modality is still `keyboard`, which is what the ring keys on.
 */
async function tabTo(page: Page, framework: Framework, target: Target): Promise<boolean> {
  await resetFocus(page, framework);
  // WebKit only reaches the non-button stops, so a long walk just wanders
  // through the editors; a short one finds the native select and the input.
  const steps = currentEngine === "webkit" ? 4 : 40;
  for (let step = 0; step < steps; step += 1) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(
      ({ fw, scope }) => {
        const active = document.activeElement;
        const host = document.querySelector(`[data-framework="${fw}"] ${scope}`);
        return Boolean(active && host && host.contains(active) && active.closest(".poodle-select"));
      },
      { fw: framework, scope: target.scope },
    );
    if (inside) {
      await settle(page, 120);
      return true;
    }
  }
  if (currentEngine === "webkit") {
    await page
      .locator(`[data-framework="${framework}"] ${target.scope} :is(${target.focusable})`)
      .first()
      .focus();
    await settle(page, 120);
    return true;
  }
  return false;
}

async function runSelects(page: Page, framework: Framework, label: string): Promise<void> {
  const expectedColour = await focusRingColor(page);
  for (const target of TARGETS) {
    const name = `${label} ${framework} ${target.name}`;
    await resetFocus(page, framework);
    const resting = await readRing(page, framework, target);
    check(`${name} rests without an outline`, resting.outlineStyle === "none", format(resting));

    check(`${name} takes keyboard focus`, await tabTo(page, framework, target));
    const keyboard = await readRing(page, framework, target);
    console.log(`  evidence  ${name} keyboard  ${format(keyboard)}`);
    check(
      `${name} keyboard focus draws a solid focus-ring outline`,
      keyboard.modality === "keyboard" &&
        keyboard.outlineStyle === "solid" &&
        keyboard.outlineWidth >= 1.5 &&
        keyboard.outlineColor === expectedColour,
      format(keyboard),
    );
    check(
      `${name} ring is rounded with the control radius`,
      keyboard.borderRadius !== "0px",
      keyboard.borderRadius,
    );
    check(
      `${name} ring takes no layout space`,
      keyboard.rect.width === resting.rect.width &&
        keyboard.rect.height === resting.rect.height &&
        keyboard.rect.x === resting.rect.x &&
        keyboard.rect.y === resting.rect.y,
      `${JSON.stringify(resting.rect)} -> ${JSON.stringify(keyboard.rect)}`,
    );
    check(`${name} ring is not clipped`, keyboard.clippedBy === "", keyboard.clippedBy);

    // Pointer focus: the same control, focused by a click, draws no ring.
    await resetFocus(page, framework);
    // Near the leading edge: the centre of a narrow trigger is covered by the
    // decorative indicator button, which is a sibling and also opens the list.
    await page
      .locator(`[data-framework="${framework}"] ${target.scope} :is(${target.focusable})`)
      .first()
      .click({ position: { x: 6, y: 6 } });
    await settle(page, 150);
    const pointer = await readRing(page, framework, target);
    console.log(`  evidence  ${name} pointer  ${format(pointer)}`);
    check(
      `${name} pointer focus draws no outline`,
      pointer.modality === "pointer" && pointer.outlineStyle === "none",
      format(pointer),
    );
  }
}

/** The ghost focus recipe hooks keep working next to the new outline. */
async function runHooks(page: Page, framework: Framework, label: string): Promise<void> {
  const target = TARGETS[0];
  if (!target) {
    throw new Error("missing native target");
  }
  const name = `${label} ${framework} native ghost focus hooks`;
  await tabTo(page, framework, target);
  await page.evaluate((fw) => {
    const root = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-case="native"] .poodle-select`,
    );
    if (!root) {
      throw new Error("missing native root");
    }
    root.style.setProperty("--poodle-recipe-select-ghost-focus-fill", "rgb(1, 2, 3)");
    root.style.setProperty("--poodle-recipe-select-ghost-focus-shadow", "0 0 0 3px rgb(4, 5, 6)");
  }, framework);
  // The root transitions background and box-shadow; read after it settles.
  await settle(page, 400);
  const applied = await page.evaluate((fw) => {
    const root = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-case="native"] .poodle-select`,
    );
    if (!root) {
      throw new Error("missing native root");
    }
    const style = getComputedStyle(root);
    return {
      background: style.backgroundColor,
      shadow: style.boxShadow,
      outline: style.outlineStyle,
    };
  }, framework);
  check(
    `${name} still apply`,
    applied.background === "rgb(1, 2, 3)" &&
      applied.shadow.includes("rgb(4, 5, 6)") &&
      applied.outline === "solid",
    JSON.stringify(applied),
  );
}

/** The state message sits inside the frame on a page with no box-sizing reset. */
async function runMedia(page: Page, framework: Framework, label: string): Promise<void> {
  const measure = (negativeControl: boolean) =>
    page.evaluate(
      ({ fw, control }) => {
        const root = document.querySelector(`[data-framework="${fw}"] [data-case="media"]`);
        const frame = root?.querySelector<HTMLElement>(".poodle-media-thumbnail__frame");
        const state = root?.querySelector<HTMLElement>(".poodle-media-thumbnail__state");
        if (!frame || !state) {
          throw new Error(`missing ${fw} media frame or state`);
        }
        if (control) {
          state.style.boxSizing = "content-box";
        }
        const f = frame.getBoundingClientRect();
        const s = state.getBoundingClientRect();
        const inner = {
          left: f.left + frame.clientLeft,
          top: f.top + frame.clientTop,
          right: f.left + frame.clientLeft + frame.clientWidth,
          bottom: f.top + frame.clientTop + frame.clientHeight,
        };
        // WebKit resolves the state's 100% height against the frame's border
        // box when an unreset (content-box) frame has an aspect ratio, so it
        // may overshoot by the frame's own border; the padding hides that.
        // The old content-box state overshoots by the whole padding.
        const slack = frame.clientTop * 2 + 0.5;
        return {
          boxSizing: getComputedStyle(state).boxSizing,
          overflowBottom: s.bottom - inner.bottom,
          overflowRight: s.right - inner.right,
          fits: s.bottom <= inner.bottom + slack && s.right <= inner.right + 0.5,
        };
      },
      { fw: framework, control: negativeControl },
    );
  const fitted = await measure(false);
  check(
    `${label} ${framework} media state fits inside its frame`,
    fitted.boxSizing === "border-box" && fitted.fits,
    JSON.stringify(fitted),
  );
  // Negative control: the same page with the old box model must overflow, so
  // the check above can tell a clipped state from a fitted one.
  const broken = await measure(true);
  check(
    `${label} ${framework} content-box state would overflow (check can fail)`,
    !broken.fits,
    JSON.stringify(broken),
  );
}

await withFixture(import.meta.url, async (origin) => {
  for (const [browserName, browserType] of engines) {
    await withBrowser(browserType, async (browser) => {
      currentEngine = browserName;
      for (const theme of themes) {
        const page = await browser.newPage({ viewport: { width: 960, height: 1400 } });
        await page.goto(`${origin}/?theme=${theme}`, { waitUntil: "networkidle" });
        await page.waitForSelector('[data-framework="svelte"] [data-case="blocks"] .poodle-select');
        await page.waitForSelector('[data-framework="react"] [data-case="blocks"] .poodle-select');
        const label = `${browserName} ${theme}`;
        for (const framework of ["svelte", "react"] as const) {
          await runSelects(page, framework, label);
          await runHooks(page, framework, label);
          await runMedia(page, framework, label);
        }
        await page.close();
      }
    });
  }
});

finish("ghost Select focus ring and media state");
