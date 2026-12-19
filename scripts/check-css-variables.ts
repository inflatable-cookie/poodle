/**
 * Fail when a shipped stylesheet or component references a `--poodle-*` CSS
 * custom property via `var(...)` that is neither defined in shipped CSS /
 * inline component styles nor listed as an intentional override hook.
 *
 * Every intentional override hook (including `--poodle-recipe-*`) must supply
 * a fallback value in `var(...)` so omitting the hook never drops a CSS
 * declaration.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

const SCAN_DIRS = [
  "packages/core/src",
  "packages/svelte/components/src",
  "packages/react/components/src",
] as const;

const CSS_EXTENSIONS = new Set([".css"]);
const CODE_EXTENSIONS = new Set([".svelte", ".ts", ".tsx", ".js", ".jsx"]);

const HOOK_PREFIXES = ["--poodle-recipe-"] as const;

const OVERRIDE_HOOKS = new Set<string>([
  "--poodle-contrast",
  "--poodle-font-sans",
  "--poodle-font-mono",
  "--poodle-bulk-action-bar-bottom",
  "--poodle-bulk-action-bar-left",
  "--poodle-bulk-action-bar-max-width",
  "--poodle-bulk-action-bar-right",
  "--poodle-resize-handle-hit-size",
  "--poodle-resize-handle-thickness",
  "--poodle-spinner-dot-size",
  "--poodle-spinner-dots-gap",
  "--poodle-tree-drop-depth",
]);

const CSS_DEFINITION = /(--poodle-[A-Za-z0-9_-]+)\s*:/g;
const CODE_STYLE_DEFINITION = /(--poodle-[A-Za-z0-9_-]+)["']?\s*:/g;
const SET_PROPERTY_DEFINITION = /\.setProperty\(\s*["'`](--poodle-[A-Za-z0-9_-]+)["'`]/g;
const SVELTE_STYLE_DIRECTIVE = /\bstyle:(--poodle-[A-Za-z0-9_-]+)/g;
const VAR_REFERENCE = /\bvar\(\s*(--poodle-[A-Za-z0-9_-]+)/g;

export type CssVariableFailure = {
  kind: "undefined-variable" | "hook-missing-fallback";
  file: string;
  line: number;
  name: string;
};

export type CssVariableGateResult = {
  status: number;
  output: string;
};

function isOverrideHook(name: string): boolean {
  return OVERRIDE_HOOKS.has(name) || HOOK_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function listFiles(root: string, dir: string): Array<string> {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) {
    return [];
  }
  const files: Array<string> = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...listFiles(root, relative));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      if (CSS_EXTENSIONS.has(ext) || CODE_EXTENSIONS.has(ext)) {
        files.push(relative);
      }
    }
  }
  return files.sort();
}

function maskRange(source: string, start: number, end: number): string {
  return source.slice(start, end).replaceAll(/[^\n]/g, " ");
}

/**
 * Strip CSS, HTML, and JS comments while preserving newlines so line numbers
 * remain accurate. String literals are preserved verbatim.
 */
function stripComments(source: string, isCss: boolean): string {
  let out = "";
  let i = 0;
  let quote: string | null = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (quote !== null) {
      out += ch;
      if (ch === "\\" && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'" || (!isCss && ch === "`")) {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += maskRange(source, i, stop);
      i = stop;
      continue;
    }

    if (!isCss && ch === "/" && next === "/") {
      const end = source.indexOf("\n", i + 2);
      const stop = end === -1 ? source.length : end;
      out += maskRange(source, i, stop);
      i = stop;
      continue;
    }

    if (!isCss && source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      const stop = end === -1 ? source.length : end + 3;
      out += maskRange(source, i, stop);
      i = stop;
      continue;
    }

    out += ch;
    i += 1;
  }
  return out;
}

function collectDefinitions(source: string, isCss: boolean, defined: Set<string>): void {
  const patterns = isCss
    ? [CSS_DEFINITION]
    : [CODE_STYLE_DEFINITION, SET_PROPERTY_DEFINITION, SVELTE_STYLE_DIRECTIVE];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const name = match[1];
      if (name !== undefined) {
        defined.add(name);
      }
    }
  }
}

function lineOf(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (source.charCodeAt(i) === 10) {
      line += 1;
    }
  }
  return line;
}

export function collectCssVariableFailures(root: string = ROOT): Array<CssVariableFailure> {
  const sources: Array<{ file: string; isCss: boolean; stripped: string }> = [];
  const defined = new Set<string>();

  for (const dir of SCAN_DIRS) {
    for (const file of listFiles(root, dir)) {
      const isCss = CSS_EXTENSIONS.has(path.extname(file));
      const raw = fs.readFileSync(path.join(root, file), "utf8");
      const stripped = stripComments(raw, isCss);
      collectDefinitions(stripped, isCss, defined);
      sources.push({ file, isCss, stripped });
    }
  }

  const failures: Array<CssVariableFailure> = [];
  for (const { file, stripped } of sources) {
    for (const match of stripped.matchAll(VAR_REFERENCE)) {
      const name = match[1];
      if (name === undefined || match.index === undefined) {
        continue;
      }
      let cursor = match.index + match[0].length;
      while (cursor < stripped.length && /\s/.test(stripped[cursor] ?? "")) {
        cursor += 1;
      }
      const hasFallback = stripped[cursor] === ",";

      if (isOverrideHook(name)) {
        if (!hasFallback) {
          failures.push({
            kind: "hook-missing-fallback",
            file,
            line: lineOf(stripped, match.index),
            name,
          });
        }
        continue;
      }

      if (!defined.has(name)) {
        failures.push({
          kind: "undefined-variable",
          file,
          line: lineOf(stripped, match.index),
          name,
        });
      }
    }
  }

  return failures;
}

/**
 * Run the gate against `root` and return the CLI's exit status and output.
 * Exported so tests run in-process without spawning `bun`.
 */
export function runCssVariableGate(root: string = ROOT): CssVariableGateResult {
  const failures = collectCssVariableFailures(root);
  if (failures.length > 0) {
    const lines = failures.map((failure) => {
      const reason =
        failure.kind === "hook-missing-fallback"
          ? "override hook must specify a fallback value"
          : "referenced variable has no definition or override-hook entry";
      return `${failure.file}:${failure.line}: ${failure.name}: ${reason}`;
    });
    return { status: 1, output: `CSS custom property drift:\n${lines.join("\n")}\n` };
  }
  return {
    status: 0,
    output: "CSS custom properties: every var(--poodle-*) resolves or uses a fallback hook.\n",
  };
}

function main(): void {
  const result = runCssVariableGate(ROOT);
  if (result.status !== 0) {
    process.stderr.write(result.output);
    process.exit(1);
  }
  process.stdout.write(result.output);
}

if (import.meta.main) {
  main();
}
