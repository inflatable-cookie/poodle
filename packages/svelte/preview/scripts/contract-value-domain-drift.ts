// Contract <-> implementation value-domain drift check.
//
// The prop-surface drift gates (`contract-prop-drift.ts`, `contract-spec-drift.ts`)
// verify that a prop *exists* on both sides; this verifies that its *permitted
// values* agree across:
//
//   - Contract side — the union in the component contract's prop table(s),
//     discovered via `contract-prop-drift.ts` (`contractPropEntries`), whether
//     written inline (`"a" | "b"`) or as a named type reference (`ButtonTone`,
//     `OverlayPlacement`, `ControlSize`, …).
//   - TypeScript side — the prop's type in the component's `Props` interface,
//     with named types resolved through `packages/svelte/components/src/types.ts`,
//     component-local aliases, and `@inflatable-cookie/poodle-core`.
//   - Rust side — the corresponding enum in `packages/contracts/components/src`
//     or `packages/contracts/headless/src`, reached through the matching
//     `<Name>Spec` struct field (following composition).
//
// Normalisation & explicit registers:
//   - `null` / `undefined` union members are absence markers, not domain values;
//     they are stripped on every side before comparison.
//   - Rust enum variant identifiers (`PascalCase`) cannot encode whether web
//     spells a literal as kebab-case (`"top-start"`), camelCase (`"firstRun"`),
//     or PascalCase (`"AlreadyAtTarget"`). Pure casing projections are treated
//     as Rust language spelling; non-mechanical spellings (`AlertDialog` vs
//     `"alertdialog"`, `SpaceBetween` vs `"between"`, `TypographyMode::Default`
//     vs `"label"`/`"body"`) are recorded explicitly in `RUST_VALUE_SPELLING`.
//   - Shared Rust enums that intentionally expose extra native variants beyond a
//     component's web prop domain are recorded explicitly in
//     `NATIVE_VALUE_EXTENSIONS`. Any unrecorded extra value or stale extension
//     fails the check.
//   - Unexpected missing contracts, missing Rust specs (outside `NO_SPEC`), or
//     unparsed portable prop tables fail visibly in `result.errors`.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { allComponents } from "../src/component-registry.ts";
import {
  CONTRACT_SURFACES,
  contractPropEntries,
  unionPropsBody,
} from "./contract-prop-drift.ts";
import { ALIASES, NO_SPEC, SPEC_NAMES } from "./contract-spec-drift.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const defaultContractsDir = path.join(repoRoot, "docs/contracts/components");
const defaultSvelteDir = path.join(repoRoot, "packages/svelte/components/src");
const defaultRustDirs = [
  path.join(repoRoot, "packages/contracts/components/src"),
  path.join(repoRoot, "packages/contracts/headless/src"),
];
const defaultDocsRoot = path.join(repoRoot, "docs");
const SHARED_TYPES_CONTRACT = "docs/contracts/004-shared-control-types.md";

/** Framework-idiom and platform built-in types that are not value domains. */
const FRAMEWORK_TYPES: Record<string, true> = {
  Snippet: true,
  HTMLElement: true,
  Element: true,
  EventTarget: true,
  Document: true,
  Window: true,
  Node: true,
};

/**
 * Explicit non-mechanical Rust enum variant -> contract literal spelling
 * equivalences, keyed by `slug` -> `prop`.
 */
export const RUST_VALUE_SPELLING: Record<
  string,
  Record<string, { map: Record<string, string>; reason: string }>
> = {
  "detail-shell": {
    scrollMode: {
      map: { content: "body" },
      reason:
        "DetailShellSpec::scroll_owner (aliased from scrollMode) spells scrollMode=\"body\" as ScrollOwner::Content",
    },
  },
  dialog: {
    kind: {
      map: { "alert-dialog": "alertdialog" },
      reason:
        "Deprecated alias of role; ARIA role literal has no hyphen while Rust spells DialogRole::AlertDialog",
    },
    role: {
      map: { "alert-dialog": "alertdialog" },
      reason: "ARIA role literal has no hyphen; Rust spells the variant DialogRole::AlertDialog",
    },
  },
  "list-card-counter": {
    typography: {
      map: { default: "label" },
      reason: "Rust reuses shared TypographyMode::Default for the component's default label role",
    },
  },
  "meta-item": {
    typography: {
      map: { default: "body" },
      reason: "Rust reuses shared TypographyMode::Default for the component's default body role",
    },
  },
  pill: {
    typography: {
      map: { default: "label" },
      reason: "Rust reuses shared TypographyMode::Default for the component's default label role",
    },
  },
  stack: {
    justify: {
      map: { "space-between": "between" },
      reason: "Rust JustifyContent::SpaceBetween maps to web Stack justify=\"between\"",
    },
  },
  "status-indicator": {
    typography: {
      map: { default: "label" },
      reason: "Rust reuses shared TypographyMode::Default for the component's default label role",
    },
  },
  "time-ago": {
    typography: {
      map: { default: "body" },
      reason: "Rust reuses shared TypographyMode::Default for the component's default body role",
    },
  },
};

/**
 * Explicit native-only enum extensions where a Rust Spec field intentionally
 * reuses a broader shared Rust enum than the component's web prop domain.
 * Every extra Rust value must be listed; unexpected additions or stale entries
 * fail the gate.
 */
export const NATIVE_VALUE_EXTENSIONS: Record<
  string,
  Record<string, { extraRustValues: string[]; reason: string }>
> = {
  "agent-plan-record": {
    status: {
      extraRustValues: ["pending"],
      reason:
        "AgentPlanRecordSpec::status reuses shared Rust AgentPlanStatus enum; Pending never reaches a settled record",
    },
  },
  box: {
    overflow: {
      extraRustValues: ["auto", "scroll"],
      reason: "BoxSpec::overflow reuses shared Rust Overflow enum (Auto/Scroll are native extensions)",
    },
  },
  "confirm-action": {
    tone: {
      extraRustValues: ["info", "neutral", "pending", "success"],
      reason: "ConfirmActionSpec::tone reuses shared Rust StatusTone enum",
    },
  },
  "page-header": {
    bannerTone: {
      extraRustValues: ["pending"],
      reason: "PageHeaderSpec::banner_tone reuses shared Rust StatusTone enum",
    },
  },
  "scroll-shell": {
    padding: {
      extraRustValues: ["lg"],
      reason: "ScrollShellSpec::padding reuses shared Rust SpaceScale enum",
    },
  },
  stack: {
    overflow: {
      extraRustValues: ["auto", "scroll"],
      reason: "StackSpec::overflow reuses shared Rust Overflow enum (Auto/Scroll are native extensions)",
    },
  },
};

// ---------------------------------------------------------------------------
// Contract side
// ---------------------------------------------------------------------------

/** Split a union expression on top-level `|`. */
function splitUnion(expr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if ("{([<".includes(ch)) depth++;
    else if ("})]>".includes(ch)) depth--;
    if (ch === "|" && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(Boolean);
}

/** Extract string/number literal members from a union expression. */
function literalMembers(expr: string): string[] {
  const members: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|\b(\d+)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(expr)) !== null) members.push(m[1] ?? m[2] ?? m[3]);
  return members;
}

export type ExprInfo = {
  named: string[];
  literals: string[];
  /** True when every member is a literal or a resolvable named type. */
  enumerated: boolean;
};

/** Classify a type expression. `null`/`undefined` are stripped (absence, not a
 * domain value). An array wrapper is unwrapped only when the element is a
 * parenthesized literal union — `("icon" | "count")[]` compares its inner set,
 * while `MenuItem[]` stays an object-array prop (out of scope). */
export function exprInfo(expr: string): ExprInfo {
  let e = expr.trim();
  if (!e) return { named: [], literals: [], enumerated: false };
  if (e.endsWith("[]")) {
    const inner = e.slice(0, -2).trim();
    if (inner.startsWith("(") || /^"|^'|^\d/.test(inner)) e = inner.slice(1, -1).trim();
  }
  // Hybrid form `SurfaceTone: "panel" | "canvas" | "elevated"` — a named type
  // with an inline restatement in the same cell. `Name:` -> `Name |` so the
  // restatement reads as literal members alongside the reference.
  e = e.replace(/^([A-Z][A-Za-z0-9_]*)\s*:\s*(?=["'\d])/, "$1 | ");
  const named: string[] = [];
  const literals: string[] = [];
  let enumerated = true;
  for (const part of splitUnion(e)) {
    if (/^(null|undefined)$/.test(part)) continue;
    const lit = part.match(/^"([^"]*)"$/);
    const num = part.match(/^\d+$/);
    if (lit) {
      literals.push(lit[1]);
      continue;
    }
    if (num) {
      literals.push(num[0]);
      continue;
    }
    if (/^[A-Z][A-Za-z0-9_]*$/.test(part)) {
      named.push(part);
      continue;
    }
    enumerated = false; // function, object, array element, `string` mix, DOM types…
  }
  if (named.length === 0 && literals.length === 0) enumerated = false;
  return { named, literals, enumerated };
}

// ---------------------------------------------------------------------------
// Docs named-type resolution (contract side)
// ---------------------------------------------------------------------------

type DocsDef = { file: string; exprs: string[] };

function walkMdFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...walkMdFiles(p));
    else if (e.name.endsWith(".md")) files.push(p);
  }
  return files;
}

/** `type X = …` statements inside fenced code blocks. */
function codeBlockTypes(md: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const fenceRe = /```[a-zA-Z]*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(md)) !== null) {
    const lines = m[1].split("\n");
    for (let i = 0; i < lines.length; i++) {
      const lm = lines[i].match(/^(?:type\s+)?([A-Z][A-Za-z0-9_]*)\s*[=:]\s*(.*)$/);
      if (!lm) continue;
      let expr = lm[2].trim();
      let j = i + 1;
      while (j < lines.length) {
        const nl = lines[j].trim();
        if (nl === "" || nl.startsWith("```")) break;
        if (/^\|/.test(nl) || (expr === "" && /^["'\d]/.test(nl)) || /[|,]\s*$/.test(expr)) {
          expr += " " + nl;
          j++;
        } else break;
      }
      i = j - 1;
      expr = expr.replace(/;\s*$/, "").trim();
      if (!out[lm[1]]) out[lm[1]] = [];
      out[lm[1]].push(expr);
    }
  }
  return out;
}

/** `- \`X\`: \`"a" | "b"\`` bullet restatements. */
function bulletTypes(md: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /^\s*-\s*`([A-Z][A-Za-z0-9_]*)`\s*:\s*`([^`]+)`/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    const members = literalMembers(m[2].replace(/\\\|/g, "|"));
    if (members.length > 0 && /^["'\d]/.test(m[2].trim()))
      out[m[1]] = members.map((x) => (/^\d+$/.test(x) ? x : `"${x}"`)).join(" | ");
  }
  return out;
}

/** `` `X = "a" | "b"` `` / `` `X: "a" | "b"` `` inline-code forms. */
function inlineCodeTypes(md: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /`([A-Z][A-Za-z0-9_]*)\s*[=:]\s*([^`]+)`/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    const members = literalMembers(m[2].replace(/\\\|/g, "|"));
    if (members.length > 0 && /^["'\d]/.test(m[2].trim()))
      out[m[1]] = members.map((x) => (/^\d+$/.test(x) ? x : `"${x}"`)).join(" | ");
  }
  return out;
}

/** Every `type X = …` literal-union definition found anywhere in docs/. */
function collectDocsDefs(docsRoot: string): Map<string, DocsDef[]> {
  const defs = new Map<string, DocsDef[]>();
  const push = (name: string, exprs: string[], file: string) => {
    if (!defs.has(name)) defs.set(name, []);
    defs.get(name)!.push({ file, exprs });
  };
  for (const f of walkMdFiles(docsRoot)) {
    const md = readFileSync(f, "utf8");
    const rel = path.relative(repoRoot, f);
    for (const [n, exprs] of Object.entries(codeBlockTypes(md))) push(n, exprs, rel);
    for (const [n, e] of Object.entries(bulletTypes(md))) push(n, [e], rel);
    for (const [n, e] of Object.entries(inlineCodeTypes(md))) push(n, [e], rel);
  }
  return defs;
}

/** Rank a definition for a given component: 004 is canonical, then the
 * component's own contract, then other contracts (deterministic by file), then
 * remaining docs. */
function defRank(file: string, ownRel: string): number {
  if (file === SHARED_TYPES_CONTRACT) return 0;
  if (file === ownRel) return 1;
  if (file.startsWith("docs/contracts/components/")) return 2;
  if (file.startsWith("docs/contracts/")) return 3;
  return 4;
}

function resolveDocsDef(
  docsDefs: Map<string, DocsDef[]>,
  name: string,
  ownRel: string,
): DocsDef | null {
  const defs = docsDefs.get(name);
  if (!defs || defs.length === 0) return null;
  let best: DocsDef | null = null;
  let bestRank = 5;
  for (const d of defs) {
    const rank = defRank(d.file, ownRel);
    if (rank < bestRank || (rank === bestRank && (!best || d.file < best.file))) {
      best = d;
      bestRank = rank;
    }
  }
  return best;
}

/** Resolve a contract-side type expression to its literal set. Named refs whose
 * docs definition carries no literals (`type MenuItem = { … }`) are object
 * shapes — the prop is not an enumeration. */
function resolveContractSet(
  docsDefs: Map<string, DocsDef[]>,
  expr: string,
  ownRel: string,
): { set: Set<string>; unresolved: string[]; nonEnumNamed: string[] } {
  const info = exprInfo(expr);
  const set = new Set(info.literals);
  const unresolved: string[] = [];
  const nonEnumNamed: string[] = [];
  for (const n of info.named) {
    const def = resolveDocsDef(docsDefs, n, ownRel);
    if (!def) {
      // Docs need not restate every shared type. Fall back to the TypeScript
      // core surface, the same source the TS side resolves from, so a type such
      // as `UpdatePresence` (packages/core/src/update.ts) resolves without a
      // copy in docs/.
      const core = coreTs.aliases[n];
      if (core !== undefined) {
        const coreMembers = literalMembers(core);
        if (coreMembers.length === 0) nonEnumNamed.push(n);
        else for (const l of coreMembers) set.add(l);
      } else if (coreTs.interfaces.has(n)) nonEnumNamed.push(n);
      else unresolved.push(n);
      continue;
    }
    const members = def.exprs.flatMap((e) => literalMembers(e.replace(/\\\|/g, "|")));
    if (members.length === 0) nonEnumNamed.push(n);
    else for (const l of members) set.add(l);
  }
  return { set, unresolved, nonEnumNamed };
}

// ---------------------------------------------------------------------------
// TypeScript side
// ---------------------------------------------------------------------------

type AliasMap = Record<string, string>;

/** `export type X = …` aliases from a TS source. */
function tsAliases(src: string): AliasMap {
  const out: AliasMap = {};
  const re = /export\s+type\s+([A-Z][A-Za-z0-9_]*)\s*=\s*([\s\S]*?);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    out[m[1]] = m[2].trim().replace(/\s+/g, " ").replace(/\s*\|\s*/g, " | ");
  }
  return out;
}

/** `export interface X` names — interfaces are object shapes, never enums. */
function tsInterfaces(src: string): Set<string> {
  const out = new Set<string>();
  const re = /export\s+interface\s+([A-Z][A-Za-z0-9_]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) out.add(m[1]);
  return out;
}

/** Prop -> type expression from a component's Props (interface or inline
 * `let { … }: { … } = $props()` form). */
function tsProps(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  let body: string | null = null;
  const iface = src.match(/interface Props\s*\{([\s\S]*?)\n\s*\}/);
  if (iface) body = iface[1];
  else {
    const m = src.match(/\}\s*:\s*\{([\s\S]*?)\n\s*\}\s*=\s*\$props\(\)/);
    if (m) body = m[1];
  }
  if (!body) body = unionPropsBody(src);
  if (!body) return out;
  let depth = 0;
  let cur = "";
  for (const ch of body) {
    if ("{([<".includes(ch)) depth++;
    else if ("})]>".includes(ch)) depth--;
    if (ch === ";" && depth === 0) {
      const pm = cur.match(/^\s*([a-zA-Z_$][\w$]*)\s*\??\s*:\s*/);
      if (pm)
        out[pm[1]] = cur
          .slice(pm[0].length)
          .trim()
          .replace(/\s+/g, " ")
          .replace(/^\s*\|/, "")
          .trim();
      cur = "";
      continue;
    }
    cur += ch;
  }
  return out;
}

/** Component-local `type X = …` aliases and `interface X` markers. */
function localTypes(src: string): { aliases: AliasMap; interfaces: Set<string> } {
  const aliases: AliasMap = {};
  const interfaces = new Set<string>();
  const re = /(?:^|\n)\s*type\s+([A-Z][A-Za-z0-9_]*)\s*=\s*([\s\S]*?);(?=\n)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    aliases[m[1]] = m[2].trim().replace(/\s+/g, " ").replace(/\s*\|\s*/g, " | ");
  }
  const ire = /(?:^|\n)\s*interface\s+([A-Z][A-Za-z0-9_]*)/g;
  while ((m = ire.exec(src)) !== null) interfaces.add(m[1]);
  return { aliases, interfaces };
}

function coreTsSurface(): { aliases: AliasMap; interfaces: Set<string> } {
  const aliases: AliasMap = {};
  const interfaces = new Set<string>();
  const dir = path.join(repoRoot, "packages/core/src");
  const files: string[] = [];
  const stack = [dir];
  while (stack.length > 0) {
    const d = stack.pop()!;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name.endsWith(".ts")) files.push(p);
    }
  }
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    Object.assign(aliases, tsAliases(src));
    for (const n of tsInterfaces(src)) interfaces.add(n);
  }
  return { aliases, interfaces };
}

const defaultTypesTsSrc = readFileSync(path.join(defaultSvelteDir, "types.ts"), "utf8");
const typesTsAliases = tsAliases(defaultTypesTsSrc);
const typesTsInterfaces = tsInterfaces(defaultTypesTsSrc);
const coreTs = coreTsSurface();

/** Resolve a TS-side type expression to its literal set. Returns null when the
 * expression is not an enumeration, or `unresolved:<name>` when a named type
 * cannot be resolved locally. */
function resolveTsSet(
  expr: string,
  locals: { aliases: AliasMap; interfaces: Set<string> },
  seen = new Set<string>(),
): Set<string> | null | string {
  const info = exprInfo(expr);
  if (!info.enumerated) return null;
  const set = new Set(info.literals);
  for (const n of info.named) {
    if (seen.has(n)) continue;
    seen.add(n);
    const local = locals.aliases[n];
    const tts = typesTsAliases[n];
    let def: string | null = null;
    if (local) def = local;
    else if (tts) def = tts;
    else if (typesTsInterfaces.has(n) || locals.interfaces.has(n) || coreTs.interfaces.has(n))
      return null;
    else if (coreTs.aliases[n]) def = coreTs.aliases[n];
    else return `unresolved:${n}`;
    const sub = resolveTsSet(def, locals, seen);
    if (sub === null || typeof sub === "string") return sub;
    for (const l of sub) set.add(l);
  }
  return set;
}

/** True when a named type resolves to a non-enumeration (object/function/DOM)
 * in the TS sources — used to classify contract-side named types that docs do
 * not define, without guessing. */
function tsNamedTypeIsNonEnum(
  name: string,
  locals: { aliases: AliasMap; interfaces: Set<string> },
  seen = new Set<string>(),
): boolean {
  if (seen.has(name)) return false;
  seen.add(name);
  if (FRAMEWORK_TYPES[name]) return true;
  const local = locals.aliases[name];
  const tts = typesTsAliases[name];
  let def: string | null = null;
  if (local) def = local;
  else if (tts) def = tts;
  else if (typesTsInterfaces.has(name) || locals.interfaces.has(name) || coreTs.interfaces.has(name))
    return true;
  else if (coreTs.aliases[name]) def = coreTs.aliases[name];
  else return false;
  const info = exprInfo(def);
  if (!info.enumerated) return true;
  return info.named.some((n) => tsNamedTypeIsNonEnum(n, locals, seen));
}

// ---------------------------------------------------------------------------
// Rust side
// ---------------------------------------------------------------------------

/** camelCase -> snake_case (matches contract-spec-drift.ts). */
function snake(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

/** CamelCase -> kebab-case — default string-literal projection of a Rust variant. */
function kebab(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/** CamelCase -> camelCase — alternative TS identifier spelling for a Rust variant. */
function camel(name: string): string {
  return name.length === 0 ? name : name[0].toLowerCase() + name.slice(1);
}

function walkRustFiles(dirs: string[]): string[] {
  const files: string[] = [];
  for (const root of dirs) {
    if (!existsSync(root)) continue;
    const stack = [root];
    while (stack.length > 0) {
      const d = stack.pop()!;
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) stack.push(p);
        else if (e.name.endsWith(".rs")) files.push(p);
      }
    }
  }
  return files.sort();
}

/** Collect all `pub enum` unit variants and `pub struct` field maps across Rust crates. */
function collectRustSurface(rustDirs: string[]): {
  enums: Map<string, string[]>;
  structs: Map<string, Record<string, string>>;
} {
  const enums = new Map<string, string[]>();
  const structs = new Map<string, Record<string, string>>();
  const enumRe = /pub enum\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  const structRe = /pub struct\s+(\w+)\s*\{([\s\S]*?)\n\}/g;

  for (const f of walkRustFiles(rustDirs)) {
    const src = readFileSync(f, "utf8");
    let m: RegExpExecArray | null;
    while ((m = enumRe.exec(src)) !== null) {
      const body = m[2];
      const variants: string[] = [];
      let hasPayload = false;
      for (const rawLine of body.split("\n")) {
        const line = rawLine.trim();
        if (!line || line.startsWith("//") || line.startsWith("#[")) continue;
        if (/^[A-Z]\w*\s*[({]/.test(line)) {
          hasPayload = true;
          break;
        }
        const v = line.match(/^([A-Z]\w*)\s*(?:=\s*(\d+))?\s*,?$/);
        if (v) variants.push(v[2] ?? v[1]);
      }
      if (!hasPayload && variants.length > 0) enums.set(m[1], variants);
    }
    while ((m = structRe.exec(src)) !== null) {
      const fields: Record<string, string> = {};
      for (const line of m[2].split("\n")) {
        const fm = line.match(/^\s*pub\s+([a-z_][a-z0-9_]*)\s*:\s*(.+?),?\s*$/);
        if (fm) fields[fm[1]] = fm[2].trim().replace(/,$/, "");
      }
      structs.set(m[1], fields);
    }
  }
  return { enums, structs };
}

/** `Option<Vec<MenuEntry>>` -> `MenuEntry`. */
function bareType(ty: string): string {
  let t = ty.trim().replace(/,$/, "");
  for (;;) {
    const m = t.match(/^(?:Option|Vec|Box|Arc|Rc)<(.+)>$/);
    if (!m) break;
    t = m[1].trim();
  }
  return t;
}

/** Reachable field -> type map from a Spec struct, following composed structs. */
function reachableStructFields(
  root: string,
  structs: Map<string, Record<string, string>>,
): Record<string, string> | null {
  if (!structs.has(root)) return null;
  const out: Record<string, string> = {};
  const seen = new Set<string>();
  const queue = [root];
  while (queue.length > 0) {
    const name = queue.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    const fields = structs.get(name);
    if (!fields) continue;
    for (const [k, v] of Object.entries(fields)) {
      if (!(k in out)) out[k] = v;
      const base = bareType(v);
      if (structs.has(base)) queue.push(base);
    }
  }
  return out;
}

/** Project Rust enum variants into the contract's identifier spelling, applying
 * pure Rust PascalCase casing equivalence (`kebab-case` / `camelCase` /
 * `PascalCase`) and any explicit `RUST_VALUE_SPELLING` map. */
function projectRustVariants(
  variants: string[],
  contractSet: Set<string>,
  slug: string,
  prop: string,
  errors: string[],
): Set<string> {
  const spelling = RUST_VALUE_SPELLING[slug]?.[prop];
  const usedSpellingKeys = new Set<string>();
  const projected = new Set<string>();

  for (const raw of variants) {
    const k = kebab(raw);
    if (spelling?.map[k]) {
      usedSpellingKeys.add(k);
      projected.add(spelling.map[k]);
      continue;
    }
    if (contractSet.has(k)) {
      projected.add(k);
      continue;
    }
    const c = camel(raw);
    if (contractSet.has(c)) {
      projected.add(c);
      continue;
    }
    if (contractSet.has(raw)) {
      projected.add(raw);
      continue;
    }
    projected.add(k);
  }

  if (spelling) {
    for (const key of Object.keys(spelling.map)) {
      if (!usedSpellingKeys.has(key)) {
        errors.push(
          `value-domain drift: stale RUST_VALUE_SPELLING entry "${slug}.${prop}.${key}"`,
        );
      }
    }
  }

  return projected;
}

// ---------------------------------------------------------------------------
// Comparison
// ---------------------------------------------------------------------------

export type ValueDomainFinding = {
  slug: string;
  prop: string;
  side: "ts" | "rust";
  classification: "contract-wider" | "impl-wider";
  contract: string[];
  impl: string[];
  onlyContract: string[];
  onlyImpl: string[];
};

export type UnresolvedTypeFinding = {
  slug: string;
  prop: string;
  typeName: string;
  cell: string;
};

export function valueDomainFindingKey(finding: ValueDomainFinding): string {
  return `${finding.slug}|${finding.prop}|${finding.side}|${finding.classification}`;
}

export function unresolvedTypeKey(finding: UnresolvedTypeFinding): string {
  return `unresolved|${finding.slug}|${finding.prop}|${finding.typeName}`;
}

/**
 * Remaining value-domain ratchet entries. Each is an open gap to port in the
 * Rust spec, not a docs defect: Svelte has numeric `DetailItem` spans 1–4 and
 * `MediaKind` values `pdf` and `other` that `packages/contracts/components`
 * does not carry. The owning contracts record them as open gaps. New keys
 * fail; stale keys must be deleted.
 */
export const VALUE_DOMAIN_BASELINE = new Set<string>([
  "detail-item|span|rust|contract-wider",
  "media-preview|kind|rust|contract-wider",
  "media-thumbnail|kind|rust|contract-wider",
]);

export function valueDomainRatchet(result: {
  findings: ValueDomainFinding[];
  unresolved: UnresolvedTypeFinding[];
}): { live: string[]; fresh: string[]; stale: string[] } {
  const live = [
    ...result.findings.map(valueDomainFindingKey),
    ...result.unresolved.map(unresolvedTypeKey),
  ].sort();
  const liveSet = new Set(live);
  const fresh = live.filter((key) => !VALUE_DOMAIN_BASELINE.has(key));
  const stale = [...VALUE_DOMAIN_BASELINE].filter((key) => !liveSet.has(key)).sort();
  return { live, fresh, stale };
}

export interface ContractValueDomainOptions {
  contractsDir?: string;
  svelteDir?: string;
  rustDirs?: string[];
  docsRoot?: string;
  components?: ReadonlyArray<{ slug: string; displayName: string }>;
  noSpec?: Record<string, string>;
  aliases?: Record<string, Record<string, string>>;
}

export interface ContractValueDomainResult {
  checkedComponents: number;
  checkedProps: number;
  skippedNonEnum: number;
  skippedNoTsSide: number;
  skippedNoRustSide: number;
  skippedTsUnresolvable: number;
  errors: string[];
  findings: ValueDomainFinding[];
  unresolved: UnresolvedTypeFinding[];
}

export function contractValueDomainDrift(
  options: ContractValueDomainOptions = {},
): ContractValueDomainResult {
  const contractsDir = options.contractsDir ?? defaultContractsDir;
  const svelteDir = options.svelteDir ?? defaultSvelteDir;
  const rustDirs = options.rustDirs ?? defaultRustDirs;
  const docsRoot = options.docsRoot ?? defaultDocsRoot;
  const components = options.components ?? allComponents;
  const noSpec = options.noSpec ?? NO_SPEC;
  const aliases = options.aliases ?? ALIASES;

  const docsDefs = collectDocsDefs(docsRoot);
  const { enums: rustEnumMap, structs: rustStructs } = collectRustSurface(rustDirs);

  const findings: ValueDomainFinding[] = [];
  const unresolved: UnresolvedTypeFinding[] = [];
  const errors: string[] = [];
  let checkedComponents = 0;
  let checkedProps = 0;
  let skippedNonEnum = 0;
  let skippedNoTsSide = 0;
  let skippedNoRustSide = 0;
  let skippedTsUnresolvable = 0;

  for (const entry of components) {
    const surface = CONTRACT_SURFACES[entry.slug] ?? { contractSlug: entry.slug };
    const contractPath = path.join(contractsDir, `${surface.contractSlug}.md`);
    const sveltePath = path.join(svelteDir, `${entry.displayName}.svelte`);
    if (!existsSync(contractPath)) {
      errors.push(
        `value-domain drift: missing contract ${path.relative(repoRoot, contractPath)} for ${entry.slug}`,
      );
      continue;
    }
    if (!existsSync(sveltePath)) {
      errors.push(
        `value-domain drift: missing Svelte component ${path.relative(repoRoot, sveltePath)} for ${entry.slug}`,
      );
      continue;
    }

    const specStruct = SPEC_NAMES[entry.slug] ?? `${entry.displayName}Spec`;
    const rustFields =
      entry.slug in noSpec ? null : reachableStructFields(specStruct, rustStructs);
    if (!(entry.slug in noSpec) && rustFields === null) {
      errors.push(
        `value-domain drift: missing Rust spec struct ${specStruct} for ${entry.slug} (add the Spec or document an intentional NO_SPEC exclusion)`,
      );
    }

    const md = readFileSync(contractPath, "utf8");
    const parsed = contractPropEntries(md, surface.section);
    if (!parsed.found) {
      errors.push(
        `value-domain drift: no parseable props table found in ${path.relative(repoRoot, contractPath)} for ${entry.slug}`,
      );
      continue;
    }
    const contractPropsMap = parsed.props;
    if (contractPropsMap.size === 0 && parsed.targetSpecific.size === 0) {
      errors.push(
        `value-domain drift: props table in ${path.relative(repoRoot, contractPath)} for ${entry.slug} yielded 0 portable props`,
      );
      continue;
    }

    const svSrc = readFileSync(sveltePath, "utf8");
    const props = tsProps(svSrc);
    const locals = localTypes(svSrc);
    checkedComponents++;
    const ownRel = path.relative(repoRoot, contractPath);

    for (const [prop, cell] of contractPropsMap) {
      const info = exprInfo(cell);
      if (!info.enumerated) {
        skippedNonEnum++;
        continue;
      }
      const contractRes = resolveContractSet(docsDefs, cell, ownRel);
      if (contractRes.nonEnumNamed.length > 0) {
        skippedNonEnum++;
        continue;
      }
      if (contractRes.unresolved.length > 0) {
        const stillUnresolved = contractRes.unresolved.filter(
          (n) => !tsNamedTypeIsNonEnum(n, locals),
        );
        for (const n of stillUnresolved)
          unresolved.push({ slug: entry.slug, prop, typeName: n, cell });
        if (stillUnresolved.length > 0) continue;
        skippedNonEnum++;
        continue;
      }
      checkedProps++;

      // TypeScript side
      const tsCell = props[prop];
      let tsSet: Set<string> | null = null;
      let tsSkipped = false;
      if (tsCell !== undefined) {
        const r = resolveTsSet(tsCell, locals);
        if (r === null || typeof r === "string") {
          skippedTsUnresolvable++;
          tsSkipped = true;
        } else tsSet = r;
      } else {
        skippedNoTsSide++;
        tsSkipped = true;
      }

      // Rust side (resolve renamed Spec fields via contract-spec-drift ALIASES)
      const rustFieldName = aliases[entry.slug]?.[prop] ?? snake(prop);
      const fieldType = rustFields?.[rustFieldName];
      const variants = fieldType ? rustEnumMap.get(bareType(fieldType)) : undefined;
      const rRes = variants
        ? projectRustVariants(variants, contractRes.set, entry.slug, prop, errors)
        : null;
      if (rRes === null) skippedNoRustSide++;

      if (tsSet && !tsSkipped) {
        const onlyContract = [...contractRes.set].filter((v) => !tsSet!.has(v)).sort();
        const onlyImpl = [...tsSet].filter((v) => !contractRes.set.has(v)).sort();
        if (onlyContract.length > 0 || onlyImpl.length > 0) {
          findings.push({
            slug: entry.slug,
            prop,
            side: "ts",
            classification: onlyContract.length > 0 ? "contract-wider" : "impl-wider",
            contract: [...contractRes.set].sort(),
            impl: [...tsSet].sort(),
            onlyContract,
            onlyImpl,
          });
        }
      }

      if (rRes) {
        const nativeExt = NATIVE_VALUE_EXTENSIONS[entry.slug]?.[prop];
        const allowedExtra = new Set(nativeExt?.extraRustValues ?? []);
        if (nativeExt) {
          for (const ext of nativeExt.extraRustValues) {
            if (!rRes.has(ext) || contractRes.set.has(ext)) {
              errors.push(
                `value-domain drift: stale NATIVE_VALUE_EXTENSIONS entry "${entry.slug}.${prop}.${ext}"`,
              );
            }
          }
        }
        const onlyContract = [...contractRes.set].filter((v) => !rRes.has(v)).sort();
        const onlyImpl = [...rRes]
          .filter((v) => !contractRes.set.has(v) && !allowedExtra.has(v))
          .sort();
        if (onlyContract.length > 0 || onlyImpl.length > 0) {
          findings.push({
            slug: entry.slug,
            prop,
            side: "rust",
            classification: onlyContract.length > 0 ? "contract-wider" : "impl-wider",
            contract: [...contractRes.set].sort(),
            impl: [...rRes].sort(),
            onlyContract,
            onlyImpl,
          });
        }
      }
    }
  }

  return {
    checkedComponents,
    checkedProps,
    skippedNonEnum,
    skippedNoTsSide,
    skippedNoRustSide,
    skippedTsUnresolvable,
    errors,
    findings,
    unresolved,
  };
}

if (import.meta.main) {
  const r = contractValueDomainDrift();
  console.log(
    `contract-value-domain-drift: checked ${r.checkedComponents} components / ${r.checkedProps} enumerated props ` +
      `(skipped ${r.skippedNonEnum} non-enumerated props, ${r.skippedNoTsSide} with no TS side, ` +
      `${r.skippedNoRustSide} with no Rust side, ${r.skippedTsUnresolvable} with non-comparable TS types)\n`,
  );

  if (r.errors.length > 0) {
    console.log(`FAIL — ${r.errors.length} structural / coverage error(s):`);
    for (const err of r.errors) console.log(`  ${err}`);
    console.log("");
  }

  if (r.unresolved.length > 0) {
    console.log(
      `${r.unresolved.length} named type(s) referenced by contracts have no resolvable definition in docs/ (unresolved-type):`,
    );
    for (const f of r.unresolved)
      console.log(`  [${f.slug}] ${f.prop}: ${f.typeName}  (cell: \`${f.cell}\`)`);
    console.log("");
  }

  if (r.findings.length > 0) {
    const n = r.findings.length;
    console.log(
      `${n} value-domain disagreement(s) across ${new Set(r.findings.map((f) => f.slug)).size} component(s):`,
    );
    for (const f of r.findings) {
      console.log(
        `  [${f.slug}] ${f.prop} (${f.side}) ${f.classification}\n` +
          `      contract={${f.contract.join(", ")}}\n` +
          `      impl={${f.impl.join(", ")}}\n` +
          `      contract-only={${f.onlyContract.join(", ")}} impl-only={${f.onlyImpl.join(", ")}}`,
      );
    }
    console.log("");
  } else {
    console.log(
      "OK — every enumerated prop's permitted value set agrees across contract, Svelte, and poodle-specs.",
    );
  }

  const byClass = new Map<string, number>();
  for (const f of r.findings) byClass.set(f.classification, (byClass.get(f.classification) ?? 0) + 1);
  console.log(
    `summary: ${r.findings.length} findings (${[...byClass.entries()].map(([c, n]) => `${c}: ${n}`).join(", ")}), ` +
      `${r.unresolved.length} unresolved-type, ${r.errors.length} structural error(s)`,
  );

  const ratchet = valueDomainRatchet(r);
  if (r.errors.length > 0 || ratchet.fresh.length > 0 || ratchet.stale.length > 0) {
    if (ratchet.fresh.length > 0) {
      console.log(`FAIL — ${ratchet.fresh.length} new value-domain finding(s):`);
      for (const key of ratchet.fresh) console.log(`  ${key}`);
    }
    if (ratchet.stale.length > 0) {
      console.log(
        `FAIL — ${ratchet.stale.length} stale baseline key(s); delete from VALUE_DOMAIN_BASELINE:`,
      );
      for (const key of ratchet.stale) console.log(`  ${key}`);
    }
    process.exit(1);
  }

  console.log(
    `OK — value-domain inventory matches the ratchet (${VALUE_DOMAIN_BASELINE.size} keys).`,
  );

  if (r.findings.length > 0 && process.env.VALUE_DOMAIN_ENFORCE === "1") process.exit(1);
}
