/**
 * Headless Chromium + WebKit proof for poodle#398, updated by poodle#401,
 * in Svelte and React:
 *
 * - the `.poodle-text-input__char-count` box sits inside its own control box
 *   with no positioned ancestor, for single-line (every `size` stop, long text
 *   and a suffix), multiline (default and `resize="both"`) and both kinds with
 *   a validation message below the control;
 * - the count clears the typed-text area, the suffix and the validation icon;
 * - in single-line inputs the count's centre aligns with the text line centre
 *   at every size; in multiline inputs it sits in the bottom-right corner;
 * - the `--poodle-recipe-text-input-char-count-font` hook still applies.
 *
 *   bun test/text-input-char-count/probe.ts --browser=chromium
 *   bun test/text-input-char-count/probe.ts --browser=webkit
 *   bun test/text-input-char-count/probe.ts --browser=chromium --capture=/abs/dir
 *
 * `--capture=<dir>` also writes one full-page screenshot per theme, for the
 * before and after evidence in the PR. Run it on the Chromium pass only.
 */

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "playwright";

import { check, finish, selectedEngines, settle, withBrowser, withFixture } from "../browser-probe";

const engines = selectedEngines();
const themes = ["iceberg", "eclipse"] as const;
const frameworks = ["svelte", "react"] as const;
type Framework = (typeof frameworks)[number];

const captureArg = process.argv.find((arg) => arg.startsWith("--capture="));
const captureDir = captureArg?.slice("--capture=".length);

const CASES = [
  "single",
  "single-long",
  "single-suffix",
  "single-invalid",
  "xs",
  "sm",
  "lg",
  "xl",
  "multiline",
  "multiline-both",
  "multiline-invalid",
] as const;
type CaseName = (typeof CASES)[number];

/** Cases whose validation message only appears after the control blurs. */
const INVALID_CASES: ReadonlyArray<CaseName> = ["single-invalid", "multiline-invalid"];

/** Multiline cases keep the count in the bottom-right corner; the rest centre it. */
const MULTILINE_CASES: ReadonlySet<CaseName> = new Set(["multiline", "multiline-both", "multiline-invalid"]);

/** Sub-pixel rounding allowance for box comparisons. */
const TOL = 0.5;

type Rect = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
};

type Geometry = {
  root: Rect | null;
  control: Rect | null;
  count: Rect | null;
  countPosition: string;
  countFontSize: string;
  suffix: Rect | null;
  indicator: Rect | null;
  message: Rect | null;
};

function within(inner: Rect, outer: Rect): boolean {
  return (
    inner.left >= outer.left - TOL &&
    inner.right <= outer.right + TOL &&
    inner.top >= outer.top - TOL &&
    inner.bottom <= outer.bottom + TOL
  );
}

function caseSelector(framework: Framework, name: CaseName): string {
  return `[data-framework="${framework}"] [data-case="${name}"]`;
}

async function showValidationMessages(page: Page, framework: Framework): Promise<void> {
  for (const name of INVALID_CASES) {
    const selector = caseSelector(framework, name);
    await page.locator(`${selector} .poodle-text-input__control`).focus();
    await page.evaluate((sel) => {
      document.querySelector<HTMLElement>(`${sel} .poodle-text-input__control`)?.blur();
    }, selector);
    await page.waitForSelector(
      `${caseSelector(framework, name)} .poodle-text-input__validation-message`,
    );
  }
  await settle(page, 100);
}

async function measure(page: Page, framework: Framework, name: CaseName): Promise<Geometry> {
  return page.evaluate(
    ({ selector }) => {
      const scope = document.querySelector(selector);
      if (!scope) {
        throw new Error(`missing case ${selector}`);
      }
      const elements = {
        root: scope.querySelector(".poodle-text-input"),
        control: scope.querySelector(".poodle-text-input__control"),
        count: scope.querySelector<HTMLElement>(".poodle-text-input__char-count"),
        suffix: scope.querySelector(".poodle-text-input__affix--suffix"),
        indicator: scope.querySelector(".poodle-text-input__validation-indicator"),
        message: scope.querySelector(".poodle-text-input__validation-message"),
      };
      const boxes = Object.fromEntries(
        Object.entries(elements).map(([key, el]) => {
          if (!el) {
            return [key, null];
          }
          const r = el.getBoundingClientRect();
          return [
            key,
            {
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            },
          ];
        }),
      );
      const count = elements.count;
      return {
        root: boxes.root ?? null,
        control: boxes.control ?? null,
        count: boxes.count ?? null,
        countPosition: count ? getComputedStyle(count).position : "",
        countFontSize: count ? getComputedStyle(count).fontSize : "",
        suffix: boxes.suffix ?? null,
        indicator: boxes.indicator ?? null,
        message: boxes.message ?? null,
      };
    },
    { selector: caseSelector(framework, name) },
  );
}

async function runChecks(page: Page, framework: Framework, label: string): Promise<void> {
  for (const name of CASES) {
    const g = await measure(page, framework, name);
    const who = `${label} ${framework} ${name}`;
    const { root, control, count } = g;
    if (!root || !control || !count) {
      check(
        `${who} renders the count, its control and its root`,
        false,
        JSON.stringify({ root, control, count }),
      );
      continue;
    }

    check(
      `${who} count sits inside its control box`,
      within(count, root),
      JSON.stringify({ count, root }),
    );
    check(
      `${who} count clears the typed-text area`,
      control.right <= count.left + TOL,
      `control.right=${control.right} count.left=${count.left}`,
    );
    if (MULTILINE_CASES.has(name)) {
      // Bottom-right corner: the count's bottom edge sits in the control's bottom quarter.
      const fromBottom = root.bottom - count.bottom;
      check(
        `${who} count sits in the bottom-right corner`,
        fromBottom >= -TOL &&
          fromBottom <= root.height * 0.25 + TOL &&
          count.left > root.left + root.width / 2,
        `count bottom ${count.bottom} root bottom ${root.bottom} height ${root.height}`,
      );
    } else {
      // Single-line: the control fills the root's cross axis and the browser
      // centres its one line box in the control's content box, so the text
      // line centre is the control's centre. The count centre must match it.
      const textLineCentre = control.top + control.height / 2;
      const countCentre = count.top + count.height / 2;
      check(
        `${who} count centre aligns with the text line centre`,
        Math.abs(countCentre - textLineCentre) <= 1 &&
          count.left > root.left + root.width / 2,
        `count centre ${countCentre} text line centre ${textLineCentre} count left ${count.left}`,
      );
    }

    if (g.suffix) {
      check(
        `${who} count clears the suffix`,
        g.suffix.right <= count.left + TOL,
        JSON.stringify(g.suffix),
      );
    }
    if (g.indicator) {
      check(
        `${who} count clears the validation icon`,
        g.indicator.right <= count.left + TOL,
        JSON.stringify(g.indicator),
      );
    }
    if (g.message) {
      check(
        `${who} validation message sits below the control, outside the count's box`,
        g.message.top >= root.bottom - TOL && within(count, root),
        JSON.stringify({ message: g.message, root }),
      );
    }
  }
}

async function checkRecipeHook(page: Page, framework: Framework, label: string): Promise<void> {
  const selector = caseSelector(framework, "single");
  const plain = (await measure(page, framework, "single")).countFontSize;
  await page.evaluate(() =>
    document.documentElement.style.setProperty(
      "--poodle-recipe-text-input-char-count-font",
      "700 20px/1 serif",
    ),
  );
  const overridden = await page.evaluate((sel) => {
    const count = document.querySelector(`${sel} .poodle-text-input__char-count`);
    if (!count) {
      throw new Error(`missing count under ${sel}`);
    }
    return getComputedStyle(count).fontSize;
  }, selector);
  await page.evaluate(() =>
    document.documentElement.style.removeProperty("--poodle-recipe-text-input-char-count-font"),
  );
  check(
    `${label} ${framework} char-count recipe font hook applies`,
    overridden === "20px" && plain !== "20px",
    `plain=${plain} overridden=${overridden}`,
  );
}

/** One full-page image per theme, so a count stranded outside its section still shows. */
async function capture(page: Page, label: string): Promise<void> {
  if (!captureDir) {
    return;
  }
  mkdirSync(captureDir, { recursive: true });
  await page.screenshot({ path: join(captureDir, `${label}.png`), fullPage: true });
}

await withFixture(import.meta.url, async (origin) => {
  for (const [browserName, browserType] of engines) {
    await withBrowser(browserType, async (browser) => {
      for (const theme of themes) {
        const page = await browser.newPage({ viewport: { width: 720, height: 1400 } });
        await page.goto(`${origin}/?theme=${theme}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector(
          `${caseSelector("svelte", "multiline-invalid")} .poodle-text-input__control`,
        );
        await page.waitForSelector(
          `${caseSelector("react", "multiline-invalid")} .poodle-text-input__control`,
        );
        const label = `${browserName} ${theme}`;
        for (const framework of frameworks) {
          await showValidationMessages(page, framework);
        }
        if (browserName === "chromium") {
          await capture(page, theme);
        }
        for (const framework of frameworks) {
          await runChecks(page, framework, label);
          await checkRecipeHook(page, framework, label);
        }
        await page.close();
      }
    });
  }
});

finish("TextInput character count");
