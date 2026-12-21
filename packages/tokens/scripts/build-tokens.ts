import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "postcss";
import { resolveTheme } from "../../core/src/theme-resolver";
import { themeTokens } from "../../core/src/theme-tokens";

// `--check` compares what would be written against what is committed, including
// files the generator no longer emits, mirroring `scripts/build-default-icons.ts --check`.
// The generated token artifacts are committed so a clean clone packs a
// complete tarball with no build step; committing generated source is only
// safe when something fails if the tree and the generator disagree.
const checkOnly = process.argv.includes("--check");
const drift: string[] = [];
const expected = new Set<string>();

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

type TokenValue = string | number | boolean;

interface TokenLeaf {
  $type?: string;
  $value: TokenValue;
  $description?: string;
}

interface TokenEntry {
  path: string;
  type: string;
  value: TokenValue;
  description: string;
}

interface ResolvedTokenEntry extends TokenEntry {
  rawValue: TokenValue;
  resolvedValue: TokenValue;
}

interface NamedModeDefinition {
  name: string;
  selector: string;
  description: string;
  entries: ResolvedTokenEntry[];
}

interface StyleDefinition extends NamedModeDefinition {
  status?: string;
  treatment: Record<string, string>;
}

interface ThemeMetadata {
  selector: string;
  description: string;
  status?: string;
}

interface ThemePresetSource {
  id: string;
  name: string;
  scheme: "light" | "dark";
  base: string;
  baseBlend: number;
  accent: string;
  accentBlend: number;
  contrast: number;
  evenTint: true;
  plainTint?: { base: string; baseBlend: number };
}

interface AliasMetadata {
  from: string;
  to: string;
  note?: string;
}

interface DeprecationMetadata {
  path: string;
  status: string;
  replacement?: string | null;
  note?: string;
}

interface Manifest {
  name: string;
  version: string;
  canonicalFormat: string;
  artifactBaseline: string;
}

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isTokenLeaf(value: JsonValue | undefined): value is TokenLeaf & JsonObject {
  return isJsonObject(value) && "$value" in value;
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const tokensDir = path.resolve(scriptDir, "..");
const schemaDir = path.join(tokensDir, "schema");
const artifactDir = path.join(tokensDir, "artifacts");
const svelteTokensGeneratedDir = path.resolve(tokensDir, "../core/src/tokens/generated");
// The Rust artifact family lives inside the poodle-tokens crate so the crate
// is self-contained: `cargo package` and a plain copy of the crate directory
// build without reaching outside the package root.
const rustCrateSrcDir = path.resolve(tokensDir, "../contracts/tokens/src/generated");

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

function listJsonFiles(dirPath: string): string[] {
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => path.join(dirPath, entry.name))
    .sort();
}

function deepMerge(target: JsonObject, source: JsonObject): JsonObject {
  const output: JsonObject = { ...target };

  for (const [key, value] of Object.entries(source)) {
    if (isJsonObject(value) && !("$value" in value)) {
      output[key] = deepMerge((output[key] as JsonObject | undefined) ?? {}, value);
    } else {
      output[key] = value;
    }
  }

  return output;
}

function loadDirectoryObject(relativeDir: string): JsonObject {
  const dirPath = path.join(schemaDir, relativeDir);
  return listJsonFiles(dirPath).reduce<JsonObject>(
    (accumulator, filePath) => deepMerge(accumulator, readJson<JsonObject>(filePath)),
    {},
  );
}

function loadNamedDirectory(relativeDir: string): Record<string, JsonObject> {
  const dirPath = path.join(schemaDir, relativeDir);
  return listJsonFiles(dirPath).reduce<Record<string, JsonObject>>((accumulator, filePath) => {
    const name = path.basename(filePath, ".json");
    accumulator[name] = readJson<JsonObject>(filePath);
    return accumulator;
  }, {});
}

function collectTokenEntries(
  node: JsonObject,
  prefix: string[] = [],
  entries: TokenEntry[] = [],
): TokenEntry[] {
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith("$")) {
      continue;
    }

    if (isTokenLeaf(value)) {
      entries.push({
        path: [...prefix, key].join("."),
        type: value.$type ?? "unknown",
        value: value.$value,
        description: value.$description ?? "",
      });
      continue;
    }

    if (isJsonObject(value)) {
      collectTokenEntries(value, [...prefix, key], entries);
    }
  }

  return entries;
}

function isReference(value: TokenValue): value is string {
  return typeof value === "string" && /^\{.+\}$/.test(value);
}

function resolveEntries(entries: TokenEntry[]): ResolvedTokenEntry[] {
  const sourceByPath = new Map(entries.map((entry) => [entry.path, entry]));
  const cache = new Map<string, ResolvedTokenEntry>();

  function resolvePath(tokenPath: string, trail: string[] = []): ResolvedTokenEntry {
    const cached = cache.get(tokenPath);
    if (cached) {
      return cached;
    }

    if (trail.includes(tokenPath)) {
      throw new Error(`Circular token reference: ${[...trail, tokenPath].join(" -> ")}`);
    }

    const entry = sourceByPath.get(tokenPath);
    if (!entry) {
      throw new Error(`Unknown token reference: ${tokenPath}`);
    }

    let resolvedValue: TokenValue = entry.value;
    if (isReference(entry.value)) {
      const referencedPath = entry.value.slice(1, -1);
      resolvedValue = resolvePath(referencedPath, [...trail, tokenPath]).resolvedValue;
    }

    const resolvedEntry: ResolvedTokenEntry = {
      ...entry,
      rawValue: entry.value,
      resolvedValue,
    };
    cache.set(tokenPath, resolvedEntry);
    return resolvedEntry;
  }

  return entries.map((entry) => resolvePath(entry.path));
}

function setNested(target: JsonObject, pathParts: string[], value: TokenValue): void {
  let cursor = target;
  for (const part of pathParts.slice(0, -1)) {
    const next = cursor[part];
    if (!isJsonObject(next)) {
      cursor[part] = {};
    }
    cursor = cursor[part] as JsonObject;
  }
  cursor[pathParts.at(-1) ?? ""] = value;
}

function entriesToObject(entries: ResolvedTokenEntry[], stripPrefix: string): JsonObject {
  return entries.reduce<JsonObject>((accumulator, entry) => {
    const stripped = stripPrefix ? entry.path.replace(`${stripPrefix}.`, "") : entry.path;
    const pathParts = stripped.split(".");
    setNested(accumulator, pathParts, entry.resolvedValue);
    return accumulator;
  }, {});
}

function cssVarName(tokenPath: string): string {
  const normalized = tokenPath.replace(/^primitives\./, "");
  return `--poodle-${normalized.replace(/\./g, "-")}`;
}

function rustConstName(tokenPath: string, stripPrefix: string): string {
  const stripped = stripPrefix ? tokenPath.replace(`${stripPrefix}.`, "") : tokenPath;
  return stripped
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toUpperCase();
}

function jsString(value: string): string {
  return JSON.stringify(value);
}

const repoRoot = path.resolve(tokensDir, "../..");

function rel(filePath: string): string {
  return path.relative(repoRoot, filePath);
}

function writeFileInto(dir: string, relativePath: string, contents: string): void {
  const filePath = path.join(dir, relativePath);
  expected.add(filePath);
  if (checkOnly) {
    compare(filePath, contents);
    return;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

function writeFile(relativePath: string, contents: string): void {
  writeFileInto(artifactDir, relativePath, contents);
}

function writeRustFile(relativePath: string, contents: string): void {
  writeFileInto(rustCrateSrcDir, relativePath, contents);
}

function compare(filePath: string, contents: string): void {
  let existing: string | null = null;
  try {
    existing = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (existing !== contents) drift.push(rel(filePath));
}

function copyDir(sourceDir: string, destinationDir: string): void {
  fs.mkdirSync(destinationDir, { recursive: true });
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDir, entry.name);
    const destinationPath = path.join(destinationDir, entry.name);
    if (entry.isDirectory()) {
      copyDir(sourcePath, destinationPath);
      continue;
    }
    // Only mirror files the generator still emits. Copying an artifact-root
    // orphan would add its destination to `expected` and leave --check red
    // after write mode unlinked just the source.
    if (!expected.has(sourcePath)) continue;
    expected.add(destinationPath);
    if (checkOnly) {
      compare(destinationPath, fs.readFileSync(sourcePath, "utf8"));
      continue;
    }
    fs.copyFileSync(sourcePath, destinationPath);
  }
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function staleFiles(): string[] {
  const stale: string[] = [];
  for (const root of [artifactDir, svelteTokensGeneratedDir, rustCrateSrcDir]) {
    for (const file of walkFiles(root)) {
      if (!expected.has(file)) stale.push(file);
    }
  }
  return stale;
}

function syncSvelteTokenArtifacts(): void {
  if (!checkOnly) fs.rmSync(svelteTokensGeneratedDir, { recursive: true, force: true });
  copyDir(path.join(artifactDir, "ts"), path.join(svelteTokensGeneratedDir, "ts"));
  copyDir(path.join(artifactDir, "css"), path.join(svelteTokensGeneratedDir, "css"));
}

// ── Contrast axis ─────────────────────────────────────────────────────
//
// Neutral backgrounds and borders are emitted as contrast-scalable CSS so an
// app can compress or accentuate the grey ramp with a single knob:
//
//   --poodle-contrast: 0.75; /* 0.4 = flat … 1 = full theme ramp … 1.6 = punchy */
//
// The library default is 0.75 (softened ramp); the raw theme literals
// correspond to --poodle-contrast: 1.
//
// Opaque neutrals scale their oklch lightness distance from the theme's
// canvas (relative color syntax); translucent neutrals (dark-theme borders)
// scale their alpha, floored so borders never fully vanish. Accent, status,
// text, and overlay tokens are untouched. Only the CSS artifacts carry this
// — the Rust/TS artifacts keep literal values (Rust runtimes render at the
// default contrast until they grow their own knob).

const CONTRAST_SCALED = /^color\.(background\.(canvas|surface|panel|elevated)|border\.[a-z]+)$/;
const CONTRAST_VAR = "var(--poodle-contrast, 0.75)";
const BORDER_ALPHA_FLOOR = 0.4;

function parseColorLiteral(value: string): { r: number; g: number; b: number; a: number } | null {
  const hex = value.trim().match(/^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/);
  if (hex) {
    const n = parseInt(hex[1], 16);
    // Four decimals round-trip every 8-bit alpha.
    const a = hex[2] === undefined ? 1 : Number((parseInt(hex[2], 16) / 255).toFixed(4));
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
  }
  const rgba = value
    .trim()
    .match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+)\s*)?\)$/);
  if (rgba) {
    return {
      r: Number(rgba[1]),
      g: Number(rgba[2]),
      b: Number(rgba[3]),
      a: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  return null;
}

/** OKLab/OKLCH lightness of an sRGB color (0–1). */
function oklchLightness(rgb: { r: number; g: number; b: number }): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = lin(rgb.r);
  const g = lin(rgb.g);
  const b = lin(rgb.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

function contrastScaledCssValue(value: string): string | null {
  const rgb = parseColorLiteral(value);
  if (!rgb) return null;
  if (rgb.a < 1) {
    // Translucent neutral: alpha carries the contrast against the backdrop.
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, calc(${rgb.a} * max(${BORDER_ALPHA_FLOOR}, ${CONTRAST_VAR})))`;
  }
  // Opaque neutral: scale lightness spread around the theme's canvas anchor.
  return `oklab(from ${value} calc(var(--poodle-contrast-anchor-l) + (l - var(--poodle-contrast-anchor-l)) * ${CONTRAST_VAR}) a b)`;
}

function buildCssBlock(
  selector: string,
  entries: ResolvedTokenEntry[],
  scheme?: ThemePresetSource["scheme"],
): string {
  const lines = scheme ? [`  color-scheme: ${scheme};`] : [];
  const canvas = entries.find((entry) => entry.path === "color.background.canvas");
  const canvasRgb = canvas ? parseColorLiteral(String(canvas.resolvedValue)) : null;
  if (canvasRgb) {
    lines.push(
      "  /* Contrast axis anchor: oklch lightness of this theme's canvas. */",
      `  --poodle-contrast-anchor-l: ${oklchLightness(canvasRgb).toFixed(6)};`,
    );
  }
  for (const entry of entries) {
    const value = String(entry.resolvedValue);
    const scaled =
      canvasRgb && CONTRAST_SCALED.test(entry.path) ? contrastScaledCssValue(value) : null;
    lines.push(`  ${cssVarName(entry.path)}: ${scaled ?? value};`);
  }
  return `${selector} {\n${lines.join("\n")}\n}\n`;
}

function formatHeader(commentPrefix: string): string {
  return `${commentPrefix} Generated by packages/tokens/scripts/build-tokens.ts. Do not edit manually.\n`;
}

const metadata = loadDirectoryObject("metadata");
const themesMetadata = metadata.themes as unknown as Record<string, ThemeMetadata>;
const densityMetadata = metadata.density as unknown as Record<string, ThemeMetadata>;
const controlSizeMetadata = metadata.controlSize as unknown as Record<string, ThemeMetadata>;
const stylesMetadata = metadata.styles as unknown as Record<string, ThemeMetadata>;
const aliasesMetadata = metadata.aliases as unknown as AliasMetadata[];
const deprecationsMetadata = metadata.deprecations as unknown as DeprecationMetadata[];

const schema = {
  primitives: loadDirectoryObject("primitives"),
  semantic: loadDirectoryObject("semantic"),
  modes: {
    density: loadNamedDirectory("modes/density"),
    controlSize: loadNamedDirectory("modes/control-size"),
    style: loadNamedDirectory("modes/style"),
  },
  metadata,
  manifest: readJson<Manifest>(path.join(schemaDir, "manifest.json")),
};

// ── Theme colours ─────────────────────────────────────────────────────
//
// No theme colour is authored. The semantic schema declares each colour token
// and a preset resolves its value through `themeTokens`, so every literal in
// the CSS, TypeScript and Rust artifacts is the resolver's own output.

/** The preset that paints the unthemed `:root`. */
const ROOT_PRESET = "iceberg";

const { presets } = readJson<{ presets: ThemePresetSource[] }>(
  path.join(schemaDir, "theme-presets.json"),
);
const presetById = new Map(presets.map((preset) => [preset.id, preset]));
if (presetById.size !== presets.length) throw new Error("Theme preset ids must be unique");
for (const { id, evenTint } of presets) {
  if (evenTint !== true) throw new Error(`Theme preset "${id}" must store evenTint: true`);
}

function themePreset(id: string): ThemePresetSource {
  const preset = presetById.get(id);
  if (!preset) throw new Error(`Theme "${id}" has no preset`);
  return preset;
}

function presetColors(preset: ThemePresetSource): Record<string, string> {
  const { scheme, base, baseBlend, accent, accentBlend, contrast, evenTint } = preset;
  const settings = { scheme, base, baseBlend, accent, accentBlend, contrast, evenTint };
  return themeTokens(resolveTheme(settings).roles, scheme);
}

/** The colour tokens the semantic schema declares, in schema order. */
function declaredColors(node: JsonObject, prefix: string[]): [string, JsonObject][] {
  return Object.entries(node).flatMap(([key, value]): [string, JsonObject][] => {
    if (key.startsWith("$") || !isJsonObject(value)) return [];
    const tokenPath = [...prefix, key];
    return "$type" in value ? [[tokenPath.join("."), value]] : declaredColors(value, tokenPath);
  });
}

const themeColorDeclarations = declaredColors(schema.semantic.color as JsonObject, ["color"]);
const rootPreset = themePreset(ROOT_PRESET);
const rootColors = presetColors(rootPreset);
for (const [tokenPath, declaration] of themeColorDeclarations) {
  if ("$value" in declaration) {
    throw new Error(`${tokenPath} must not author a value: theme colours come from presets`);
  }
  const value = rootColors[tokenPath];
  if (value === undefined) throw new Error(`themeTokens emits no value for ${tokenPath}`);
  declaration.$value = value;
}
const undeclared = Object.keys(rootColors).filter(
  (tokenPath) => !themeColorDeclarations.some(([declared]) => declared === tokenPath),
);
if (undeclared.length > 0) {
  throw new Error(`The semantic schema declares no token for: ${undeclared.join(", ")}`);
}

const baseEntries = collectTokenEntries(schema.primitives, ["primitives"]).concat(
  collectTokenEntries(schema.semantic, []),
);
const resolvedBaseEntries = resolveEntries(baseEntries);
const primitiveEntries = resolvedBaseEntries.filter((entry) =>
  entry.path.startsWith("primitives."),
);
const semanticEntries = resolvedBaseEntries.filter((entry) =>
  !entry.path.startsWith("primitives."),
);

function resolveModeEntries(modeEntries: TokenEntry[]): ResolvedTokenEntry[] {
  if (modeEntries.length === 0) return [];
  const resolvedEntries = resolveEntries([...resolvedBaseEntries, ...modeEntries]);
  return resolvedEntries.slice(-modeEntries.length);
}

// Every theme named in the metadata paints one preset of the same id.
const themeDefinitions = Object.keys(themesMetadata).sort().map((name) => {
  const preset = themePreset(name);
  const colors = presetColors(preset);
  return {
    name,
    scheme: preset.scheme,
    selector: themesMetadata[name].selector,
    description: themesMetadata[name].description,
    entries: resolveModeEntries(
      themeColorDeclarations.map(([tokenPath]) => ({
        path: tokenPath,
        type: "color",
        value: colors[tokenPath],
        description: "",
      })),
    ),
  };
});

const densityDefinitions = Object.entries(schema.modes.density).map<NamedModeDefinition>(
  ([name, value]) => {
    const modeEntries = collectTokenEntries(value);
    return {
      name,
      selector: densityMetadata[name].selector,
      description: densityMetadata[name].description,
      entries: resolveModeEntries(modeEntries),
    };
  },
);

const controlSizeDefinitions = Object.entries(schema.modes.controlSize).map<NamedModeDefinition>(
  ([name, value]) => {
    const modeEntries = collectTokenEntries(value);
    return {
      name,
      selector: controlSizeMetadata[name].selector,
      description: controlSizeMetadata[name].description,
      entries: resolveModeEntries(modeEntries),
    };
  },
);

const themeWrites = new Map<string, string>();
for (const theme of themeDefinitions) {
  for (const { path } of theme.entries) themeWrites.set(cssVarName(path), theme.name);
}
const baseByPath = new Map(resolvedBaseEntries.map((entry) => [entry.path, entry]));
const modeName = /^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/;

function readStyleOverrides(source: JsonObject, label: string): TokenEntry[] {
  return collectTokenEntries(source).map((entry) => {
    const theme = themeWrites.get(cssVarName(entry.path));
    if (theme) {
      throw new Error(`${label} and theme "${theme}" both override ${entry.path}`);
    }
    const base = baseByPath.get(entry.path);
    if (!base || entry.path.startsWith("primitives.")) {
      throw new Error(`${label} must override an existing semantic token: ${entry.path}`);
    }
    const { value } = entry;
    const reference = isReference(value) ? baseByPath.get(value.slice(1, -1)) : undefined;
    const keyword = typeof value === "string" && /^[a-z][a-z-]*$/i.test(value);
    const dimension = typeof value === "string" && /^-?(?:\d+\.?\d*|\.\d+)(?:[a-z]+|%)$/i.test(value);
    const portable = reference
      ? base.type !== "color" || reference.path.startsWith("color.")
      : base.type === "color"
        ? value === "initial" || value === "transparent"
        : keyword || dimension || (typeof value === "number" && Number.isFinite(value));
    if (!portable) {
      throw new Error(`${label} has a non-portable style value for ${entry.path}: ${value}`);
    }
    return { ...entry, type: base.type };
  });
}

const treatmentDefinitions = new Map(
  Object.entries(loadNamedDirectory("style-treatments")).map(([name, choices]) => {
    if (!modeName.test(name)) throw new Error(`Invalid style treatment name: ${name}`);
    const values = new Map<string, TokenEntry[]>();
    for (const [choice, overrides] of Object.entries(choices)) {
      if (!modeName.test(choice) || !isJsonObject(overrides)) {
        throw new Error(`Invalid style treatment choice: ${name}=${choice}`);
      }
      values.set(choice, readStyleOverrides(overrides, `Treatment "${name}=${choice}"`));
    }
    return [name, values];
  }),
);

const stylesWithTreatments = Object.entries(schema.modes.style).map(
  ([name, { treatment, ...overrides }]) => {
    const styleMetadata = stylesMetadata[name];
    if (
      !modeName.test(name)
      || !Object.hasOwn(stylesMetadata, name)
      || styleMetadata.selector !== `[data-style="${name}"]`
      || !isJsonObject(treatment)
    ) {
      throw new Error(`Style "${name}" requires a valid name, metadata, and treatment group`);
    }
    const entries = new Map<string, TokenEntry>();
    const choices: Record<string, string> = {};
    for (const key of Object.keys(treatment)) {
      if (!treatmentDefinitions.has(key)) throw new Error(`Style "${name}" has unknown treatment "${key}"`);
    }
    for (const [key, values] of treatmentDefinitions) {
      const choice = treatment[key];
      const selected = typeof choice === "string" ? values.get(choice) : undefined;
      if (!selected || typeof choice !== "string") {
        throw new Error(`Style "${name}" must set ${key} to one of: ${[...values.keys()].join(", ")}`);
      }
      choices[key] = choice;
      for (const entry of selected) {
        if (entries.has(entry.path)) {
          throw new Error(`Style "${name}" treatments both override ${entry.path}`);
        }
        entries.set(entry.path, entry);
      }
    }
    for (const entry of readStyleOverrides(overrides, `Style "${name}"`)) entries.set(entry.path, entry);
    return {
      name,
      selector: styleMetadata.selector,
      description: styleMetadata.description,
      ...(styleMetadata.status ? { status: styleMetadata.status } : {}),
      treatment: choices,
      entries,
    };
  },
);

// A nested style starts from base values for any slots it does not override.
// Include every style-owned slot so an outer style cannot leak into it.
const styledPaths = new Set(stylesWithTreatments.flatMap(({ entries }) => [...entries.keys()]));
const styleDefinitions = stylesWithTreatments.map<StyleDefinition>(({ entries, ...style }) => ({
  ...style,
  entries: resolveModeEntries(
    baseEntries.filter((entry) => styledPaths.has(entry.path)).map((entry) => entries.get(entry.path) ?? entry),
  ),
}));
const defaultStyle = styleDefinitions.find(({ name }) => name === "default");
if (!defaultStyle) throw new Error('Rendering styles require a "default" mode');

function checkSharedStyleSelectors(): void {
  const directory = path.resolve(tokensDir, "../core/src/styles");
  for (const filePath of walkFiles(directory)) {
    if (!filePath.endsWith(".css")) continue;
    const css = parse(fs.readFileSync(filePath, "utf8"), { from: rel(filePath) });
    css.walkRules((rule) => {
      if (/\[\s*data-theme(?=[\s~|^$*=\]])/i.test(rule.selector)) {
        throw new Error(`${rel(filePath)}:${rule.source?.start?.line}: shared CSS must not select on data-theme`);
      }
    });
  }
}
checkSharedStyleSelectors();

const legacyFontAliases = semanticEntries.flatMap((entry) => {
  const family = /^\{primitives\.typography\.font\.systemFamily\.(sans|mono)\}$/.exec(String(entry.rawValue));
  return family ? [{ entry, family: family[1] }] : [];
});
const legacyFontPaths = new Set(legacyFontAliases.map(({ entry }) => entry.path));

function buildFontAliases(selector: string): string {
  // These are scope defaults. App rules on the same element must outrank
  // them even if the token stylesheet loads after the app stylesheet.
  const declarations = legacyFontAliases.map(({ entry, family }) =>
    `  ${cssVarName(entry.path)}: var(--poodle-font-${family}, var(${cssVarName(`style.typography.family.${family}`)}, ${entry.resolvedValue}));`,
  ).join("\n");
  return `:where(${selector}) {\n${declarations}\n}\n`;
}

function buildSharedFontBindings(): string {
  // A scope alias inherits its computed value. Rebind where an app supplies
  // a shared override, and otherwise let the existing alias inherit.
  const declarations = legacyFontAliases.map(({ entry, family }) =>
    `    ${cssVarName(entry.path)}: var(--poodle-font-${family}, revert-layer);`,
  ).join("\n");
  return `@layer poodle-font-aliases {\n  :where(*) {\n${declarations}\n  }\n}\n`;
}

function buildStyleCss(style: StyleDefinition, scope = style.selector, selector = scope): string {
  const styleByPath = new Map(style.entries.map((entry) => [entry.path, entry]));
  const declarations = (entries: ResolvedTokenEntry[], indent: string) =>
    entries.map(({ path, rawValue }) => {
      const value = isReference(rawValue) ? `var(${cssVarName(rawValue.slice(1, -1))})` : rawValue;
      return `${indent}${cssVarName(path)}: ${value};`;
    }).join("\n");

  const dependsOnTheme = (entry: ResolvedTokenEntry): boolean => {
    if (!isReference(entry.rawValue)) return false;
    const target = entry.rawValue.slice(1, -1);
    if (target.startsWith("color.") || themeWrites.has(cssVarName(target))) return true;
    const referenced = styleByPath.get(target) ?? baseByPath.get(target);
    return referenced !== undefined && dependsOnTheme(referenced);
  };
  const block = `${selector} {\n${declarations(style.entries, "  ")}\n}\n${buildFontAliases(scope)}`;
  const themeAliases = style.entries.filter(dependsOnTheme);
  if (themeAliases.length === 0) return block;

  // CSS inherits the computed value of var() aliases. Rebind role aliases at
  // nested theme roots within this style, up to the next style boundary.
  return `${block}\n@scope (${scope}) to ([data-style]) {\n  [data-theme] {\n${declarations(themeAliases, "    ")}\n  }\n}\n`;
}

const cssHeader =
  "/* Generated by packages/tokens/scripts/build-tokens.ts. Do not edit manually. */\n";
// Poodle elements use border-box without requiring a host global box-sizing
// reset. `:where()` keeps the rule at zero specificity so any component rule,
// including an explicit content-box, still wins. Matching only the reserved
// poodle- class namespace leaves application elements and unclassed content
// inside components untouched.
const sharedBoxSizingCss = `:where([class^="poodle-"], [class*=" poodle-"]) {
  box-sizing: border-box;
}
`;
// The base import activates the default even without a data-style attribute.
// An explicitly selected style can override its zero-specificity defaults.
const defaultScope = `:root, ${defaultStyle.selector}`;
const defaultPaths = new Set(defaultStyle.entries.map(({ path }) => path));
const baseCssEntries = semanticEntries.filter(({ path }) => !legacyFontPaths.has(path) && !defaultPaths.has(path));
writeFile(
  "css/poodle-tokens.css",
  `${cssHeader}${buildCssBlock(":root", [...primitiveEntries, ...baseCssEntries], rootPreset.scheme)}${buildStyleCss(defaultStyle, defaultScope, `:where(${defaultScope})`)}${buildSharedFontBindings()}${sharedBoxSizingCss}`,
);

for (const theme of themeDefinitions) {
  writeFile(
    `css/poodle-theme-${theme.name}.css`,
    `${cssHeader}${buildCssBlock(theme.selector, theme.entries, theme.scheme)}`,
  );
}

// Aggregate: every theme layer in one file, so consumers offering a theme
// selector import a single stylesheet regardless of how many themes exist.
writeFile(
  "css/poodle-themes.css",
  `${cssHeader}${themeDefinitions
    .map((theme) => buildCssBlock(theme.selector, theme.entries, theme.scheme))
    .join("\n")}`,
);

for (const style of styleDefinitions) {
  writeFile(`css/poodle-style-${style.name}.css`, `${cssHeader}${buildStyleCss(style)}`);
}
writeFile("css/poodle-styles.css", `${cssHeader}${styleDefinitions.map((style) => buildStyleCss(style)).join("\n")}`);

for (const density of densityDefinitions) {
  writeFile(
    `css/poodle-density-${density.name}.css`,
    `${cssHeader}${buildCssBlock(density.selector, density.entries)}`,
  );
}

for (const controlSize of controlSizeDefinitions) {
  writeFile(
    `css/poodle-control-size-${controlSize.name}.css`,
    `${cssHeader}${buildCssBlock(controlSize.selector, controlSize.entries)}`,
  );
}

const tokenPaths = resolvedBaseEntries.map((entry) => entry.path);
const cssVars = Object.fromEntries(
  semanticEntries.map((entry) => [entry.path, cssVarName(entry.path)]),
);

writeFile(
  "ts/index.ts",
  `${formatHeader("//")}
export const tokens = ${JSON.stringify(
    {
      primitives: entriesToObject(primitiveEntries, "primitives"),
      semantic: entriesToObject(semanticEntries, ""),
    },
    null,
    2,
  )} as const;

export const tokenPaths = ${JSON.stringify(tokenPaths, null, 2)} as const;

export const cssVars = ${JSON.stringify(cssVars, null, 2)} as const;

export type TokenPath = (typeof tokenPaths)[number];
export type Tokens = typeof tokens;
`,
);

writeFile(
  "ts/themes.ts",
  `${formatHeader("//")}
export const themes = ${JSON.stringify(
    Object.fromEntries(
      themeDefinitions.map((theme) => [
        theme.name,
        {
          selector: theme.selector,
          description: theme.description,
          overrides: Object.fromEntries(
            theme.entries.map((entry) => [entry.path, entry.resolvedValue]),
          ),
        },
      ]),
    ),
    null,
    2,
  )} as const;

export const densityModes = ${JSON.stringify(
    Object.fromEntries(
      densityDefinitions.map((density) => [
        density.name,
        {
          selector: density.selector,
          description: density.description,
          overrides: Object.fromEntries(
            density.entries.map((entry) => [entry.path, entry.resolvedValue]),
          ),
        },
      ]),
    ),
    null,
    2,
  )} as const;

export const controlSizes = ${JSON.stringify(
    Object.fromEntries(
      controlSizeDefinitions.map((mode) => [
        mode.name,
        {
          selector: mode.selector,
          description: mode.description,
          overrides: Object.fromEntries(
            mode.entries.map((entry) => [entry.path, entry.resolvedValue]),
          ),
        },
      ]),
    ),
    null,
    2,
  )} as const;

export const styles = ${JSON.stringify(
    Object.fromEntries(
      styleDefinitions.map(({ name, selector, description, status, treatment, entries }) => [
        name,
        {
          selector,
          description,
          ...(status ? { status } : {}),
          treatment,
          overrides: Object.fromEntries(entries.map((entry) => [entry.path, entry.rawValue])),
        },
      ]),
    ),
    null,
    2,
  )} as const;
`,
);

// The tuple lists the plain-tint base first and appends the even-tint base
// only where the two differ.
const presetTuples = presets.map((preset) => {
  const plain = preset.plainTint ?? preset;
  return [
    preset.id, preset.name, preset.scheme, plain.base, plain.baseBlend,
    preset.accent, preset.accentBlend, preset.contrast,
    ...(preset.plainTint ? [[preset.base, preset.baseBlend]] : []),
  ];
});

writeFile(
  "ts/theme-presets.ts",
  `${formatHeader("//")}
export const themePresets = [
${presetTuples.map((tuple) => `  ${JSON.stringify(tuple)},`).join("\n")}
] as const;
`,
);

writeFile(
  "ts/metadata.ts",
  `${formatHeader("//")}
export const manifest = ${JSON.stringify(schema.manifest, null, 2)} as const;

export const aliases = ${JSON.stringify(aliasesMetadata, null, 2)} as const;

export const deprecations = ${JSON.stringify(deprecationsMetadata, null, 2)} as const;
`,
);

syncSvelteTokenArtifacts();

// --- Typed token parsing for multi-renderer consumers ---

const REM_BASE = 16; // 1rem = 16px

interface ParsedColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseHexColor(hex: string): ParsedColor | null {
  const match = hex.match(/^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/);
  if (!match) return null;
  const r = parseInt(match[1].slice(0, 2), 16) / 255;
  const g = parseInt(match[1].slice(2, 4), 16) / 255;
  const b = parseInt(match[1].slice(4, 6), 16) / 255;
  const a = match[2] === undefined ? 1.0 : parseInt(match[2], 16) / 255;
  return { r, g, b, a };
}

function parseRgbaColor(value: string): ParsedColor | null {
  const match = value.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/);
  if (!match) return null;
  return {
    r: parseInt(match[1]) / 255,
    g: parseInt(match[2]) / 255,
    b: parseInt(match[3]) / 255,
    a: parseFloat(match[4]),
  };
}

function parseColor(value: string): ParsedColor | null {
  return parseHexColor(value) ?? parseRgbaColor(value);
}

function parseRemValue(value: string): number | null {
  const match = value.match(/^([\d.]+)rem$/);
  if (!match) return null;
  return parseFloat(match[1]) * REM_BASE;
}

function parseMsValue(value: string): number | null {
  const match = value.match(/^(\d+)ms$/);
  if (!match) return null;
  return parseFloat(match[1]);
}

function parseNumericValue(value: string): number | null {
  const num = parseFloat(value);
  return isFinite(num) ? num : null;
}

interface ParsedShadow {
  offset_x: number;
  offset_y: number;
  blur: number;
  color: ParsedColor;
}

function parseShadowDimension(token: string): number | null {
  if (token === "0") return 0;
  const rem = parseRemValue(token);
  if (rem !== null) return rem;
  const pxMatch = token.match(/^([\d.]+)px$/);
  if (pxMatch) return parseFloat(pxMatch[1]);
  return null;
}

function parseShadow(value: string): ParsedShadow | null {
  const match = value.match(
    /^([\d.]+(?:rem|px)?)\s+([\d.]+(?:rem|px)?)\s+([\d.]+(?:rem|px)?)\s+(rgba?\([^)]+\)|#[0-9a-fA-F]{6})$/,
  );
  if (!match) return null;
  const color = parseColor(match[4]);
  if (!color) return null;
  const ox = parseShadowDimension(match[1]);
  const oy = parseShadowDimension(match[2]);
  const bl = parseShadowDimension(match[3]);
  if (ox === null || oy === null || bl === null) return null;
  return {
    offset_x: ox,
    offset_y: oy,
    blur: bl,
    color,
  };
}

type TypedValue =
  | { kind: "color"; value: ParsedColor }
  | { kind: "px"; value: number }
  | { kind: "ms"; value: number }
  | { kind: "number"; value: number }
  | { kind: "shadow"; value: ParsedShadow }
  | { kind: "string"; value: string };

function classifyTokenValue(path: string, value: string): TypedValue {
  const color = parseColor(value);
  if (color) return { kind: "color", value: color };

  const shadow = parseShadow(value);
  if (shadow) return { kind: "shadow", value: shadow };

  const rem = parseRemValue(value);
  if (rem !== null) return { kind: "px", value: rem };

  const ms = parseMsValue(value);
  if (ms !== null) return { kind: "ms", value: ms };

  const num = parseNumericValue(value);
  if (num !== null) return { kind: "number", value: num };

  return { kind: "string", value };
}

function formatF32(n: number): string {
  const s = n.toString();
  return s.includes(".") ? s : `${s}.0`;
}

function formatColorConst(name: string, c: ParsedColor): string {
  return `pub const ${name}: ColorValue = ColorValue(${formatF32(c.r)}, ${formatF32(c.g)}, ${formatF32(c.b)}, ${formatF32(c.a)});`;
}

function formatPxConst(name: string, px: number): string {
  return `pub const ${name}: SpaceValue = SpaceValue(${formatF32(px)});`;
}

function formatMsConst(name: string, ms: number): string {
  return `pub const ${name}: DurationValue = DurationValue(${formatF32(ms)});`;
}

function formatNumberConst(name: string, n: number): string {
  return `pub const ${name}: f32 = ${formatF32(n)};`;
}

function formatShadowConst(name: string, s: ParsedShadow): string {
  return `pub const ${name}: ShadowValue = ShadowValue { offset_x: ${formatF32(s.offset_x)}, offset_y: ${formatF32(s.offset_y)}, blur: ${formatF32(s.blur)}, color: ColorValue(${formatF32(s.color.r)}, ${formatF32(s.color.g)}, ${formatF32(s.color.b)}, ${formatF32(s.color.a)}) };`;
}

function buildTypedRustConstants(entries: ResolvedTokenEntry[], stripPrefix: string): string {
  const lines: string[] = [];

  for (const entry of entries) {
    const name = rustConstName(entry.path, stripPrefix);
    const strValue = String(entry.resolvedValue);
    const typed = classifyTokenValue(entry.path, strValue);

    switch (typed.kind) {
      case "color":
        lines.push(formatColorConst(name, typed.value));
        break;
      case "px":
        lines.push(formatPxConst(name, typed.value));
        break;
      case "ms":
        lines.push(formatMsConst(name, typed.value));
        break;
      case "number":
        lines.push(formatNumberConst(name, typed.value));
        break;
      case "shadow":
        lines.push(formatShadowConst(name, typed.value));
        break;
      case "string":
        // String-only tokens (font families, easings) stay as &str in the typed module
        lines.push(
          `pub const ${name}: &str = ${jsString(typed.value)};`,
        );
        break;
    }
  }

  return lines.join("\n");
}

// --- End typed token parsing ---

function buildRustConstants(entries: ResolvedTokenEntry[], stripPrefix: string): string {
  return entries
    .map(
      (entry) =>
        `pub const ${rustConstName(entry.path, stripPrefix)}: &str = ${jsString(String(entry.resolvedValue))};`,
    )
    .join("\n");
}

function buildRustSemanticPathConstants(entries: ResolvedTokenEntry[], stripPrefix: string): string {
  return entries
    .map(
      (entry) =>
        `pub const ${rustConstName(entry.path, stripPrefix)}: &str = ${jsString(entry.path)};`,
    )
    .join("\n");
}

function rustVariant(name: string): string {
  return name.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("");
}

function buildRustDefinitionArray(
  entries: ResolvedTokenEntry[],
  valueKey: "resolvedValue" | "rawValue" = "resolvedValue",
): string {
  return entries
    .map(
      (entry) => `    (${jsString(entry.path)}, ${jsString(String(entry[valueKey]))}),`,
    )
    .join("\n");
}

writeRustFile(
  "mod.rs",
  `${formatHeader("//")}
pub mod density;
pub mod metadata;
pub mod primitives;
pub mod semantic;
pub mod styles;
pub mod themes;
pub mod typed;
`,
);

writeRustFile(
  "primitives.rs",
  `${formatHeader("//")}
${buildRustConstants(primitiveEntries, "primitives")}
`,
);

writeRustFile(
  "semantic.rs",
  `${formatHeader("//")}
${buildRustSemanticPathConstants(semanticEntries, "")}
`,
);

writeRustFile(
  "themes.rs",
  `${formatHeader("//")}
#[derive(Debug, Clone, Copy)]
pub struct ThemeDefinition {
    pub name: &'static str,
    pub selector: &'static str,
    pub overrides: &'static [(&'static str, &'static str)],
}

${themeDefinitions
    .map(
      (theme) => `pub const ${theme.name.replace(/[^a-zA-Z0-9]+/g, "_").toUpperCase()}: ThemeDefinition = ThemeDefinition {
    name: ${jsString(theme.name)},
    selector: ${jsString(theme.selector)},
    overrides: &[
${buildRustDefinitionArray(theme.entries)}
    ],
};`,
    )
    .join("\n\n")}
`,
);

writeRustFile(
  "density.rs",
  `${formatHeader("//")}
#[derive(Debug, Clone, Copy)]
pub struct DensityDefinition {
    pub name: &'static str,
    pub selector: &'static str,
    pub overrides: &'static [(&'static str, &'static str)],
}

#[derive(Debug, Clone, Copy)]
pub struct ControlSizeDefinition {
    pub name: &'static str,
    pub selector: &'static str,
    pub overrides: &'static [(&'static str, &'static str)],
}

${densityDefinitions
    .map(
      (density) => `pub const ${density.name.replace(/[^a-zA-Z0-9]+/g, "_").toUpperCase()}: DensityDefinition = DensityDefinition {
    name: ${jsString(density.name)},
    selector: ${jsString(density.selector)},
    overrides: &[
${buildRustDefinitionArray(density.entries)}
    ],
};`,
    )
    .join("\n\n")}

${controlSizeDefinitions
    .map(
      (mode) => `pub const CONTROL_SIZE_${mode.name.replace(/[^a-zA-Z0-9]+/g, "_").toUpperCase()}: ControlSizeDefinition = ControlSizeDefinition {
    name: ${jsString(mode.name)},
    selector: ${jsString(mode.selector)},
    overrides: &[
${buildRustDefinitionArray(mode.entries)}
    ],
};`,
    )
    .join("\n\n")}
`,
);

writeRustFile(
  "styles.rs",
  `${formatHeader("//")}
//! Rendering style modes and their expanded semantic token overrides.

${[...treatmentDefinitions].map(([name, values]) =>
    `/// Available values for the \`${name}\` treatment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ${rustVariant(name)}Treatment {
${[...values.keys()].map((choice) => `    ${rustVariant(choice)},`).join("\n")}
}`,
  ).join("\n\n")}

/// A rendering style and the treatments that produced its overrides.
#[derive(Debug, Clone, Copy)]
pub struct StyleDefinition {
    pub name: &'static str,
    pub selector: &'static str,
${[...treatmentDefinitions.keys()].map((name) =>
    `    pub ${name.replaceAll("-", "_")}: ${rustVariant(name)}Treatment,`,
  ).join("\n")}
    /// Semantic paths and portable values. Braced paths refer to active tokens.
    pub overrides: &'static [(&'static str, &'static str)],
}

${styleDefinitions.map(({ name, selector, treatment, entries }) =>
    `pub const ${name.replaceAll("-", "_").toUpperCase()}: StyleDefinition = StyleDefinition {
    name: ${jsString(name)},
    selector: ${jsString(selector)},
${Object.entries(treatment).map(([key, value]) =>
    `    ${key.replaceAll("-", "_")}: ${rustVariant(key)}Treatment::${rustVariant(value)},`,
  ).join("\n")}
    overrides: &[
${buildRustDefinitionArray(entries, "rawValue")}
    ],
};`,
  ).join("\n\n")}
`,
);

writeRustFile(
  "metadata.rs",
  `${formatHeader("//")}
pub const MANIFEST_NAME: &str = ${jsString(schema.manifest.name)};
pub const MANIFEST_VERSION: &str = ${jsString(schema.manifest.version)};
pub const CANONICAL_FORMAT: &str = ${jsString(schema.manifest.canonicalFormat)};
pub const ARTIFACT_BASELINE: &str = ${jsString(schema.manifest.artifactBaseline)};

pub const ALIASES: &[(&str, &str)] = &[
${aliasesMetadata
    .map((alias) => `    (${jsString(alias.from)}, ${jsString(alias.to)}),`)
    .join("\n")}
];

pub const DEPRECATIONS: &[(&str, &str)] = &[
${deprecationsMetadata
    .map((item) => `    (${jsString(item.path)}, ${jsString(item.status)}),`)
    .join("\n")}
];
`,
);

// --- Typed token artifacts ---

writeRustFile(
  "typed/mod.rs",
  `${formatHeader("//")}
mod types;
pub mod primitives;
pub mod semantic;

pub use types::{ColorValue, DurationValue, ShadowValue, SpaceValue};
`,
);

writeRustFile(
  "typed/types.rs",
  `${formatHeader("//")}
/// RGBA color as four f32 values in 0.0\u20131.0 range.
/// Compatible with GPUI color types.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ColorValue(pub f32, pub f32, pub f32, pub f32);

impl ColorValue {
    pub const fn rgba(r: f32, g: f32, b: f32, a: f32) -> Self {
        Self(r, g, b, a)
    }

    pub const fn as_array(&self) -> [f32; 4] {
        [self.0, self.1, self.2, self.3]
    }
}

/// Dimension in pixels as f32, resolved from rem/px token values.
/// Base size: 16px per rem.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SpaceValue(pub f32);

impl SpaceValue {
    pub const fn px(value: f32) -> Self {
        Self(value)
    }

    pub const fn as_f32(&self) -> f32 {
        self.0
    }
}

/// Duration in milliseconds as f32.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DurationValue(pub f32);

impl DurationValue {
    pub const fn ms(value: f32) -> Self {
        Self(value)
    }

    pub const fn as_f32(&self) -> f32 {
        self.0
    }

    pub const fn as_secs(&self) -> f32 {
        self.0 / 1000.0
    }
}

/// Box shadow with offset, blur radius, and color.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ShadowValue {
    pub offset_x: f32,
    pub offset_y: f32,
    pub blur: f32,
    pub color: ColorValue,
}
`,
);

writeRustFile(
  "typed/primitives.rs",
  `${formatHeader("//")}
use super::types::{ColorValue, DurationValue, ShadowValue, SpaceValue};

${buildTypedRustConstants(primitiveEntries, "primitives")}
`,
);

writeRustFile(
  "typed/semantic.rs",
  `${formatHeader("//")}
use super::types::{ColorValue, DurationValue, ShadowValue, SpaceValue};

${buildTypedRustConstants(semanticEntries, "")}
`,
);

const stale = staleFiles();
if (checkOnly) {
  for (const file of stale) drift.push(rel(file));
  if (drift.length > 0) {
    throw new Error(
      `Generated token artifacts are stale:\n${[...new Set(drift)].sort().join("\n")}`,
    );
  }
  console.log("Verified all generated token artifacts.");
} else {
  for (const file of stale) fs.unlinkSync(file);
}
