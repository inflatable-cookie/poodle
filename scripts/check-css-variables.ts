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

const CUSTOM_PROP_DECL = /^(--poodle-[A-Za-z0-9_-]+)\s*:\s*([\s\S]*)$/;
const CUSTOM_PROP_DECL_AT_INDEX = /(--poodle-[A-Za-z0-9_-]+)\s*:/y;
const SET_PROPERTY_CALL = /\.setProperty\(\s*["'`](--poodle-[A-Za-z0-9_-]+)["'`]/g;
const SVELTE_STYLE_DIRECTIVE = /(?<![A-Za-z0-9_-])style:(--poodle-[A-Za-z0-9_-]+)/g;
const OBJECT_STYLE_KEY =
  /[{,]\s*(?:"(--poodle-[A-Za-z0-9_-]+)"|'(--poodle-[A-Za-z0-9_-]+)'|\[\s*(?:"(--poodle-[A-Za-z0-9_-]+)"|'(--poodle-[A-Za-z0-9_-]+)')(?:\s+as\s+[A-Za-z_$][A-Za-z0-9_$.]*)?\s*\])\s*:/g;
const STYLE_ATTR_QUOTED = /(?<![A-Za-z0-9_-])style\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const STYLE_ATTR_EXPR = /(?<![A-Za-z0-9_-])(?:[a-z][A-Za-z0-9]*Style|style)\s*=\s*\{/g;
const SVELTE_STYLE_SHORTHAND = /\{([A-Za-z_$][A-Za-z0-9_$]*Style)\}/g;
const STYLE_BINDING = /\b(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=]+)?=/g;
const STYLE_FUNCTION = /\bfunction\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\([^)]*\)(?:\s*:[^{]+)?\s*\{/g;
const IDENTIFIER = /\b[A-Za-z_$][A-Za-z0-9_$]*\b/g;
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

/**
 * Replace the contents of single- and double-quoted string literals with
 * spaces (preserving newlines) so text inside strings cannot pose as CSS
 * declarations or `var(...)` calls.
 */
function maskStrings(source: string, includeTemplates = false): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || (includeTemplates && ch === "`")) {
      const quote = ch;
      let j = i + 1;
      while (j < source.length) {
        const inner = source[j];
        if (inner === "\\" && j + 1 < source.length) {
          j += 2;
          continue;
        }
        if (inner === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      const end = Math.min(j, source.length);
      out += quote + maskRange(source, i + 1, Math.max(i + 1, end - 1));
      if (end > i + 1 && source[end - 1] === quote) {
        out += quote;
      }
      i = end;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Collect `--poodle-*` declarations only at declaration-start positions inside
 * CSS blocks (after `{` or `;` at brace depth >= 1), with comments and string
 * literals already masked.
 */
function collectCssDefinitions(maskedCss: string, defined: Set<string>): void {
  let depth = 0;
  let expectProperty = false;
  let i = 0;

  while (i < maskedCss.length) {
    const ch = maskedCss[i] ?? "";
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "{") {
      depth += 1;
      expectProperty = true;
      i += 1;
      continue;
    }
    if (ch === "}") {
      depth = Math.max(0, depth - 1);
      expectProperty = true;
      i += 1;
      continue;
    }
    if (ch === ";") {
      expectProperty = true;
      i += 1;
      continue;
    }

    if (depth >= 1 && expectProperty) {
      CUSTOM_PROP_DECL_AT_INDEX.lastIndex = i;
      const match = CUSTOM_PROP_DECL_AT_INDEX.exec(maskedCss);
      const name = match?.[1];
      if (match && name !== undefined) {
        defined.add(name);
        i += match[0].length;
        expectProperty = false;
        continue;
      }
      expectProperty = false;
    }

    i += 1;
  }
}

/**
 * Parse a CSS inline style string (e.g. from `style="..."` or a template
 * literal inside a style binding) and collect custom property declarations
 * whose value is non-empty.
 */
function collectInlineStyleDeclarations(styleText: string, defined: Set<string>): void {
  const masked = maskStrings(styleText);
  let start = 0;
  let parenDepth = 0;
  let braceDepth = 0;

  const inspectSegment = (segStart: number, segEnd: number): void => {
    const segment = styleText.slice(segStart, segEnd).trim();
    const match = CUSTOM_PROP_DECL.exec(segment);
    const name = match?.[1];
    const value = match?.[2]?.trim() ?? "";
    if (name !== undefined && value.length > 0) {
      defined.add(name);
    }
  };

  for (let i = 0; i < masked.length; i += 1) {
    const ch = masked[i];
    if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === "{") {
      braceDepth += 1;
    } else if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === ";" && parenDepth === 0 && braceDepth === 0) {
      inspectSegment(start, i);
      start = i + 1;
    }
  }
  inspectSegment(start, styleText.length);
}

function readBalancedBraces(source: string, openBraceIndex: number): string {
  let depth = 1;
  let i = openBraceIndex + 1;
  let quote: string | null = null;
  while (i < source.length && depth > 0) {
    const ch = source[i];
    if (quote !== null) {
      if (ch === "\\" && i + 1 < source.length) {
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
    }
    i += 1;
  }
  return source.slice(openBraceIndex + 1, Math.max(openBraceIndex + 1, i - 1));
}

function readInitializer(source: string, startIndex: number): string {
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let quote: string | null = null;
  let i = startIndex;

  while (i < source.length) {
    if (quote === null && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
      if (source[i] === ";" || source.startsWith("</script>", i)) {
        break;
      }
    }
    const ch = source[i];
    if (quote !== null) {
      if (ch === "\\" && i + 1 < source.length) {
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === "{") {
      braceDepth += 1;
    } else if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
    }
    i += 1;
  }
  return source.slice(startIndex, i);
}

/**
 * Extract string and template literals from a JS/TS expression known to
 * produce an inline style string, and parse CSS custom property declarations
 * from each literal.
 */
function collectStyleExpressionStrings(expression: string, defined: Set<string>): void {
  let i = 0;
  while (i < expression.length) {
    const ch = expression[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      let j = i + 1;
      while (j < expression.length) {
        const inner = expression[j];
        if (inner === "\\" && j + 1 < expression.length) {
          j += 2;
          continue;
        }
        if (quote === "`" && inner === "$" && expression[j + 1] === "{") {
          const innerEnd = j + 2 + readBalancedBraces(expression, j + 1).length;
          j = Math.min(innerEnd + 1, expression.length);
          continue;
        }
        if (inner === quote) {
          break;
        }
        j += 1;
      }
      collectInlineStyleDeclarations(expression.slice(i + 1, j), defined);
      i = j + 1;
      continue;
    }
    i += 1;
  }
}

function collectStyleObjectKeys(expression: string, defined: Set<string>): void {
  const outsideTemplates = maskStrings(expression, true);
  for (const match of expression.matchAll(OBJECT_STYLE_KEY)) {
    const name = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (name !== undefined && match.index !== undefined) {
      const opener = outsideTemplates[match.index];
      if (opener === "{" || opener === ",") {
        defined.add(name);
      }
    }
  }
}

function collectStyleExpression(expression: string, defined: Set<string>): void {
  collectStyleExpressionStrings(expression, defined);
  collectStyleObjectKeys(expression, defined);
}

function collectReferencedIdentifiers(expression: string, targets: Set<string>): void {
  const outsideStrings = maskStrings(expression, true);
  for (const match of outsideStrings.matchAll(IDENTIFIER)) {
    targets.add(match[0]);
  }
}

function collectCodeDefinitions(stripped: string, defined: Set<string>): void {
  const outsideTemplates = maskStrings(stripped, true);
  const referencedStyleNames = new Set<string>();

  // 1. Imperative DOM style.setProperty("--poodle-...", ...) calls outside strings.
  for (const match of stripped.matchAll(SET_PROPERTY_CALL)) {
    const name = match[1];
    if (name !== undefined && match.index !== undefined) {
      if (outsideTemplates[match.index] === ".") {
        defined.add(name);
      }
    }
  }

  // 2. Svelte `style:--poodle-...` directives outside strings.
  for (const match of outsideTemplates.matchAll(SVELTE_STYLE_DIRECTIVE)) {
    const name = match[1];
    if (name !== undefined) {
      defined.add(name);
    }
  }

  // 3. Quoted `style="..."` / `style='...'` attributes.
  for (const match of stripped.matchAll(STYLE_ATTR_QUOTED)) {
    const attrValue = match[1] ?? match[2];
    if (attrValue !== undefined && match.index !== undefined) {
      if (outsideTemplates[match.index] === "s") {
        collectInlineStyleDeclarations(attrValue, defined);
      }
    }
  }

  // 4. Expression `style={...}` and `*Style={...}` attributes: scan inline
  //    strings and object keys directly, and record referenced local bindings.
  for (const match of outsideTemplates.matchAll(STYLE_ATTR_EXPR)) {
    if (match.index !== undefined) {
      const openBrace = match.index + match[0].length - 1;
      const expr = readBalancedBraces(stripped, openBrace);
      collectStyleExpression(expr, defined);
      collectReferencedIdentifiers(expr, referencedStyleNames);
    }
  }

  // 5. Svelte shorthand `{contentStyle}` prop handoffs.
  for (const match of outsideTemplates.matchAll(SVELTE_STYLE_SHORTHAND)) {
    const name = match[1];
    if (name !== undefined) {
      referencedStyleNames.add(name);
    }
  }

  // 6. Local variable bindings referenced by a style attribute or `*Style` prop.
  for (const match of outsideTemplates.matchAll(STYLE_BINDING)) {
    const bindingName = match[1];
    if (
      bindingName !== undefined &&
      referencedStyleNames.has(bindingName) &&
      match.index !== undefined
    ) {
      const initStart = match.index + match[0].length;
      collectStyleExpression(readInitializer(stripped, initStart), defined);
    }
  }

  // 7. Local helper functions called by a style attribute or `*Style` prop.
  for (const match of outsideTemplates.matchAll(STYLE_FUNCTION)) {
    const fnName = match[1];
    if (fnName !== undefined && referencedStyleNames.has(fnName) && match.index !== undefined) {
      const openBrace = match.index + match[0].length - 1;
      collectStyleExpression(readBalancedBraces(stripped, openBrace), defined);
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
  const sources: Array<{ file: string; scanText: string }> = [];
  const defined = new Set<string>();

  for (const dir of SCAN_DIRS) {
    for (const file of listFiles(root, dir)) {
      const isCss = CSS_EXTENSIONS.has(path.extname(file));
      const raw = fs.readFileSync(path.join(root, file), "utf8");
      const stripped = stripComments(raw, isCss);
      if (isCss) {
        const maskedCss = maskStrings(stripped);
        collectCssDefinitions(maskedCss, defined);
        sources.push({ file, scanText: maskedCss });
      } else {
        collectCodeDefinitions(stripped, defined);
        sources.push({ file, scanText: stripped });
      }
    }
  }

  const failures: Array<CssVariableFailure> = [];
  for (const { file, scanText } of sources) {
    for (const match of scanText.matchAll(VAR_REFERENCE)) {
      const name = match[1];
      if (name === undefined || match.index === undefined) {
        continue;
      }
      let cursor = match.index + match[0].length;
      while (cursor < scanText.length && /\s/.test(scanText[cursor] ?? "")) {
        cursor += 1;
      }
      const hasFallback = scanText[cursor] === ",";

      if (isOverrideHook(name)) {
        if (!hasFallback) {
          failures.push({
            kind: "hook-missing-fallback",
            file,
            line: lineOf(scanText, match.index),
            name,
          });
        }
        continue;
      }

      if (!defined.has(name)) {
        failures.push({
          kind: "undefined-variable",
          file,
          line: lineOf(scanText, match.index),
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
