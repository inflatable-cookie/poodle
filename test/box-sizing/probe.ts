/**
 * Box-sizing reset independence proof (poodle#404).
 *
 * Renders every Svelte catalogue specimen twice — once with the preview's
 * global `* { box-sizing: border-box; }` reset in effect, and once with the
 * reset removed from Poodle's own elements only. Every Poodle element's box
 * must match within 0.5px; an app without a global reset must lay out the
 * same as one with it.
 *
 * The preview's global `*` reset rule is narrowed to `*:not([data-poodle-probe])`
 * for the second measurement. Poodle elements are therefore left to Poodle's
 * own stylesheets (including any explicit `box-sizing` rule), while preview
 * scaffolding keeps the reset so its container geometry stays constant.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { chromium } from "playwright";
import type { Page } from "playwright";
import { createServer } from "vite";

import { allComponents } from "../../packages/svelte/preview/src/component-registry";
import { pinPage } from "../visual/capture";

const repoRoot = resolve(import.meta.dir, "../..");
const previewRoot = resolve(repoRoot, "packages/svelte/preview");
const stylesDir = resolve(repoRoot, "packages/core/src/styles");

const TOLERANCE = 0.5;

const FREEZE_CSS = `
  *, *::before, *::after {
    transition-duration: 0s !important;
    transition-delay: 0s !important;
    animation-duration: 0s !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    caret-color: transparent !important;
  }
  html { scroll-behavior: auto !important; }
`;

type Box = {
  tag: string;
  className: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

type Difference = {
  slug: string;
  path: string;
  tag: string;
  className: string;
  key: "left" | "top" | "width" | "height";
  withReset: number;
  withoutReset: number;
};

function poodleClasses(): Array<string> {
  const classes = new Set<string>();
  for (const file of readdirSync(stylesDir).filter((name) => name.endsWith(".css"))) {
    const css = readFileSync(resolve(stylesDir, file), "utf8").replaceAll(/\/\*[\s\S]*?\*\//g, "");
    for (const match of css.matchAll(/\.(poodle-[A-Za-z0-9_-]+)/g)) {
      if (match[1]) {
        classes.add(match[1]);
      }
    }
  }
  return [...classes].sort();
}

function boxSignature(): string {
  const after: Array<string> = [];
  for (const element of document.querySelectorAll<HTMLElement>("[data-poodle-probe]")) {
    const rect = element.getBoundingClientRect();
    after.push(
      `${rect.left.toFixed(2)},${rect.top.toFixed(2)},${rect.width.toFixed(2)},${rect.height.toFixed(2)}`,
    );
  }
  return after.join(";");
}

async function waitForStableBoxes(page: Page): Promise<void> {
  let previous = "";
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    const current = await page.evaluate(boxSignature);
    if (current === previous) {
      return;
    }
    previous = current;
    await page.waitForTimeout(20);
  }
}

async function measure(page: Page): Promise<Record<string, Box>> {
  return page.evaluate(() => {
    const result: Record<string, Box> = {};
    const elements = [...document.querySelectorAll<HTMLElement>("[data-poodle-probe]")];
    for (const element of elements) {
      const chain: Array<number> = [];
      for (
        let node: Element | null = element;
        node && node !== document.documentElement;
        node = node.parentElement
      ) {
        const parent = node.parentElement;
        if (!parent) {
          break;
        }
        chain.push([...parent.children].indexOf(node));
      }
      const path = chain.reverse().join("/");
      const rect = element.getBoundingClientRect();
      result[path] = {
        tag: element.tagName.toLowerCase(),
        className: element.getAttribute("class") ?? "",
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
    }
    return result;
  });
}

const watchdog = setTimeout(() => {
  console.error("box-sizing reset probe exceeded its 180 second bound");
  process.exit(124);
}, 180_000);
watchdog.unref();

const server = await createServer({
  configFile: resolve(previewRoot, "vite.config.ts"),
  root: previewRoot,
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0, strictPort: false },
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

try {
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    throw new Error("Vite did not open a TCP listener");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  browser = await chromium.launch({ headless: true, timeout: 30_000 });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await pinPage(page);
  const pageErrors: Array<string> = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const classes = poodleClasses();
  const slugs = allComponents.map((entry) => entry.slug);
  const differences: Array<Difference> = [];

  let first = true;
  for (const slug of slugs) {
    if (first) {
      await page.goto(
        `${baseUrl}/?capture=specimen&theme=eclipse&density=compact&controlSize=sm#components/${slug}`,
        { waitUntil: "domcontentloaded", timeout: 60_000 },
      );
      first = false;
      await page.addStyleTag({ content: FREEZE_CSS });
    } else {
      await page.evaluate((nextSlug) => {
        window.location.hash = `#components/${nextSlug}`;
      }, slug);
    }

    await page.waitForFunction(
      (wanted) => document.querySelector(`[data-specimen-capture="${wanted}"]`) !== null,
      slug,
      { timeout: 30_000 },
    );
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.evaluate((poodleClassNames) => {
      const set = new Set(poodleClassNames);
      for (const element of document.querySelectorAll("*")) {
        const match = [...element.classList].some((name) => set.has(name));
        if (match) {
          element.setAttribute("data-poodle-probe", "");
        } else {
          element.removeAttribute("data-poodle-probe");
        }
      }
    }, classes);
    await waitForStableBoxes(page);
    const withReset = await measure(page);

    const narrowed = await page.evaluate(() => {
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes the page callback and its local helper.
      const isStyleRule = (rule: CSSRule): rule is CSSStyleRule =>
        rule.type === CSSRule.STYLE_RULE && "selectorText" in rule && "style" in rule;
      let matched = 0;
      for (const sheet of document.styleSheets) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const rule of rules) {
          if (!isStyleRule(rule)) {
            continue;
          }
          if (
            rule.selectorText === "*" &&
            rule.style.getPropertyValue("box-sizing").trim() === "border-box"
          ) {
            rule.selectorText = "*:not([data-poodle-probe])";
            matched += 1;
          }
        }
      }
      return matched;
    });
    if (narrowed !== 1) {
      throw new Error(`expected one global box-sizing reset rule, found ${narrowed}`);
    }
    await waitForStableBoxes(page);
    const withoutReset = await measure(page);
    await page.evaluate(() => {
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes the page callback and its local helper.
      const isStyleRule = (rule: CSSRule): rule is CSSStyleRule =>
        rule.type === CSSRule.STYLE_RULE && "selectorText" in rule && "style" in rule;
      for (const sheet of document.styleSheets) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const rule of rules) {
          if (!isStyleRule(rule)) {
            continue;
          }
          if (
            (rule.selectorText === ":not([data-poodle-probe])" ||
              rule.selectorText === "*:not([data-poodle-probe])") &&
            rule.style.getPropertyValue("box-sizing") === "border-box"
          ) {
            rule.selectorText = "*";
          }
        }
      }
    });

    const paths = new Set([...Object.keys(withReset), ...Object.keys(withoutReset)]);
    for (const path of paths) {
      const a = withReset[path];
      const b = withoutReset[path];
      if (!a || !b) {
        differences.push({
          slug,
          path,
          tag: a?.tag ?? b?.tag ?? "",
          className: a?.className ?? b?.className ?? "",
          key: "width",
          withReset: a?.width ?? 0,
          withoutReset: b?.width ?? 0,
        });
        continue;
      }
      for (const key of ["left", "top", "width", "height"] as const) {
        const delta = Math.abs(a[key] - b[key]);
        if (delta > TOLERANCE) {
          differences.push({
            slug,
            path,
            tag: a.tag,
            className: a.className,
            key,
            withReset: a[key],
            withoutReset: b[key],
          });
        }
      }
    }
  }

  console.log(`checked ${slugs.length} specimens, ${classes.length} Poodle classes`);
  if (differences.length > 0) {
    console.log(`\n${differences.length} box differences over ${TOLERANCE}px without the reset:`);
    const bySlug = new Map<string, Array<Difference>>();
    for (const diff of differences) {
      const list = bySlug.get(diff.slug) ?? [];
      list.push(diff);
      bySlug.set(diff.slug, list);
    }
    for (const [slug, list] of bySlug) {
      console.log(`\n${slug}`);
      const byPath = new Map<string, Array<Difference>>();
      for (const diff of list) {
        const grouped = byPath.get(diff.path) ?? [];
        grouped.push(diff);
        byPath.set(diff.path, grouped);
      }
      for (const grouped of byPath.values()) {
        const first = grouped[0];
        if (!first) {
          continue;
        }
        const detail = grouped
          .map((d) => `${d.key} ${d.withReset.toFixed(1)} -> ${d.withoutReset.toFixed(1)}`)
          .join(", ");
        console.log(`  ${first.tag}.${first.className.trim().replaceAll(/\s+/g, ".")} — ${detail}`);
      }
    }
    process.exitCode = 1;
  } else {
    console.log("every Poodle element box matches with and without the reset");
  }
  if (pageErrors.length > 0) {
    console.error(`page errors: ${pageErrors.join(" | ")}`);
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
  clearTimeout(watchdog);
}
