import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

import { resolveTheme, themePresets, themeTokens, type ThemeSettings } from "../src/index";
import { contrast, parseColor, type ThemeColor } from "../src/theme-color";
import { themeRoleTokens } from "../src/theme-tokens";
import { cssVars, tokens } from "../src/tokens/generated/ts/index";
import { themes } from "../src/tokens/generated/ts/themes";
import { presetSettings, schemes, themeTokenCases } from "./theme-cases";

import vectors from "./theme-tokens.vectors.json";

const colorTokens = Object.keys(cssVars).filter((path) => path.startsWith("color.")).sort();

function* colorPaths(value: unknown, path = ""): Generator<string> {
  if (value === null || typeof value !== "object") return;
  if ("$type" in value) {
    if (value.$type === "color") yield path;
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    yield* colorPaths(child, path ? `${path}.${key}` : key);
  }
}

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

test("covers every semantic colour token, including the authored theme colours", () => {
  for (const scheme of schemes) {
    expect(Object.keys(themeTokens(resolveTheme({ scheme }).roles, scheme)).sort()).toEqual(colorTokens);
  }
  const sources = new URL("../../tokens/schema/modes/themes/", import.meta.url);
  const files = readdirSync(sources).filter((file) => file.endsWith(".json"));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const source: unknown = JSON.parse(readFileSync(new URL(file, sources), "utf8"));
    for (const path of colorPaths(source)) expect(colorTokens, file).toContain(path);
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

test("every theme declares the new tokens at its current colours", () => {
  const color = tokens.semantic.color;
  for (const [name, theme] of Object.entries(themes)) {
    const overrides: Record<string, string> = theme.overrides;
    // A theme that sets the source colour copies its literal. Otherwise the
    // token reads the source in the theme's own scope, as that scope paints it.
    const copy = (source: string) => overrides[source] ?? `var(--poodle-${source.replaceAll(".", "-")})`;
    const fill = (tone: "success" | "warning" | "danger" | "info") => {
      const source = overrides[`color.status.${tone}`];
      if (!source) return `color-mix(in srgb, var(--poodle-color-status-${tone}) 10%, transparent)`;
      return `rgba(${parseColor(source)!.slice(0, 3).join(", ")}, 0.1)`;
    };
    const accent = overrides["color.accent.base"] ?? color.accent.base;
    const pressed = `#${parseColor(accent)!.slice(0, 3)
      .map((channel) => Math.round(channel * 0.88).toString(16).padStart(2, "0")).join("")}`;
    const expected = {
      "color.text.disabled": copy("color.text.tertiary"),
      "color.accent.active": pressed,
      "color.accent.on": copy("color.text.inverse"),
      "color.accent.text": accent,
      "color.accent.line": accent,
      "color.accent.edge": "rgba(0, 0, 0, 0)",
      "color.status.successFill": fill("success"),
      "color.status.warningFill": fill("warning"),
      "color.status.dangerFill": fill("danger"),
      "color.status.infoFill": fill("info"),
      "color.status.dangerSolid": copy("color.status.danger"),
      "color.status.dangerOn": copy("color.text.inverse"),
      "color.status.dangerEdge": "rgba(0, 0, 0, 0)",
      "color.shadow.ambient": color.shadow.ambient,
    };
    const actual = Object.fromEntries(Object.keys(expected).map((path) => [path, overrides[path]]));
    expect(actual, name).toEqual(expected);
  }
});
