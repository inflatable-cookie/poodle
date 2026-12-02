import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { CENSUS_AXES } from "./census-schema";
import type { CensusAxis } from "./census-schema";
import { HEADLESS_TEST_FILE } from "./mounted-tests";
import { sha256Hex } from "./repository";

const ASSERT_RE = /\bassert(_eq|_ne)?!\s*\(/;
const PRODUCTION_RENDER_RE = /poodle_render::(?!color::)\w+|node_compat::\w+/;

/// Per-axis source signals for a headless regression body. Every signal must be
/// read as production-backend evidence: admission additionally requires the
/// production mount (run_headless + HeadlessDriver + production renderer), so a
/// renderer unit test or a direct handler call can never satisfy any axis.
/// Matchers must stay formatting-tolerant: rustfmt wraps method chains and
/// argument lists across lines, so a pattern may only rely on token sequences
/// rustfmt never splits (identifiers, `::` paths) or must bridge the wrap with
/// `\s*` / `[^;]`-style classes. `a11y\s*\.` exists because rustfmt split
/// `n.a11y.label` onto separate chain lines and the split once dropped a true
/// accessibility admission (poodle#072 census ruling, 2026-09-30).
export const AXIS_TEST_SIGNALS: Record<CensusAxis, Array<RegExp>> = {
  semantic: [PRODUCTION_RENDER_RE, ASSERT_RE],
  events: [
    /counting_handler/i,
    /payloads?\.\s*lock/i,
    /assert[^;]*(emit|payload|change|commit|callback)/i,
  ],
  pointer: [/pointer_activate|pointer_press|dispatch_pointer|mouse_|simulate_click|\.click\(/i],
  keyboard_focus: [
    /dispatch_key|focus_element|focus_state_for|focus_handle_for|roving|key_press|press_key|keyboard_/i,
  ],
  accessibility: [
    /a11y\s*\.|NodeToggled|NodeRole|\baria\b|accessible/i,
    /assert[^;]*announce|announcements\(\)|on_announce/i,
  ],
  visual: [
    /rem_to_px|resolve_color|resolve_space|resolve_opacity|resolve_radius|_geometry|Geometry|computed_rect|dimensions/i,
  ],
};

/** Extract a top-level test through its own closing brace, or undefined when absent/stale. */
export function extractTestBodyFromSource(source: string, testName: string): string | undefined {
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`fn ${testName}(`));
  if (start < 0) {
    return undefined;
  }
  for (let end = start + 1; end < lines.length; end++) {
    // Rustfmt puts a top-level function's closing brace at column zero.
    // Stop here so comments for a following test (or appended tests at EOF)
    // do not become part of this test's evidence hash.
    if (lines[end] === "}") {
      // Preserve trailing blank lines: the old EOF extraction included the
      // file's final newline, and those existing execution hashes stay stable.
      while (end + 1 < lines.length && lines[end + 1]?.trim() === "") {
        end++;
      }
      return lines.slice(start, end + 1).join("\n");
    }
  }
  return undefined;
}

export function extractTestBody(root: string, testName: string): string | undefined {
  const file = path.join(root, HEADLESS_TEST_FILE);
  if (!existsSync(file)) {
    return undefined;
  }
  return extractTestBodyFromSource(readFileSync(file, "utf8"), testName);
}

/** True when the test carries #[ignore]: it never executes, so it can never admit evidence. */
export function testIsIgnored(root: string, testName: string): boolean {
  const file = path.join(root, HEADLESS_TEST_FILE);
  if (!existsSync(file)) {
    return true;
  }
  const lines = readFileSync(file, "utf8").split("\n");
  const start = lines.findIndex((line) => line.startsWith(`fn ${testName}(`));
  if (start < 0) {
    return true;
  }
  return lines.slice(Math.max(0, start - 4), start).some((line) => line.trim() === "#[ignore]");
}

export function testBodySha256(root: string, testName: string): string | undefined {
  const body = extractTestBody(root, testName);
  return body === undefined ? undefined : sha256Hex(body);
}

/** Previous extraction retained text through the next test/function boundary. */
export function extractLegacyTestBody(source: string, testName: string): string | undefined {
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`fn ${testName}(`));
  if (start < 0) {
    return undefined;
  }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line !== undefined && (line.startsWith("#[test]") || line.startsWith("fn "))) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

type TopLevelFn = { name: string; test: boolean; body: string };

function topLevelFns(source: string): Array<TopLevelFn> {
  const lines = source.split("\n");
  const fns: Array<TopLevelFn> = [];
  let start = -1;
  const flush = (end: number): void => {
    if (start < 0) {
      return;
    }
    const head = lines[start];
    if (head === undefined) {
      start = -1;
      return;
    }
    const name = (head.slice(3).split("(")[0] ?? "").split("<")[0]?.trim() ?? "";
    const test = lines
      .slice(Math.max(0, start - 3), start)
      .some((line) => line.trim() === "#[test]");
    fns.push({ name, test, body: lines.slice(start, end).join("\n") });
    start = -1;
  };
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]?.startsWith("fn ")) {
      flush(i);
      start = i;
    }
  }
  flush(lines.length);
  return fns;
}

/** Rustfmt may wrap grouped imports across lines. Preserve the name in scope
 * when a renderer or node-compat item is imported under an alias. */
function importedNames(source: string, pattern: RegExp): Array<string> {
  const names = new Set<string>();
  for (const match of source.matchAll(pattern)) {
    const list = match[1];
    if (list === undefined) {
      continue;
    }
    for (const part of list.split(",")) {
      const name =
        part
          .trim()
          .split(/\s+as\s+/)
          .at(-1)
          ?.trim() ?? "";
      if (/^\w+$/.test(name)) {
        names.add(name);
      }
    }
  }
  return [...names].sort();
}

export function rendererImportNames(source: string): Array<string> {
  return importedNames(source, /use poodle_render::\{([^}]*)\}/gs);
}

export function nodeCompatImportNames(source: string): Array<string> {
  return importedNames(source, /use node_compat::\{([^}]*)\}/gs);
}

/** Non-test helpers that resolve to the production renderer, closed transitively:
 * direct poodle_render/node_compat users plus helpers that only call those. */
export function rendererHelperNames(source: string): Array<string> {
  const helpers = topLevelFns(source).filter((fn) => !fn.test);
  const imported = rendererImportNames(source);
  const importedCompat = nodeCompatImportNames(source);
  const callsRenderer = (body: string, known: Set<string>): boolean => {
    if (PRODUCTION_RENDER_RE.test(body)) {
      return true;
    }
    if (imported.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(body))) {
      return true;
    }
    if (importedCompat.some((name) => new RegExp(`\\b${name}::\\w+`).test(body))) {
      return true;
    }
    return [...known].some((name) => new RegExp(`\\b${name}\\s*\\(`).test(body));
  };
  const known = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const helper of helpers) {
      if (!known.has(helper.name) && callsRenderer(helper.body, known)) {
        known.add(helper.name);
        changed = true;
      }
    }
  }
  return [...known].sort();
}

/** Non-test helpers that mount through the real backend driver. */
export function mountHelperNames(source: string): Array<string> {
  return topLevelFns(source)
    .filter((fn) => !fn.test && /HeadlessDriver::\w+/.test(fn.body))
    .map((fn) => fn.name)
    .sort();
}

export function productionMount(body: string, source = "", selfName = ""): boolean {
  if (!/run_headless\s*\(/.test(body)) {
    return false;
  }
  const driverDirect = /HeadlessDriver::\w+/.test(body);
  const rendererDirect = PRODUCTION_RENDER_RE.test(body);
  if (source === "") {
    return driverDirect && rendererDirect && /HeadlessDriver::new/.test(body);
  }
  const rendererHelpers = rendererHelperNames(source).filter((name) => name !== selfName);
  const mountHelpers = mountHelperNames(source).filter((name) => name !== selfName);
  const calls = (name: string): boolean => new RegExp(`\\b${name}\\s*\\(`).test(body);
  const imported = rendererImportNames(source);
  const importedCompat = nodeCompatImportNames(source);
  const renderer =
    rendererDirect ||
    imported.some((name) => calls(name)) ||
    importedCompat.some((name) => new RegExp(`\\b${name}::\\w+`).test(body)) ||
    rendererHelpers.some((name) => calls(name));
  const mount = driverDirect || mountHelpers.some((name) => calls(name));
  return renderer && mount;
}
/** Distinct matched fragments for one signal, longest first, capped for review. */
export function matchedText(body: string, signal: RegExp): Array<string> {
  const flags = signal.flags.includes("g") ? signal.flags : `${signal.flags}g`;
  const hits = body.match(new RegExp(signal.source, flags)) ?? [];
  return [...new Set(hits)].sort((a, b) => b.length - a.length).slice(0, 3);
}

/** The exact driver construction the body shows: a HeadlessDriver constructor,
 * or the mount helper it goes through. Stored per receipt so the production
 * observation names evidence instead of repeating a canned block. */
export function observedDriver(body: string, source: string, selfName: string): string {
  const direct = body.match(/HeadlessDriver::\w+/);
  if (direct !== null) {
    return direct[0];
  }
  const helper = mountHelperNames(source)
    .filter((name) => name !== selfName)
    .find((name) => new RegExp(`\\b${name}\\s*\\(`).test(body));
  return helper === undefined ? "unknown" : `mount-helper:${helper}`;
}

/** The exact renderer reference the body shows: a qualified production path,
 * an imported poodle_render name, or the fixture helper it goes through. */
export function observedRenderer(body: string, source: string, selfName: string): string {
  const direct = body.match(PRODUCTION_RENDER_RE);
  if (direct !== null) {
    return direct[0];
  }
  const imported = rendererImportNames(source).find((name) =>
    new RegExp(`\\b${name}\\s*\\(`).test(body),
  );
  if (imported !== undefined) {
    return `poodle_render-import:${imported}`;
  }
  const importedCompat = nodeCompatImportNames(source).find((name) =>
    new RegExp(`\\b${name}::\\w+`).test(body),
  );
  if (importedCompat !== undefined) {
    return `node_compat-import:${importedCompat}`;
  }
  const helper = rendererHelperNames(source)
    .filter((name) => name !== selfName)
    .find((name) => new RegExp(`\\b${name}\\s*\\(`).test(body));
  return helper === undefined ? "unknown" : `fixture-helper:${helper}`;
}
/** Claim-bound axis admission for one expected-test body. Signals without the
 * production mount admit nothing: renderer unit tests and direct handler calls
 * fail closed here. Pass the file source so fixture-helper indirection
 * (poodle_render imports, node builders, mount helpers) resolves; without it
 * only literal markers count. */
export type TestAxisAdmission = {
  production: boolean;
  axes: Array<CensusAxis>;
  signals: Record<CensusAxis, Array<string>>;
};

export function admitTestAxes(body: string, source = "", selfName = ""): TestAxisAdmission {
  const production = productionMount(body, source, selfName);
  const signals: Record<CensusAxis, Array<string>> = {
    semantic: [],
    events: [],
    pointer: [],
    keyboard_focus: [],
    accessibility: [],
    visual: [],
  };
  const axes: Array<CensusAxis> = [];
  if (!production) {
    return { production, axes, signals };
  }
  signals.semantic = ASSERT_RE.test(body) ? ["assert", "production-mount"] : [];
  if (signals.semantic.length > 0) {
    axes.push("semantic");
  }
  const observed = ASSERT_RE.test(body);
  for (const axis of CENSUS_AXES) {
    if (axis === "semantic") {
      continue;
    }
    // Receipts store what the body actually said, not the pattern that
    // matched: at most three distinct matched fragments per axis, so review
    // reads evidence instead of regex source.
    const matched = observed
      ? AXIS_TEST_SIGNALS[axis].flatMap((signal) => matchedText(body, signal))
      : [];
    signals[axis] = [...new Set(matched)].slice(0, 3);
    if (signals[axis].length >= 1) {
      axes.push(axis);
    }
  }
  return { production, axes, signals };
}
