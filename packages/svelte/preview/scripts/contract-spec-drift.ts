// Contract <-> poodle-specs prop-surface drift check.
//
// The sibling `contract-prop-drift.ts` guards the web side: every documented
// public prop exists on the Svelte component. This guards the native side:
// every portable documented public prop reaches the matching `<Name>Spec`
// struct in `poodle-specs` (following composition into `poodle-headless` visual
// states).
//
// Table discovery is shared with `contract-prop-drift.ts` so alternate section
// headings (`## Props`, `### Inputs`, mode tables) are never skipped silently.
// Intentional exclusions (`NO_SPEC`, `WEB_ONLY`), language/struct spellings
// (`SPEC_NAMES`, `ALIASES`), and tracked portable gaps (`OPEN_GAPS`) are kept
// distinct; unexpected missing specs, missing contracts, or unparsed portable
// tables fail visibly.
//
// Normalisation, because Rust and TS spell the same prop differently:
//   - camelCase -> snake_case
//   - booleans take an `is_` / `has_` prefix in Rust (`disabled` -> `is_disabled`)
//   - `on*` callbacks are excluded on both sides (contracts document them under
//     Events; specs are data, not behaviour)

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { allComponents } from "../src/component-registry.ts";
import {
  CONTRACT_SURFACES,
  collectContractFiles,
  contractProps,
} from "./contract-prop-drift.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const defaultContractsDir = path.join(repoRoot, "docs/contracts/components");
const defaultSpecDirs = [
  path.join(repoRoot, "packages/contracts/components/src"),
  path.join(repoRoot, "packages/contracts/headless/src"),
];

/**
 * One keyed register of web-only prop exemptions.
 *
 * Outer key `"*"` is every component. Any other key is a slug: the same prop
 * name can be a real Spec field elsewhere, so a slug-scoped entry must not
 * leak. Each inner value is the reason the prop stays out of the portable
 * spec.
 */
export const WEB_ONLY_GLOBAL = "*";

export const WEB_ONLY: Record<string, Record<string, string>> = {
  [WEB_ONLY_GLOBAL]: {
    as: "rendered element / role; native has no equivalent",
    asRole: "rendered element / role; native has no equivalent",
    surface:
      "AudioMeter batched surface tier (spec 068 / g14.024): web rendering strategy only; native runtimes already batch meter nodes",
    channel:
      "AudioMeter batched surface tier (spec 068 / g14.024): web rendering strategy only; native runtimes already batch meter nodes",
    rightChannel:
      "AudioMeter batched surface tier (spec 068 / g14.024): web rendering strategy only; native runtimes already batch meter nodes",
    virtualized: "Tree virtual scroll; contract marks Svelte only",
    virtualHeight: "Tree virtual scroll; contract marks Svelte only",
    reorderAuthority:
      "g16.036 paired-web Tree authority adapter; native would need pending local Node commits and durable multi-row session payloads",
    initialFocus:
      "Dialog/FormDialog focus intent: auto/none is portable but the third form is a CSS selector (spec 063 IR-05). Remove when the IR rules on declarative focus intent.",
    continuationsResult:
      "HistoryCenter result feed (g14.007): web takes a reference-diffed prop; a native host holds the fork tree and hands the renderer a resolved view",
    runResult:
      "HistoryCenter result feed (g14.007): web takes a reference-diffed prop; a native host holds the fork tree and hands the renderer a resolved view",
    autocapitalize:
      "native HTML attribute; web runtimes forward it, portable spec does not (Runtime Parity Authority)",
    autocomplete:
      "native HTML attribute; web runtimes forward it, portable spec does not (Runtime Parity Authority)",
    autocorrect:
      "native HTML attribute; web runtimes forward it, portable spec does not (Runtime Parity Authority)",
    autofocus:
      "native HTML attribute; web runtimes forward it, portable spec does not (Runtime Parity Authority)",
    spellcheck:
      "native HTML attribute; web runtimes forward it, portable spec does not (Runtime Parity Authority)",
    enterKeyHint:
      "native HTML attribute; web runtimes forward it, portable spec does not (Runtime Parity Authority)",
    class: "escape hatch into the host's styling",
    className: "escape hatch into the host's styling",
    style: "escape hatch into the host's styling",
    contentClassName: "escape hatch into the host's styling",
    contentStyle: "escape hatch into the host's styling",
    overlayClassName: "escape hatch into the host's styling",
    compressionOptions: "JS callback / options bag; not component semantics",
    controller: "JS callback / controller; not component semantics",
    debounce: "JS timing; not component semantics",
    parseDebounce: "JS timing; not component semantics",
    validationDebounce: "JS timing; not component semantics",
    resolveParseState: "JS callback; not component semantics",
    validate: "JS callback; not component semantics",
    validateOnBlur: "JS callback; not component semantics",
    validationContext: "JS callback / context; not component semantics",
    validationKey: "JS callback / key; not component semantics",
    describedBy: "ARIA wiring by DOM id; natives label by object, not id",
    form: "raw HTML form attribute",
    formaction: "raw HTML form attribute",
    formenctype: "raw HTML form attribute",
    formmethod: "raw HTML form attribute",
    formnovalidate: "raw HTML form attribute",
    formtarget: "raw HTML form attribute",
    type: "raw HTML attribute",
    list: "raw HTML attribute",
    id: "raw HTML attribute",
    name: "raw HTML attribute",
    leading: "snippet slot typed as a prop",
    trailing: "snippet slot typed as a prop",
    children: "snippet slot typed as a prop; native hosts compose child Nodes directly",
    scrollOffset: "DOM-node scroll target",
    scrollTarget: "DOM-node scroll target",
    loadOptions:
      "g12.013: async options loader is behaviour, not data; native drives the same flow through is_loading plus options",
    native: "renders the platform <select> instead of the custom listbox; no native equivalent",
    crossWindowDragSource:
      "cross-window bridge is a host capability, not renderer-neutral component data",
    crossWindowDropTarget:
      "cross-window bridge is a host capability, not renderer-neutral component data",
    crossWindowSourceBridge:
      "cross-window bridge is a host capability, not renderer-neutral component data",
    element:
      "AppHeader bindable DOM node (g13-b014) for host-attached behaviour; GPUI owns window dragging as an adapter capability",
  },
  "audio-meter": {
    context: "web MeterBus handle; native updates AudioMeterSpec::visual_state directly",
    rightContext: "web MeterBus handle for stereo right channel; native updates channels directly",
  },
  "card-toggle-group": {
    defaultValue:
      "uncontrolled initial seed; native binding keeps the current value on the host",
  },
  "data-table": {
    exportFilename: "browser CSV download filename; native hosts own file export",
    rowActions: "web snippet slot; native carries show_row_actions and row_action_label",
  },
  "detail-item": {
    action: "web snippet slot; native hosts compose action Nodes directly",
    valueContent: "web snippet slot; native carries structured value text on DetailItemSpec",
  },
  "envelope-editor": {
    snapPoint: "JS snap callback; native host snaps points before updating EnvelopeVisualState",
  },
  "gain-reduction-meter": {
    context: "web MeterBus handle; native updates GainReductionMeterSpec::visual_state directly",
  },
  "inline-list-section": {
    actions: "web snippet slot; native hosts compose header action Nodes directly",
    item: "web snippet slot; native hosts compose row Nodes directly",
    items: "web snippet-driven item array; native hosts pass composed child Nodes directly",
  },
  keyboard: {
    computerBaseNote:
      "web computer-keyboard-to-MIDI mapping; native host maps OS key events directly",
    computerKeyMap:
      "web computer-keyboard-to-MIDI mapping; native host maps OS key events directly",
  },
  "licence-activation": {
    accountContent: "web snippet slot; native hosts compose account Nodes directly",
    accountTokenProvider:
      "JS async callback; native host resolves account tokens outside LicenceActivationSpec",
  },
  "list-grid": {
    actions: "web snippet slot; native hosts compose header action Nodes directly",
  },
  "log-list": {
    actionIcon: "web snippet/icon callback; native log rows carry structured entry fields",
    entryDetails: "web snippet slot; native hosts compose expanded entry Nodes directly",
    formatAction: "JS formatter callback; native host formats action labels before rendering",
    formatResourceType:
      "JS formatter callback; native host formats resource type labels before rendering",
    getActionType: "JS accessor callback; native host supplies structured entry fields",
    getActorHref: "web link accessor callback; native hosts handle navigation actions directly",
    getResourceHref: "web link accessor callback; native hosts handle navigation actions directly",
  },
  "markdown-editor": {
    htmlPolicy:
      "web HTML sanitization policy; native renders via poodle-markdown without raw HTML",
    renderHtml: "JS HTML renderer callback; native renders via poodle-markdown directly",
  },
  "model-connection-card": {
    defaultOpen:
      "g15.008: native binding keeps the current value on the host; an uncontrolled seed has nothing to seed",
  },
  "model-connection-picker": {
    defaultQuery:
      "g15.008: native binding keeps the current value on the host; an uncontrolled seed has nothing to seed",
    defaultValue:
      "g15.008: native binding keeps the current value on the host; an uncontrolled seed has nothing to seed",
  },
  "model-connection-setup": {
    defaultStage:
      "g15.008: native binding keeps the current value on the host; an uncontrolled seed has nothing to seed",
    defaultValue:
      "g15.008: native binding keeps the current value on the host; an uncontrolled seed has nothing to seed",
  },
  "settings-shell": {
    page: "g15.009: web snippet; native hosts pass a composed Node into poodle_render::settings_shell, not a spec field",
  },
  slider: {
    formatVisibleValue:
      "g16.046: closures resolve to strings before the native spec; Spec carries visible_value_text instead",
  },
  "range-slider": {
    formatVisibleValue:
      "g16.046: closures resolve to strings before the native spec; Spec carries visible_*_text instead",
    formatVisibleRange:
      "g16.046: closures resolve to strings before the native spec; Spec carries visible_range_text instead",
  },
  tabs: {
    focusOnValueChange:
      "g16.060: controlled-panel focus transfer is a DOM adapter effect; native has no panel-unmount capture here",
    panelScroll:
      "web-only scroll ownership is CSS overflow on the DOM panel; GPUI has no DOM panel scroll container",
  },
  "toast-host": {
    store: "web imperative toast store handle; native ToastHostSpec carries resolved toasts directly",
  },
  "token-input": {
    resolveToken: "JS callback; native hosts resolve tokens before updating TokenInputSpec",
  },
  "update-status": {
    observe:
      "g15.009: Svelte lazy-getter / React useSyncExternalStore; a native host rerenders with fresh props",
  },
  "update-center": {
    observe:
      "g15.009: Svelte lazy-getter / React useSyncExternalStore; a native host rerenders with fresh props",
  },
  "value-readout": {
    format:
      "native ValueReadoutSpec carries pre-formatted text and AudioControlVisualState; host formats value/min/max/law",
    law: "native ValueReadoutSpec carries pre-formatted text and AudioControlVisualState; host resolves law",
    max: "native ValueReadoutSpec carries pre-formatted text and AudioControlVisualState; host resolves range",
    min: "native ValueReadoutSpec carries pre-formatted text and AudioControlVisualState; host resolves range",
  },
  "waveform-display": {
    pyramid:
      "web peak-pyramid data structure; native projects columns directly into WaveformVisualState::columns",
  },
};

/** True when `prop` is a sanctioned web-only exemption for `slug`. */
export function isWebOnly(slug: string, prop: string): boolean {
  return WEB_ONLY[WEB_ONLY_GLOBAL]?.[prop] !== undefined || WEB_ONLY[slug]?.[prop] !== undefined;
}

/**
 * Real gaps: portable props the contract documents, Svelte implements, and the
 * Spec does not yet carry — surfaced once alternate-heading tables and audio
 * specs stopped being skipped silently.
 *
 * This is a ratchet baseline, not an allowlist. Closing a gap means deleting
 * its entry (stale entries fail the check).
 */
export const OPEN_GAPS: Record<string, string[]> = {
  "action-discovery-panel": ["ariaLabel"],
  "audio-switch": ["stateLabels"],
  "command-palette": ["ariaLabel"],
  "data-table": ["limitOptions", "loading", "loadingRows", "showLimitSelector"],
  "envelope-editor": ["step"],
  "media-preview": ["ariaLabel"],
  "relation-picker": ["stateMessage", "stateTitle"],
};

/**
 * Contract slug -> Rust Spec struct name when the struct name does not follow
 * the mechanical `${DisplayName}Spec` spelling.
 */
export const SPEC_NAMES: Record<string, string> = {
  callout: "CallOutSpec",
  "status-bar": "ShellStatusBarSpec",
};

/**
 * Contract prop -> Spec field, where the two deliberately differ in language
 * spelling or representation. The prop IS carried; only the spelling moved.
 */
export const ALIASES: Record<string, Record<string, string>> = {
  "action-discovery-panel": { items: "actions" },
  // `override` is a reserved word in Rust. A raw identifier would carry the
  // spelling at the cost of `r#override` at every call site.
  "agent-question": { override: "override_text" },
  // Audio visual states store `enabled: bool` rather than `disabled: bool`,
  // and `raw_value` / `raw_x` / `raw_y` for the unnormalized scalar.
  "audio-switch": { disabled: "enabled" },
  "block-editor": { blockTypeItems: "block_types" },
  callout: { message: "content" },
  // Collections keep a domain name on the Spec rather than the generic `items`.
  "card-radio-group": { items: "options" },
  "card-toggle-group": { items: "options" },
  // The contract calls the code text `source` and the copy toggle
  // `showCopyButton`; the Spec stores them as `content` and `is_copyable`.
  code: { source: "content", showCopyButton: "is_copyable" },
  "command-palette": { items: "actions" },
  "detail-shell": { scrollMode: "scroll_owner" },
  // `kind` is the contract's deprecated name for the dialog's role.
  dialog: { kind: "role" },
  "drag-number-field": { disabled: "enabled", value: "raw_value" },
  // The spec's only placeholder is the add-input's, which is what the contract
  // names; a second field would be two names for one thing.
  "editable-list": { addPlaceholder: "placeholder" },
  "envelope-editor": { disabled: "enabled" },
  fader: { disabled: "enabled", value: "raw_value" },
  // The contract renamed `name` to `icon` and deprecated the old spelling; the
  // Spec still stores it as `name`, which 229 native call sites construct by.
  icon: { icon: "name" },
  // IconProvider's web `icons` set is a name on the native spec — GPUI uses a
  // shared registry, so the spec records which set was requested, not the
  // SVG payload (g15.009).
  "icon-provider": { icons: "icon_set_name" },
  keyboard: { disabled: "enabled" },
  knob: { disabled: "enabled", value: "raw_value" },
  "licence-activation": { keyFormat: "groups" },
  "list-grid": { gap: "gap_px", minItemWidth: "min_item_width_em" },
  "media-preview": { meta: "metadata" },
  "media-thumbnail": { badge: "badge_label" },
  "mod-matrix-grid": { disabled: "enabled" },
  // The pager stores the page it is on and the size of a page; `total` is the
  // item count, `limit` the page size, and `standalone` is the contract's
  // deprecated inverse alias for `chrome` (`has_chrome`).
  pagination: {
    page: "current_page",
    total: "total_items",
    limit: "page_size",
    standalone: "has_chrome",
  },
  "pagination-summary": { currentPage: "page" },
  // The contract names the count `selectionCount`; the Spec stores it as `selected_count`.
  "picker-shell": { selectionCount: "selected_count" },
  // A custom accent is a colour string.
  pill: { accent: "accent_color" },
  // The Spec stores the bounds as resolved rem, which is what a renderer wants;
  // the contract states them as CSS strings.
  popover: {
    surfaceMinWidth: "surface_min_width_rem",
    surfaceMaxWidth: "surface_max_width_rem",
  },
  // The pair is stored as two scalars, which is what a thumb renderer wants.
  "range-slider": { value: "low" },
  region: { minHeight: "min_height_px" },
  "relation-picker": { selectedItems: "selected_ids" },
  tabs: { items: "tabs" },
  // The Spec names the instant it renders, not the HTML attribute that carries it.
  "time-ago": { datetime: "timestamp" },
  "toast-stack": { items: "toasts" },
  // The contract's `options` record is decomposed into one field per state.
  "tri-state-switch": { value: "state", options: "excluded_label" },
  "value-readout": { disabled: "enabled", value: "raw_value" },
  "waveform-display": { columnCount: "columns", disabled: "enabled" },
  "xy-pad": { disabled: "enabled", x: "raw_x", y: "raw_y" },
};

/** Components or contract docs with no Spec struct at all, with the reason. */
export const NO_SPEC: Record<string, string> = {
  "code-editor": "web-admitted code editor; native parity is out of scope in the first admission",
  "format-display-date": "pure formatting utility contract, not a rendered component spec",
  "format-file-size": "pure formatting utility contract, not a rendered component spec",
  "markdown-renderer":
    "web-only standalone Markdown renderer paired with MarkdownEditor; native renders via poodle-markdown",
  "meter-surface":
    "web-only batched canvas rendering coordinator for surface-mode AudioMeter placeholders",
  "rich-text-editor":
    "web-admitted rich-text editor; native parity is out of scope in the first admission",
  "rich-text-renderer":
    "web-admitted rich-text renderer paired with RichTextEditor; native parity is out of scope in the first admission",
  "size-and-density": "cross-component presentation rules, not a component spec",
  "surface-elevation": "cross-cutting surface-context contract, not a component spec",
};

function snake(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

function pascal(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
}

function walkRustFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkRustFiles(entryPath));
    else if (entry.isFile() && entry.name.endsWith(".rs")) files.push(entryPath);
  }
  return files.sort();
}

/** Every `pub struct` across the configured Rust crates: name -> [field, resolvedTypeName][]. */
function collectStructs(specDirs: string[]): Map<string, Array<[string, string]>> {
  const structs = new Map<string, Array<[string, string]>>();
  const re = /pub struct\s+(\w+)\s*\{([\s\S]*?)\n\}/g;

  for (const dir of specDirs) {
    for (const file of walkRustFiles(dir)) {
      const src = readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        const fields: Array<[string, string]> = [];
        for (const line of m[2].split("\n")) {
          const f = line.match(/^\s*pub\s+([a-z_][a-z0-9_]*)\s*:\s*(.+?),?\s*$/);
          if (f) fields.push([f[1], bareType(f[2])]);
        }
        structs.set(m[1], fields);
      }
    }
  }
  return structs;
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

/**
 * Field names reachable from a struct, following composition.
 *
 * Specs delegate: `ContextMenuSpec` holds a `MenuSpec` and audio specs hold
 * `poodle_headless` visual states, so nested fields are carried one level down.
 */
function reachableFields(root: string, structs: Map<string, Array<[string, string]>>): Set<string> {
  const fields = new Set<string>();
  const seen = new Set<string>();
  const queue = [root];

  while (queue.length > 0) {
    const name = queue.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    for (const [field, ty] of structs.get(name) ?? []) {
      fields.add(field);
      if (structs.has(ty)) queue.push(ty);
    }
  }
  return fields;
}

/** True when the Spec carries this contract prop under any accepted spelling. */
function covered(prop: string, fields: Set<string>): boolean {
  const s = snake(prop);
  const variants = [
    s,
    `is_${s}`,
    `has_${s}`,
    // Only a prop that already reads as a "show" toggle may match the Rust
    // `show_` spelling. Without this guard `seconds` matched `show_seconds`,
    // reporting a scalar value prop as covered by an unrelated boolean.
    ...(s.startsWith("show_") ? [s.replace(/^show_/, ""), s.replace(/^show_/, "shows_")] : []),
  ];
  return variants.some((v) => fields.has(v));
}

export type SpecDriftFinding = { slug: string; missing: string[] };

export interface ContractSpecDriftOptions {
  contractsDir?: string;
  specDirs?: string[];
  components?: ReadonlyArray<{ slug: string; displayName: string }>;
  noSpec?: Record<string, string>;
  openGaps?: Record<string, string[]>;
}

export interface ContractSpecDriftResult {
  checked: number;
  skipped: Array<{ slug: string; reason: string }>;
  errors: string[];
  findings: SpecDriftFinding[];
}

export function contractSpecDrift(options: ContractSpecDriftOptions = {}): ContractSpecDriftResult {
  const contractsDir = options.contractsDir ?? defaultContractsDir;
  const specDirs = options.specDirs ?? defaultSpecDirs;
  const components = options.components ?? allComponents;
  const noSpec = options.noSpec ?? NO_SPEC;
  const openGaps = options.openGaps ?? OPEN_GAPS;

  const findings: SpecDriftFinding[] = [];
  const errors: string[] = [];
  const skipped: Array<{ slug: string; reason: string }> = [];
  const structs = collectStructs(specDirs);
  let checked = 0;

  const contractFiles = existsSync(contractsDir) ? collectContractFiles(contractsDir) : [];
  const contractSlugs = new Set(contractFiles.map((file) => path.basename(file, ".md")));
  const componentBySlug = new Map<string, { slug: string; displayName: string }>(
    components.map((entry) => [entry.slug, entry] as const),
  );

  // All surface slugs to audit: every registered component plus every standalone
  // contract document (e.g. native-only contracts like `tab-strip`, `form-shell`).
  const surfaceSlugs = new Set<string>([...componentBySlug.keys(), ...contractSlugs]);

  for (const slug of Object.keys(noSpec).sort()) {
    if (!surfaceSlugs.has(slug)) {
      errors.push(`contract/spec drift: stale NO_SPEC entry "${slug}" has no component or contract`);
    }
  }

  for (const slug of [...surfaceSlugs].sort()) {
    const entry = componentBySlug.get(slug);
    const displayName = entry?.displayName ?? pascal(slug);
    const specStruct = SPEC_NAMES[slug] ?? `${displayName}Spec`;

    if (slug in noSpec) {
      if (structs.has(specStruct)) {
        errors.push(
          `contract/spec drift: stale NO_SPEC entry "${slug}" — ${specStruct} exists in poodle-specs`,
        );
      } else {
        skipped.push({ slug, reason: noSpec[slug] });
      }
      continue;
    }

    const surface = CONTRACT_SURFACES[slug] ?? { contractSlug: slug };
    const contractPath = path.join(contractsDir, `${surface.contractSlug}.md`);
    if (!existsSync(contractPath)) {
      errors.push(
        `contract/spec drift: missing contract ${path.relative(repoRoot, contractPath)} for ${slug}`,
      );
      continue;
    }

    if (!structs.has(specStruct)) {
      errors.push(
        `contract/spec drift: missing Rust spec struct ${specStruct} for ${slug} (add the Spec or document an intentional NO_SPEC exclusion)`,
      );
      continue;
    }

    const md = readFileSync(contractPath, "utf8");
    const parsed = contractProps(md, surface.section);
    if (!parsed.found) {
      errors.push(
        `contract/spec drift: no parseable props table found in ${path.relative(repoRoot, contractPath)} for ${slug}`,
      );
      continue;
    }
    const props = [...parsed.props];
    if (props.length === 0) {
      errors.push(
        `contract/spec drift: props table in ${path.relative(repoRoot, contractPath)} for ${slug} yielded 0 portable props`,
      );
      continue;
    }

    checked++;

    const fields = reachableFields(specStruct, structs);
    const allow = openGaps[slug] ?? [];
    const aliases = ALIASES[slug] ?? {};

    const isSatisfied = (prop: string): boolean =>
      isWebOnly(slug, prop) ||
      covered(prop, fields) ||
      Boolean(aliases[prop] && fields.has(aliases[prop]));

    for (const gap of allow) {
      if (!parsed.props.has(gap) || isSatisfied(gap)) {
        errors.push(
          `contract/spec drift: stale OPEN_GAPS entry "${slug}.${gap}" is no longer missing from ${specStruct}`,
        );
      }
    }

    const missing = props
      .filter((p) => !isSatisfied(p) && !allow.includes(p))
      .sort();
    if (missing.length > 0) findings.push({ slug, missing });
  }

  return { checked, skipped, errors, findings };
}

export function contractSpecDriftErrors(
  result: ContractSpecDriftResult = contractSpecDrift(),
): string[] {
  return [
    ...result.errors,
    ...result.findings.map(
      (f) =>
        `contract/spec drift: ${f.slug}.md documents prop(s) absent from its poodle-specs Spec: ${f.missing.join(", ")}`,
    ),
  ];
}

if (import.meta.main) {
  const result = contractSpecDrift();
  const errors = contractSpecDriftErrors(result);
  console.log(
    `contract-spec-drift: checked ${result.checked} spec surface(s), skipped ${result.skipped.length} explicit exclusion(s)\n`,
  );
  for (const s of result.skipped) console.log(`  skip ${s.slug}: ${s.reason}`);
  if (result.skipped.length > 0) console.log("");
  if (errors.length > 0) {
    console.log(`FAIL — ${errors.length} contract/spec drift error(s):`);
    for (const err of errors) console.log(`  ${err}`);
    console.log("");
  } else {
    console.log("OK — every documented portable prop reaches poodle-specs.");
  }
  if (errors.length > 0 && process.env.DRIFT_REPORT !== "1") process.exit(1);
}
