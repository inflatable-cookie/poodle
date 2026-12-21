import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

/**
 * Pill appearance style evidence (g15.036). The paired web component tests can
 * only assert data attributes; they passed while a self-referential
 * `--poodle-pill-fill` custom-property cycle made `appearance="subtle"`
 * compute to a fully transparent background. This suite models the pill.css
 * cascade for the root element (and the optional dot), resolves the `var()`
 * chain with cycle detection, and pins the contract recipes for tint
 * preservation, promoted tint-border recipes (tones + custom accent), and
 * distinct subtle/badge treatments.
 */

const css = readFileSync(new URL("../src/styles/pill.css", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^@import\s+[^;]+;\s*$/gm, "");

type Declarations = Record<string, string>;

interface Rule {
  /** Attribute conditions on the pill root, e.g. { "data-tone": "info" }. */
  conditions: Record<string, string | null>;
  /** Which element the rule styles. */
  target: "root" | "dot";
  declarations: Declarations;
  /** Class + attribute count across the selector compounds. */
  specificity: number;
  order: number;
}

const ROOT = /^\.poodle-pill((?:\[data-[\w-]+(?:="[^"]*")?\])*)$/;
const DOT = /^\.poodle-pill((?:\[data-[\w-]+(?:="[^"]*")?\])*) \.poodle-pill__dot$/;
const CONDITIONS = /\[data-([\w-]+)(?:="([^"]*)")?\]/g;

function parseSelector(selector: string): Pick<Rule, "conditions" | "target" | "specificity"> | null {
  for (const [pattern, target] of [[ROOT, "root"], [DOT, "dot"]] as const) {
    const match = pattern.exec(selector.trim());
    if (!match) continue;
    const attrs = match[1] ?? "";
    const conditions: Record<string, string | null> = {};
    for (const condition of attrs.matchAll(CONDITIONS)) {
      const name = condition[1];
      if (!name) continue;
      // A bare attribute selector matches any value.
      conditions[`data-${name}`] = condition[2] ?? null;
    }
    return { conditions, target, specificity: 1 + [...attrs.matchAll(CONDITIONS)].length };
  }
  return null;
}

function parseRules(source: string): Rule[] {
  const rules: Rule[] = [];
  const blocks = source.matchAll(/([^{}]+)\{([^{}]*)\}/g);
  let order = 0;
  for (const block of blocks) {
    const declarations: Declarations = {};
    const body = block[2] ?? "";
    for (const declaration of body.matchAll(/(--[\w-]+|font-weight|letter-spacing|text-transform|opacity)\s*:\s*([^;]+);/g)) {
      const property = declaration[1];
      const value = declaration[2];
      if (!property || value === undefined) continue;
      declarations[property] = value.trim().replace(/\s+/g, " ");
    }
    for (const selector of (block[1] ?? "").split(",")) {
      const parsed = parseSelector(selector);
      if (parsed && Object.keys(declarations).length > 0) {
        rules.push({ ...parsed, declarations, order: order++ });
      }
    }
  }
  return rules;
}

const rules = parseRules(css);

function matches(rule: Rule, attrs: Record<string, string>): boolean {
  return Object.entries(rule.conditions).every(([name, value]) =>
    value === null ? name in attrs : attrs[name] === value);
}

/** Computes the winning declarations for an element, cascade order applied.
 *  The dot inherits the root's custom properties, then its own rules win. */
function cascade(target: Rule["target"], attrs: Record<string, string>): Declarations {
  const applicable = rules
    .filter((rule) => rule.target === target && matches(rule, attrs))
    .sort((a, b) => a.specificity - b.specificity || a.order - b.order);
  const computed: Declarations =
    target === "dot" ? { ...cascade("root", attrs) } : {};
  for (const rule of applicable) {
    Object.assign(computed, rule.declarations);
  }
  return computed;
}

/** Resolves var() references against the computed custom properties. */
function resolveVars(value: string, props: Declarations, stack: string[] = []): string {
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
    if (stack.includes(name)) {
      throw new Error(`custom property cycle: ${[...stack, name].join(" -> ")}`);
    }
    const owned = props[name];
    if (owned === "initial") {
      // An unregistered custom property resets to the guaranteed-invalid value.
      result += fallback !== null ? resolveVars(fallback, props, stack) : "";
    } else if (owned !== undefined) {
      // Component-owned variable: substitute through the cascade.
      result += resolveVars(owned, props, [...stack, name]);
    } else if (name.startsWith("--poodle-recipe-")) {
      // Optional recipe override hook: absent in these tests, so the authored
      // fallback recipe applies.
      result += fallback !== null ? resolveVars(fallback, props, stack) : "";
    } else {
      // Theme token or inline component property: provided outside this
      // stylesheet, so the whole expression stays literal.
      result += value.slice(start, j);
    }
    i = j;
  }
  return result;
}

function resolved(target: Rule["target"], attrs: Record<string, string>, name: string): string {
  const props = cascade(target, attrs);
  const value = props[name];
  if (value === undefined) throw new Error(`${name} is not set for ${JSON.stringify(attrs)}`);
  return resolveVars(value, props);
}

const TONES = ["neutral", "info", "success", "warning", "danger"];
const APPEARANCES = ["tint", "solid", "subtle", "badge"];

describe("pill.css appearance recipes", () => {
  test("solid paints its fill to the border edge so every appearance is the same size", () => {
    expect(css).toContain("background-clip: border-box");
    expect(css).not.toContain("background-clip: padding-box");
  });

  test("no rule assigns a custom property in terms of itself", () => {
    for (const rule of rules) {
      for (const [name, value] of Object.entries(rule.declarations)) {
        expect(value.includes(`var(${name})`)).toBe(false);
      }
    }
  });

  test("every tone x appearance combination resolves without a cycle", () => {
    for (const tone of TONES) {
      for (const appearance of APPEARANCES) {
        for (const accent of [null, "custom"]) {
          const attrs: Record<string, string> = { "data-tone": tone, "data-appearance": appearance };
          if (accent) attrs["data-accent"] = accent;
          for (const name of ["--poodle-pill-fill", "--poodle-pill-border", "--poodle-pill-text"]) {
            const value = resolved("root", attrs, name);
            // Every component-owned variable must resolve through the cascade;
            // only --poodle-pill-accent stays literal (the component sets it
            // inline when a custom accent is provided).
            const leftovers = [...value.matchAll(/var\((--poodle-pill-[\w-]+)/g)]
              .map((m) => m[1])
              .filter((name): name is string => Boolean(name));
            const allowed = attrs["data-accent"] === "custom" ? ["--poodle-pill-accent"] : [];
            for (const leftover of new Set(leftovers)) {
              expect(allowed).toContain(leftover);
            }
          }
        }
      }
    }
  });

  test("default and explicit tint preserve the ordinary tone-tinted shell with no border", () => {
    const explicitTint = cascade("root", { "data-tone": "neutral", "data-appearance": "tint" });
    const implicit = cascade("root", { "data-tone": "neutral" });
    expect(explicitTint).toEqual(implicit);

    const neutralFill = resolved("root", { "data-tone": "neutral", "data-appearance": "tint" }, "--poodle-pill-fill");
    const neutralBorder = resolved("root", { "data-tone": "neutral", "data-appearance": "tint" }, "--poodle-pill-border");
    const neutralOutline = resolved("root", { "data-tone": "neutral", "data-appearance": "tint" }, "--poodle-pill-outline");
    const neutralText = resolved("root", { "data-tone": "neutral", "data-appearance": "tint" }, "--poodle-pill-text");
    expect(neutralFill).toContain("--poodle-style-surface-fill");
    expect(neutralBorder).toBe("transparent");
    expect(neutralOutline).toContain("--poodle-style-surface-border");
    expect(neutralText).toBe("var(--poodle-color-text-secondary)");

    for (const tone of ["info", "success", "warning", "danger"] as const) {
      const attrs = { "data-tone": tone, "data-appearance": "tint" };
      const fill = resolved("root", attrs, "--poodle-pill-fill");
      const border = resolved("root", attrs, "--poodle-pill-border");
      const outline = resolved("root", attrs, "--poodle-pill-outline");
      expect(fill).toContain(`--poodle-color-status-${tone}`);
      expect(border).toBe("transparent");
      expect(outline).toContain(`--poodle-color-status-${tone}`);
      expect(fill).not.toBe(neutralFill);
      expect(resolved("root", attrs, "--poodle-pill-text")).toBe("var(--poodle-color-text-primary)");
    }
  });

  test("subtle halves the tint fill and leaves border and text alone", () => {
    for (const tone of TONES) {
      const tintAttrs = { "data-tone": tone, "data-appearance": "tint" };
      const subtleAttrs = { "data-tone": tone, "data-appearance": "subtle" };
      const tint = cascade("root", tintAttrs);
      const subtle = cascade("root", subtleAttrs);
      const tintFill = resolved("root", tintAttrs, "--poodle-pill-fill");
      const subtleFill = resolved("root", subtleAttrs, "--poodle-pill-fill");

      expect(subtleFill).not.toBe(tintFill);
      expect(subtleFill).toContain(tintFill);
      expect(subtleFill).toContain("transparent");
      expect(resolved("root", subtleAttrs, "--poodle-pill-border")).toBe(
        resolved("root", tintAttrs, "--poodle-pill-outline"),
      );
      expect(resolved("root", subtleAttrs, "--poodle-pill-border")).not.toBe("transparent");
      expect(subtle["--poodle-pill-text"]).toBe(tint["--poodle-pill-text"]);
    }
  });

  test("solid tints the opaque surface with primary foreground and no border", () => {
    for (const tone of TONES) {
      const attrs = { "data-tone": tone, "data-appearance": "solid" };
      const fill = resolved("root", attrs, "--poodle-pill-fill");
      const border = resolved("root", attrs, "--poodle-pill-border");
      const tintFill = resolved("root", { "data-tone": tone, "data-appearance": "tint" }, "--poodle-pill-fill");

      expect(border).toBe("transparent");
      expect(fill).not.toBe(tintFill);
      expect(fill).toContain("var(--poodle-color-background-surface)");
      expect(fill).not.toContain("transparent");
      expect(resolved("root", attrs, "--poodle-pill-text")).toBe("var(--poodle-color-text-primary)");
      const expectedBase = tone === "neutral" ? "--poodle-color-text-secondary" : `--poodle-color-status-${tone}`;
      expect(fill).toContain(expectedBase);
    }
  });

  test("solid with a custom accent uses the accent as the tone base", () => {
    const customSolid = { "data-tone": "neutral", "data-appearance": "solid", "data-accent": "custom" };
    const neutralSolid = { "data-tone": "neutral", "data-appearance": "solid" };
    const customTint = { "data-tone": "neutral", "data-appearance": "tint", "data-accent": "custom" };
    const fill = resolved("root", customSolid, "--poodle-pill-fill");
    const border = resolved("root", customSolid, "--poodle-pill-border");

    expect(border).toBe("transparent");
    expect(fill).toContain("var(--poodle-pill-accent)");
    expect(fill).toContain("var(--poodle-color-background-surface)");
    expect(fill).not.toBe(resolved("root", neutralSolid, "--poodle-pill-fill"));
    expect(fill).not.toBe(resolved("root", customTint, "--poodle-pill-fill"));
    expect(resolved("root", customSolid, "--poodle-pill-text")).toBe("var(--poodle-color-text-primary)");
  });

  test("custom accent foregrounds keep their recipe overrides", () => {
    for (const appearance of APPEARANCES) {
      const attrs = { "data-tone": "neutral", "data-appearance": appearance, "data-accent": "custom" };
      const props = cascade("root", attrs);
      const hook = appearance === "solid" ? "--poodle-recipe-pill-solid-text" : "--poodle-recipe-pill-text";
      const text = props["--poodle-pill-text"]!;
      expect(resolveVars(text, props)).toBe("var(--poodle-color-text-primary)");
      expect(resolveVars(text, { ...props, [hook]: "#123456" })).toBe("#123456");
    }
  });

  test("muted drops the fill and uses secondary text in every appearance", () => {
    const tintOutline = resolved("root", { "data-tone": "success", "data-appearance": "tint" }, "--poodle-pill-outline");
    for (const appearance of APPEARANCES) {
      const attrs = { "data-tone": "success", "data-appearance": appearance, "data-muted": "true" };
      expect(resolved("root", attrs, "--poodle-pill-fill")).toBe("transparent");
      expect(resolved("root", attrs, "--poodle-pill-border")).toBe(tintOutline);
      expect(resolved("root", attrs, "--poodle-pill-text")).toBe("var(--poodle-color-text-secondary)");
    }
  });

  test("solid paints the dot with the primary foreground; tint keeps tone dots", () => {
    expect(cascade("dot", { "data-tone": "neutral", "data-appearance": "tint" })["--poodle-pill-dot-fill"]).toBeUndefined();
    for (const tone of ["info", "success", "warning", "danger"] as const) {
      const toneDot = resolved("dot", { "data-tone": tone, "data-appearance": "tint" }, "--poodle-pill-dot-fill");
      expect(toneDot).toBe(`var(--poodle-color-status-${tone})`);
      expect(resolved("dot", { "data-tone": tone, "data-appearance": "solid" }, "--poodle-pill-dot-fill"))
        .toBe("var(--poodle-color-text-primary)");
    }
    expect(resolved("dot", { "data-tone": "neutral", "data-appearance": "solid" }, "--poodle-pill-dot-fill"))
      .toBe("var(--poodle-color-text-primary)");
    expect(resolved("dot", { "data-tone": "neutral", "data-appearance": "tint", "data-accent": "custom" }, "--poodle-pill-dot-fill"))
      .toBe("var(--poodle-pill-accent)");
  });

  test("badge keeps its typography and its own distinct recipes", () => {
    const base = cascade("root", { "data-tone": "success", "data-appearance": "tint" });
    const badge = cascade("root", { "data-tone": "success", "data-appearance": "badge" });
    const badgeWeightVar = badge["font-weight"]?.match(/^var\((--[\w-]+)\)$/)?.[1];
    expect(badgeWeightVar).toBeDefined();
    expect(badge["font-weight"]).not.toBe(base["font-weight"]);
    expect(
      readFileSync(new URL("../src/tokens/generated/css/poodle-style-default.css", import.meta.url), "utf8"),
    ).toContain(`${badgeWeightVar}:`);
    expect(badge["letter-spacing"]).toBeDefined();
    expect(badge["text-transform"]).toBe("uppercase");

    const badgeFill = resolved("root", { "data-tone": "success", "data-appearance": "badge" }, "--poodle-pill-fill");
    const tintFill = resolved("root", { "data-tone": "success", "data-appearance": "tint" }, "--poodle-pill-fill");
    const solidFill = resolved("root", { "data-tone": "success", "data-appearance": "solid" }, "--poodle-pill-fill");
    expect(badgeFill).toContain("--poodle-color-status-success");
    expect(badgeFill).not.toBe(tintFill);
    expect(badgeFill).not.toBe(solidFill);

    const neutralBadge = { "data-tone": "neutral", "data-appearance": "badge" };
    expect(resolved("root", neutralBadge, "--poodle-pill-fill"))
      .toBe(resolved("root", { "data-tone": "neutral", "data-appearance": "tint" }, "--poodle-pill-fill"));
    expect(resolved("root", neutralBadge, "--poodle-pill-text")).toBe("var(--poodle-color-text-secondary)");
  });
});
