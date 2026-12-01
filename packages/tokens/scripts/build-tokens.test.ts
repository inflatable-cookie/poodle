/**
 * Planted orphan coverage for `build-tokens.ts --check` and write mode.
 *
 * `--check` used to compare only files the generator still emits, so a
 * committed artifact the emitter no longer writes stayed green. Write mode
 * used to copy an artifact-root orphan into the core/Svelte mirror before
 * unlinking the source, so `--check` stayed red after regeneration. These
 * tests plant that file in the live artifact roots, then always unlink it.
 * The third root is the generated tree inside the poodle-tokens crate, where
 * the Rust artifact family has lived since the crate became self-contained.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "bun:test";
import { themePresets } from "../../core/src/theme-presets";
import { resolveTheme } from "../../core/src/theme-resolver";
import { themeTokens } from "../../core/src/theme-tokens";
import { presetSettings } from "../../core/test/theme-cases";
import { cssVars, tokens } from "../artifacts/ts/index";
import { themes } from "../artifacts/ts/themes";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const tokensDir = path.resolve(scriptDir, "..");
const script = path.join(scriptDir, "build-tokens.ts");
const planted = [
  path.join(tokensDir, "artifacts", "css", "stale-orphan.css"),
  path.join(tokensDir, "../core/src/tokens/generated/css", "stale-orphan.css"),
  path.join(tokensDir, "../contracts/tokens/src/generated", "stale-orphan.rs"),
];

afterEach(() => {
  for (const file of planted) {
    fs.rmSync(file, { force: true });
  }
});

function runScript(args: string[] = [], entryPoint = script): { status: number; output: string } {
  try {
    const output = execFileSync("bun", [entryPoint, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, output };
  } catch (error) {
    const execError = error as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer };
    return {
      status: execError.status ?? 1,
      output: `${execError.stdout?.toString() ?? ""}${execError.stderr?.toString() ?? ""}`,
    };
  }
}

function runCheck(): { status: number; output: string } {
  return runScript(["--check"]);
}

test("a stale committed artifact the generator no longer emits fails --check", () => {
  fs.writeFileSync(planted[0], "/* planted orphan */\n");
  const result = runCheck();
  expect(result.status).not.toBe(0);
  expect(result.output).toContain("packages/tokens/artifacts/css/stale-orphan.css");
});

test("a stale core token mirror the generator no longer emits fails --check", () => {
  fs.writeFileSync(planted[1], "/* planted orphan */\n");
  const result = runCheck();
  expect(result.status).not.toBe(0);
  expect(result.output).toContain("packages/core/src/tokens/generated/css/stale-orphan.css");
});

test("a stale generated file inside the poodle-tokens crate fails --check", () => {
  fs.writeFileSync(planted[2], "// planted orphan\n");
  const result = runCheck();
  expect(result.status).not.toBe(0);
  expect(result.output).toContain(
    "packages/contracts/tokens/src/generated/stale-orphan.rs",
  );
});

test("write mode removes an artifact-root orphan from every root so --check passes", () => {
  fs.writeFileSync(planted[0], "/* planted orphan */\n");
  fs.writeFileSync(planted[1], "/* planted orphan */\n");
  fs.writeFileSync(planted[2], "// planted orphan\n");
  const write = runScript();
  expect(write.status).toBe(0);
  expect(fs.existsSync(planted[0])).toBe(false);
  expect(fs.existsSync(planted[1])).toBe(false);
  expect(fs.existsSync(planted[2])).toBe(false);
  const result = runCheck();
  expect(result.status).toBe(0);
});

test("the live token artifacts pass --check", () => {
  const result = runCheck();
  expect(result.status).toBe(0);
});

function withStyleFixture(run: (fixture: {
  writeJson: (relativePath: string, data: unknown) => void;
  build: () => ReturnType<typeof runScript>;
  read: (relativePath: string) => string;
  root: string;
}) => void): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "poodle-style-build-"));
  try {
    fs.mkdirSync(path.join(root, "tokens/scripts"), { recursive: true });
    fs.symlinkSync(path.resolve(tokensDir, "../../node_modules"), path.join(root, "node_modules"));
    fs.cpSync(path.join(tokensDir, "schema"), path.join(root, "tokens/schema"), { recursive: true });
    const entryPoint = path.join(root, "tokens/scripts/build-tokens.ts");
    fs.copyFileSync(script, entryPoint);
    // The generator resolves theme colours with core's resolver.
    fs.mkdirSync(path.join(root, "core/src"), { recursive: true });
    for (const file of ["theme-resolver.ts", "theme-tokens.ts", "theme-color.ts", "color.ts"]) {
      fs.copyFileSync(path.join(tokensDir, "../core/src", file), path.join(root, "core/src", file));
    }
    run({
      root,
      writeJson: (relativePath, data) => {
        fs.writeFileSync(path.join(root, "tokens/schema", relativePath), JSON.stringify(data));
      },
      build: () => runScript([], entryPoint),
      read: (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8"),
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("the style builder rejects a theme token written by a style mode or treatment", () => {
  withStyleFixture(({ writeJson, build }) => {
    const treatment = { fill: "filled", surface: "tonal", selection: "neutral", typography: "scale" };
    const color = { background: { canvas: { $value: "{color.background.surface}" } } };
    writeJson("modes/style/default.json", { treatment, color });
    const direct = build();
    expect(direct.status).not.toBe(0);
    expect(direct.output).toContain('Style "default" and theme');
    expect(direct.output).toContain("both override color.background.canvas");

    writeJson("modes/style/default.json", { treatment });
    writeJson("style-treatments/fill.json", { filled: { color } });
    const expanded = build();
    expect(expanded.status).not.toBe(0);
    expect(expanded.output).toContain('Treatment "fill=filled" and theme');
    expect(expanded.output).toContain("both override color.background.canvas");
  });
});

test("a treatment added in schema expands into CSS and a typed Rust mode", () => {
  withStyleFixture(({ root, writeJson, build, read }) => {
    writeJson("style-treatments/shape.json", {
      flat: { radius: { control: { $value: "0rem" } } },
    });
    for (const file of fs.readdirSync(path.join(root, "tokens/schema/modes/style"))) {
      if (!file.endsWith(".json")) continue;
      const existing = JSON.parse(fs.readFileSync(path.join(root, "tokens/schema/modes/style", file), "utf8"));
      writeJson(`modes/style/${file}`, {
        ...existing,
        treatment: { ...existing.treatment, fill: "filled", surface: "tonal", selection: "neutral", shape: "flat" },
      });
    }
    const result = build();
    expect(result.status).toBe(0);
    const css = read("tokens/artifacts/css/poodle-style-default.css");
    expect(css).toContain("--poodle-radius-control: 0rem;");
    expect(css).toContain("--poodle-style-control-fill: var(--poodle-color-fill-rest);");
    expect(css).toContain("--poodle-style-control-fillHover: var(--poodle-color-fill-hover);");
    expect(css).toContain("--poodle-style-control-fillActive: var(--poodle-color-fill-active);");
    expect(css).toContain("--poodle-style-surface-fill: var(--poodle-color-background-panel);");
    expect(css).toContain("--poodle-style-surface-floatingFill: var(--poodle-color-background-elevated);");
    const nestedTheme = css.split('@scope ([data-style="default"]) to ([data-style])').at(1);
    expect(nestedTheme).toContain("--poodle-style-selection-fill: var(--poodle-color-select-neutral);");
    expect(css).toContain("--poodle-style-selection-fillStrongUnderlay: transparent;");
    expect(css).toContain("--poodle-style-selection-border: transparent;");
    expect(nestedTheme).toContain("--poodle-style-selection-text: var(--poodle-color-text-primary);");
    expect(nestedTheme).toContain("--poodle-style-selection-indicator: var(--poodle-color-text-primary);");
    const rust = read("contracts/tokens/src/generated/styles.rs");
    expect(rust).toContain("shape: ShapeTreatment::Flat");
    expect(rust).toContain("selection: SelectionTreatment::Neutral");
    expect(rust).toContain('("style.selection.fill", "{color.select.neutral}")');
  });
});

test("shared component CSS cannot select on a colour theme", () => {
  withStyleFixture(({ root, build }) => {
    const styles = path.join(root, "core/src/styles");
    fs.mkdirSync(styles, { recursive: true });
    fs.writeFileSync(path.join(styles, "test.css"), '/* a comment containing [data-theme] */\n[data-theme = "iceberg"] .card {}\n');
    const result = build();
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("test.css:2: shared CSS must not select on data-theme");
  });
});

test("the base and explicit style imports both apply the default treatments", () => {
  const readCss = (name: string) => fs.readFileSync(path.join(tokensDir, `artifacts/css/${name}.css`), "utf8");
  const base = readCss("poodle-tokens");
  const explicit = readCss("poodle-style-default");
  expect(base).toContain(':where(:root, [data-style="default"]) {');
  expect(base).toContain('@scope (:root, [data-style="default"]) to ([data-style])');
  expect(explicit).toContain('[data-style="default"] {');
  expect(readCss("poodle-styles")).toBe(explicit);
  for (const css of [base, explicit]) {
    expect(css).toContain("--poodle-style-control-fill: var(--poodle-color-fill-rest);");
    expect(css).toContain("--poodle-style-surface-fill: var(--poodle-color-background-panel);");
    expect(css).toContain("--poodle-style-selection-fill: var(--poodle-color-select-neutral);");
    expect(css).toContain("--poodle-style-selection-indicator: var(--poodle-color-text-primary);");
    expect(css).toContain("--poodle-style-typography-family-sans: var(--poodle-typography-font-systemFamily-sans);");
  }
});

// ── Theme literals ────────────────────────────────────────────────────
//
// Every colour in every artifact is the resolver's own output for a preset.
// `--check` above holds the committed files to the generator; these hold the
// generator to `themeTokens(resolve(preset))`.

function resolvedPreset(id: string): Record<string, string> {
  const preset = themePresets.find(([presetId]) => presetId === id);
  if (!preset) throw new Error(`No preset for ${id}`);
  return themeTokens(resolveTheme(presetSettings(preset, preset[2], true)).roles, preset[2]);
}

const hexByte = (value: number) => Math.round(value).toString(16).padStart(2, "0");

/** The authored literal inside a CSS declaration, contrast scaling removed. */
function cssLiteral(value: string): string {
  const scaled = /^oklab\(from (#[0-9a-f]+) /.exec(value);
  if (scaled) return scaled[1]!;
  const translucent = /^rgba\((\d+), (\d+), (\d+), calc\(([\d.]+) \* /.exec(value);
  if (!translucent) return value;
  const [, r, g, b, a] = translucent.map(Number);
  return `#${hexByte(r!)}${hexByte(g!)}${hexByte(b!)}${hexByte(a! * 255)}`;
}

function cssColors(file: string, selector: string): Record<string, string> {
  const css = fs.readFileSync(path.join(tokensDir, "artifacts/css", file), "utf8");
  const start = css.indexOf(`${selector} {`);
  expect(start, `${file} ${selector}`).toBeGreaterThanOrEqual(0);
  const block = css.slice(start, css.indexOf("\n}", start));
  const declared = new Map(
    [...block.matchAll(/^ {2}(--poodle-color-[\w-]+): (.+);$/gm)].map((match) => [match[1]!, match[2]!]),
  );
  return Object.fromEntries(
    Object.entries(cssVars)
      .filter(([tokenPath]) => tokenPath.startsWith("color."))
      .map(([tokenPath, property]) => [tokenPath, cssLiteral(declared.get(property) ?? "missing")]),
  );
}

function rustColors(name: string): Record<string, string> {
  const source = fs.readFileSync(path.join(tokensDir, "../contracts/tokens/src/generated/themes.rs"), "utf8");
  const start = source.indexOf(`pub const ${name.replace(/[^a-zA-Z0-9]+/g, "_").toUpperCase()}: ThemeDefinition`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const block = source.slice(start, source.indexOf("\n};", start));
  return Object.fromEntries(
    [...block.matchAll(/\("(color\.[^"]+)", "([^"]*)"\)/g)].map((match) => [match[1]!, match[2]!]),
  );
}

function flatten(node: object, prefix: string): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [[`${prefix}.${key}`, value]] : flatten(value as object, `${prefix}.${key}`),
  );
}

test("every theme literal equals themeTokens(resolve(preset)) in TypeScript, CSS and Rust", () => {
  expect(Object.keys(themes)).toHaveLength(13);
  for (const [name, theme] of Object.entries(themes)) {
    const expected = resolvedPreset(name);
    expect<Record<string, string>>(theme.overrides, name).toEqual(expected);
    expect(cssColors(`poodle-theme-${name}.css`, theme.selector), name).toEqual(expected);
    expect(cssColors("poodle-themes.css", theme.selector), name).toEqual(expected);
    expect(rustColors(name), name).toEqual(expected);
  }
});

test("the unthemed root is the Iceberg preset", () => {
  const expected = resolvedPreset("iceberg");
  expect(Object.fromEntries(flatten(tokens.semantic.color, "color"))).toEqual(expected);
  expect(cssColors("poodle-tokens.css", ":root")).toEqual(expected);

  const rust = fs.readFileSync(path.join(tokensDir, "../contracts/tokens/src/generated/typed/semantic.rs"), "utf8");
  const typed = Object.fromEntries(
    [...rust.matchAll(/pub const (COLOR_\w+): ColorValue = ColorValue\(([^)]*)\);/g)].map((match) => {
      const [r, g, b, a] = match[2]!.split(",").map((channel) => Number(channel) * 255);
      const alpha = Math.round(a!) === 255 ? "" : hexByte(a!);
      return [match[1]!, `#${hexByte(r!)}${hexByte(g!)}${hexByte(b!)}${alpha}`];
    }),
  );
  const constant = (tokenPath: string) =>
    tokenPath.replace(/[^a-zA-Z0-9]+/g, "_").replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase();
  expect(typed).toEqual(
    Object.fromEntries(Object.entries(expected).map(([tokenPath, value]) => [constant(tokenPath), value])),
  );
});

test("the builder rejects an authored theme colour", () => {
  withStyleFixture(({ root, writeJson, build }) => {
    const source = JSON.parse(fs.readFileSync(path.join(root, "tokens/schema/semantic/color.json"), "utf8"));
    source.color.accent.base.$value = "#123456";
    writeJson("semantic/color.json", source);
    const result = build();
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("color.accent.base must not author a value");
  });
});
