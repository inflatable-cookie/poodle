import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

/**
 * Card-item fill cascade (g18.004). happy-dom cannot resolve recipe var()
 * chains at computed-value time, so this suite models the tabs.css cascade
 * for the item wrapper and tab button the same way pill-appearance-styles
 * models pill.css.
 */

const css = readFileSync(new URL("../src/styles/tabs.css", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^@import\s+[^;]+;\s*$/gm, "");

type Declarations = Record<string, string>;

interface Rule {
  root: Record<string, string>;
  item: Record<string, string>;
  hover: boolean;
  target: "item" | "tab";
  declarations: Declarations;
  specificity: number;
  order: number;
}

const ATTR = /\[([^\]]+)\]/g;
const ITEM =
  /^\.poodle-tabs((?:\[[^\]]+\])*) \.poodle-tabs__item((?:\[[^\]]+\])*)(?::hover)?$/;
const BARE_ITEM = /^\.poodle-tabs__item((?:\[[^\]]+\])*)(?::hover)?$/;
const TAB = /^(?:\.poodle-tabs((?:\[[^\]]+\])*) )\.poodle-tabs__tab$/;
const BARE_TAB = /^\.poodle-tabs__tab$/;

function parseAttrs(chunk: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of chunk.matchAll(ATTR)) {
    const captured = match[1];
    if (!captured) continue;
    const [name, raw] = captured.split("=");
    if (!name) continue;
    attrs[name] = (raw ?? "true").replaceAll('"', "");
  }
  return attrs;
}

function parseSelector(selector: string): Omit<Rule, "declarations" | "order"> | null {
  const trimmed = selector.trim();
  if (trimmed.includes(" .poodle-tabs__tab") && trimmed.includes(".poodle-tabs__item")) {
    return null;
  }
  const itemMatch = ITEM.exec(trimmed) ?? BARE_ITEM.exec(trimmed);
  if (itemMatch) {
    const root = itemMatch.length > 2 ? parseAttrs(itemMatch[1] ?? "") : {};
    const item = parseAttrs(itemMatch[itemMatch.length - 1] ?? "");
    const hover = trimmed.endsWith(":hover");
    const specificity =
      (trimmed.includes(".poodle-tabs") ? 1 : 0) +
      1 +
      Object.keys(root).length +
      Object.keys(item).length +
      (hover ? 1 : 0);
    return { root, item, hover, target: "item", specificity };
  }
  const tabMatch = TAB.exec(trimmed) ?? (BARE_TAB.test(trimmed) ? (["", ""] as unknown as RegExpExecArray) : null);
  if (tabMatch) {
    const root = parseAttrs(typeof tabMatch[1] === "string" ? tabMatch[1] : "");
    return {
      root,
      item: {},
      hover: false,
      target: "tab",
      specificity: 1 + Object.keys(root).length,
    };
  }
  return null;
}

function parseRules(source: string): Rule[] {
  const rules: Rule[] = [];
  let order = 0;
  for (const block of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations: Declarations = {};
    const body = block[2] ?? "";
    for (const declaration of body.matchAll(/(background|border|border-color|border-radius)\s*:\s*([^;]+);/g)) {
      const property = declaration[1];
      const value = declaration[2];
      if (!property || value === undefined) continue;
      declarations[property] = value.trim().replace(/\s+/g, " ");
    }
    if (Object.keys(declarations).length === 0) continue;
    for (const selector of (block[1] ?? "").split(",")) {
      const parsed = parseSelector(selector);
      if (parsed) rules.push({ ...parsed, declarations, order: order++ });
    }
  }
  return rules;
}

const rules = parseRules(css);

function resolveRecipeVars(value: string, overrides: Record<string, string> = {}): string {
  let result = "";
  let i = 0;
  while (i < value.length) {
    const start = value.indexOf("var(", i);
    if (start === -1) return result + value.slice(i);
    result += value.slice(i, start);
    let depth = 1;
    let j = start + 4;
    while (j < value.length && depth > 0) {
      if (value[j] === "(") depth++;
      if (value[j] === ")") depth--;
      j++;
    }
    const inner = value.slice(start + 4, j - 1);
    let split = -1;
    let innerDepth = 0;
    for (let k = 0; k < inner.length; k++) {
      if (inner[k] === "(") innerDepth++;
      if (inner[k] === ")") innerDepth--;
      if (inner[k] === "," && innerDepth === 0) {
        split = k;
        break;
      }
    }
    const name = (split === -1 ? inner : inner.slice(0, split)).trim();
    const fallback = split === -1 ? null : inner.slice(split + 1).trim();
    if (name in overrides) {
      result += overrides[name]!;
    } else if (name.startsWith("--poodle-recipe-") && fallback !== null) {
      result += resolveRecipeVars(fallback, overrides);
    } else {
      result += value.slice(start, j);
    }
    i = j;
  }
  return result;
}

const HOOK = "--poodle-recipe-tabs-card-item-fill";

function matches(
  rule: Rule,
  query: { variant: string; selected: boolean; fill: string; hover?: boolean },
): boolean {
  const root: Record<string, string> = {
    "data-variant": query.variant,
    "data-active-fill": query.fill,
  };
  const item: Record<string, string> = query.selected ? { "data-selected": "true" } : {};
  if (!Object.entries(rule.root).every(([name, value]) => root[name] === value)) return false;
  if (!Object.entries(rule.item).every(([name, value]) => item[name] === value)) return false;
  if (rule.hover && query.hover !== true) return false;
  return true;
}

function cascade(
  target: Rule["target"],
  query: { variant: string; selected: boolean; fill: string; hover?: boolean },
): Declarations {
  const applicable = rules
    .filter((rule) => rule.target === target && matches(rule, query))
    .sort((a, b) => a.specificity - b.specificity || a.order - b.order);
  const computed: Declarations = {};
  for (const rule of applicable) Object.assign(computed, rule.declarations);
  return computed;
}

function resolveBackground(
  target: Rule["target"],
  query: { variant: string; selected: boolean; fill: string; hover?: boolean },
  overrides: Record<string, string> = {},
): string | undefined {
  const bg = cascade(target, query).background;
  return bg === undefined ? undefined : resolveRecipeVars(bg, overrides);
}

describe("tabs.css card item fill", () => {
  test("the card-item recipe hook overrides card idle items only", () => {
    const hooked = rules.filter((rule) =>
      Object.values(rule.declarations).some((value) => value.includes(HOOK)),
    );
    expect(hooked.length).toBeGreaterThan(0);
    for (const rule of hooked) {
      expect(rule.target).toBe("item");
      expect(rule.root["data-variant"]).toBe("card");
    }

    const override = { [HOOK]: "rgb(10, 20, 30)" };
    expect(resolveBackground("item", { variant: "card", selected: false, fill: "tint" }, override)).toBe(
      "rgb(10, 20, 30)",
    );
    expect(resolveBackground("tab", { variant: "card", selected: false, fill: "tint" }, override)).toBe(
      resolveBackground("tab", { variant: "card", selected: false, fill: "tint" }),
    );
    expect(resolveBackground("item", { variant: "pill", selected: false, fill: "tint" }, override)).toBeUndefined();
    expect(resolveBackground("item", { variant: "block", selected: false, fill: "tint" }, override)).toBe(
      resolveBackground("item", { variant: "block", selected: false, fill: "tint" }),
    );
  });

  test("inactive cards rest transparent while the selected card carries the one fill", () => {
    const inactive = cascade("item", { variant: "card", selected: false, fill: "tint" });
    const inactiveBg = resolveBackground("item", { variant: "card", selected: false, fill: "tint" });
    expect(inactiveBg).toBe("transparent");
    expect(inactive.border).toBeUndefined();
    expect(inactive["border-color"]).toBeUndefined();

    // Tab buttons stay transparent so the item wrapper owns the card surface.
    expect(resolveBackground("tab", { variant: "card", selected: false, fill: "tint" })).toBe("transparent");

    const selected = cascade("item", { variant: "card", selected: true, fill: "tint" });
    const selectedBg = resolveBackground("item", { variant: "card", selected: true, fill: "tint" });
    expect(selectedBg).toBeDefined();
    expect(selectedBg).not.toBe(inactiveBg);
    expect(selectedBg).not.toBe("transparent");
    expect(selected.border).toBeUndefined();
  });

  test("tint and solid replace the base surface on the selected card", () => {
    const override = { [HOOK]: "rgb(10, 20, 30)" };
    const inactive = resolveBackground("item", { variant: "card", selected: false, fill: "solid" });
    const tint = resolveBackground("item", { variant: "card", selected: true, fill: "tint" });
    const solid = resolveBackground("item", { variant: "card", selected: true, fill: "solid" });

    expect(tint).not.toBe(inactive);
    expect(solid).not.toBe(inactive);
    expect(solid).not.toBe(tint);
    expect(resolveBackground("item", { variant: "card", selected: false, fill: "solid" }, override)).toBe(
      "rgb(10, 20, 30)",
    );
    expect(resolveBackground("item", { variant: "card", selected: true, fill: "tint" }, override)).toBe(tint);
    expect(resolveBackground("item", { variant: "card", selected: true, fill: "solid" }, override)).toBe(solid);
  });

  test("activeFill none keeps the card's transparent idle surface and leaves pill/block unfilled", () => {
    const override = { [HOOK]: "rgb(10, 20, 30)" };
    const idleCard = resolveBackground("item", { variant: "card", selected: false, fill: "none" });
    const card = resolveBackground("item", { variant: "card", selected: true, fill: "none" });
    const cardHover = resolveBackground("item", { variant: "card", selected: true, fill: "none", hover: true });

    expect(card).toBe(idleCard);
    expect(cardHover).toBe(idleCard);
    expect(resolveBackground("item", { variant: "card", selected: true, fill: "none" }, override)).toBe(
      "rgb(10, 20, 30)",
    );
    expect(resolveBackground("item", { variant: "card", selected: true, fill: "none", hover: true }, override)).toBe(
      "rgb(10, 20, 30)",
    );

    expect(resolveBackground("item", { variant: "pill", selected: true, fill: "none" })).toBe("transparent");
    expect(resolveBackground("item", { variant: "block", selected: true, fill: "none" })).toBe("transparent");
    expect(resolveBackground("item", { variant: "pill", selected: false, fill: "none" })).toBeUndefined();
    expect(resolveBackground("item", { variant: "block", selected: false, fill: "none" })).toBeUndefined();
  });
});
