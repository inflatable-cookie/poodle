import { expect, test } from "bun:test";
import { Window } from "happy-dom";

import {
  applyCustomTheme,
  resolveTheme,
  themeCssProperties,
  themePresets,
  themeTokens,
  type ThemeSettings,
} from "../src/index";
import { contrast, parseColor, type ThemeColor } from "../src/theme-color";
import { themeRoleTokens } from "../src/theme-tokens";
import { cssVars } from "../src/tokens/generated/ts/index";
import { customThemeTokenCases, presetSettings, schemes, themeTokenCases } from "./theme-cases";

import customVectors from "./theme-tokens.custom.vectors.json";
import vectors from "./theme-tokens.vectors.json";

const colorTokens = Object.keys(cssVars).filter((path) => path.startsWith("color.")).sort();

test("pins the tokens of every preset", () => {
  const actual = Object.fromEntries(themeTokenCases().map(({ id, tokens }) => [id, tokens]));
  expect(Object.keys(actual)).toHaveLength(13);
  expect<unknown>(actual).toEqual(vectors);
});

test("every resolver role feeds exactly one token in the schema", () => {
  const roles = Object.keys(resolveTheme({}).roles).sort();
  expect(Object.keys(themeRoleTokens).sort()).toEqual(roles);
  const fed = Object.values(themeRoleTokens);
  expect(new Set(fed).size).toBe(roles.length);
  for (const path of fed) expect(colorTokens).toContain(path);
});

test("covers every semantic colour token", () => {
  for (const scheme of schemes) {
    expect(Object.keys(themeTokens(resolveTheme({ scheme }).roles, scheme)).sort()).toEqual(colorTokens);
  }
});

test("applies the layer, tertiary, inverse and border rulings", () => {
  for (const scheme of schemes) {
    const { roles } = resolveTheme({ scheme, base: "#967c4c", baseBlend: 0.45, accent: "#c96442" });
    const actual = themeTokens(roles, scheme);
    const color = (value: string): ThemeColor => parseColor(value.slice(0, 7))!;
    const light = scheme === "light";
    const rgb = (role: keyof typeof roles) => roles[role].slice(0, 3);
    expect(color(actual["color.background.canvas"]).slice(0, 3)).toEqual(rgb(light ? "layer.surface" : "layer.canvas"));
    expect(color(actual["color.background.surface"]).slice(0, 3)).toEqual(rgb(light ? "layer.canvas" : "layer.surface"));
    expect(color(actual["color.accent.on"]).slice(0, 3)).toEqual(rgb("accent.on"));
    expect(color(actual["color.text.inverse"]).slice(0, 3)).toEqual(rgb(light ? "layer.overlay" : "layer.canvas"));
    expect(actual["color.border.default"]).toBe(actual["color.border.subtle"]);
  }
  for (const preset of themePresets) {
    const { roles } = resolveTheme(presetSettings(preset, preset[2], true));
    const tertiary = parseColor(themeTokens(roles, preset[2])["color.text.tertiary"])!;
    for (const layer of ["layer.canvas", "layer.surface", "layer.raised", "layer.overlay"] as const) {
      expect(contrast(tertiary, roles[layer]), `${preset[0]} ${layer}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("emits standalone CSS hex colours for all presets and contrast extremes", () => {
  const settings: ThemeSettings[] = [
    ...themePresets.flatMap((preset) => [presetSettings(preset, preset[2], true), presetSettings(preset, preset[2], false)]),
    { scheme: "dark", base: "mono", baseBlend: 0, accent: "#2f6fed", accentBlend: 0.5, contrast: 2 },
    { scheme: "light", base: "#967c4c", baseBlend: 0.45, accent: "#ffd400", contrast: 0.5 },
  ];
  for (const input of settings) {
    const actual = themeTokens(resolveTheme(input).roles, input.scheme!);
    for (const [path, color] of Object.entries(actual)) {
      expect(color, path).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
    }
  }
});

test("pins the tokens of custom, non-preset settings", () => {
  expect<unknown>(customThemeTokenCases()).toEqual(customVectors);
});

test("themeCssProperties keys every colour token by its custom property", () => {
  const settings: ThemeSettings = { scheme: "light", base: "#4b6b8a", accent: "#e0457b", accentBlend: 0.6 };
  const properties = themeCssProperties(settings);
  const tokens = themeTokens(resolveTheme(settings).roles, "light");
  expect(Object.keys(properties).sort()).toEqual(
    Object.keys(tokens).map((path) => cssVars[path as keyof typeof cssVars]).sort(),
  );
  for (const [path, color] of Object.entries(tokens)) {
    expect(properties[cssVars[path as keyof typeof cssVars]], path).toBe(color);
  }
  expect(themeCssProperties({})).toEqual(themeCssProperties({ scheme: "dark" }));
});

function element(): HTMLElement {
  return new Window().document.createElement("div") as unknown as HTMLElement;
}

test("applyCustomTheme writes the properties and colour-scheme, and cleans up to the prior values", () => {
  const node = element();
  const accent = cssVars["color.accent.base"];
  node.style.setProperty(accent, "#123456");
  node.style.setProperty("color-scheme", "light");

  const dark: ThemeSettings = { scheme: "dark", base: "#2a3550", baseBlend: 0.6, accent: "#ffd400" };
  const cleanup = applyCustomTheme(node, dark);
  expect(node.style.getPropertyValue(accent)).toBe(themeCssProperties(dark)[accent]!);
  expect(node.style.getPropertyValue("color-scheme")).toBe("dark");

  cleanup();
  expect(node.style.getPropertyValue(accent)).toBe("#123456");
  expect(node.style.getPropertyValue("color-scheme")).toBe("light");
});

test("applyCustomTheme removes what it wrote when nothing was set before", () => {
  const node = element();
  const accent = cssVars["color.accent.base"];
  const cleanup = applyCustomTheme(node, { scheme: "light" });
  expect(node.style.getPropertyValue(accent)).not.toBe("");
  expect(node.style.getPropertyValue("color-scheme")).toBe("light");
  cleanup();
  expect(node.style.getPropertyValue(accent)).toBe("");
  expect(node.style.getPropertyValue("color-scheme")).toBe("");
});

test("re-applying replaces the theme, and a stale cleanup leaves the current one alone", () => {
  const node = element();
  const accent = cssVars["color.accent.base"];
  const first = applyCustomTheme(node, { scheme: "light", accent: "#e0457b" });
  const second: ThemeSettings = { scheme: "dark", accent: "#7ad0c2" };
  const current = applyCustomTheme(node, second);

  first();
  expect(node.style.getPropertyValue(accent)).toBe(themeCssProperties(second)[accent]!);
  expect(node.style.getPropertyValue("color-scheme")).toBe("dark");

  current();
  expect(node.style.getPropertyValue(accent)).toBe("");
  expect(node.style.getPropertyValue("color-scheme")).toBe("");
});
