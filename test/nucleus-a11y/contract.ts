// g16.111 — the shared A1 accessibility snapshot contract.
//
// One scenario file per Nucleus cohort row drives both extractors: the GPUI
// walker in `packages/gpui/preview/src/headless_driver.rs` and the Svelte DOM
// extractor in `./extract.ts`. Both emit the `SnapshotNode` shape below; the
// comparison law here is the same positional, field-by-field diff the Rust
// side applies in `packages/gpui/preview/src/nucleus_receipts.rs`.

import { isUnparsedObject, parseObject } from "../fixtures/json";
import type { UnparsedObject } from "../fixtures/json";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const A1_SCENARIO_SCHEMA = "poodle.g16-nucleus-a11y-scenario.v1";
export const A1_SNAPSHOT_SCHEMA = "poodle.g16-nucleus-a11y-snapshot.v1";
export const A1_SCENARIO_DIR = "test/nucleus-a11y/scenarios";
export const A1_SNAPSHOT_DIR = "test/nucleus-a11y/snapshots";
export const A1_GPUI_RUNTIME = "gpui-headless";
export const A1_SVELTE_RUNTIME = "svelte-happy-dom";
export const A1_SVELTE_COMMAND = "effigy test:nucleus-a11y";

export const GPUI_RUN_RECORD = {
  command: "effigy regressions:native",
  mount: "HeadlessDriver",
  render_path: "poodle_render -> poodle_gpui_node_backend::to_gpui",
  input_dispatch: "gpui-test-platform-dispatch",
} as const;

export const SVELTE_RUN_RECORD = {
  command: A1_SVELTE_COMMAND,
  mount: "@testing-library/svelte render",
  render_path: "svelte mount -> happy-dom document",
  input_dispatch: "dom-events",
} as const;

/// States the contract vocabulary allows a scenario to declare.
export const A1_STATE_NAMES = [
  "checked",
  "expanded",
  "selected",
  "disabled",
  "invalid",
  "busy",
] as const;
export type A1StateName = (typeof A1_STATE_NAMES)[number];

export type A1Target = { role?: string; name?: string };
export type A1ProgrammaticAppendAction = {
  type: "programmatic_append";
  item: UnparsedObject;
};
export type A1Action =
  | { type: "pointer_activate"; target: A1Target }
  | { type: "key"; target: A1Target; key: string }
  | A1ProgrammaticAppendAction;

export type A1Exclusion = { attribute: string; reason: string };
export type A1Capture = { width: number; height: number };

export type A1RoleRemap = {
  index: number;
  field: string;
  gpui: unknown;
  svelte: unknown;
  reason: string;
};

export type A1Scenario = {
  schema: typeof A1_SCENARIO_SCHEMA;
  component: string;
  scenario_id: string;
  props: UnparsedObject;
  fixtures?: UnparsedObject;
  actions: Array<A1Action>;
  declared_states: Array<A1StateName>;
  web_only_exclusions: Array<A1Exclusion>;
  roleRemaps?: Array<A1RoleRemap>;
  capture: A1Capture;
};

export type SnapshotNode = {
  role: string;
  name: string | null;
  value: number | null;
  value_text: string | null;
  states: Record<string, boolean | "mixed" | null>;
  relationships: {
    controls: Array<number>;
    labelled_by: Array<number>;
    described_by: Array<number>;
  };
  level: number | null;
  orientation: string | null;
  focus_order: number | null;
  focused: boolean | null;
};

export type SnapshotFile = {
  schema: typeof A1_SNAPSHOT_SCHEMA;
  component: string;
  scenario_id: string;
  scenario_path: string;
  scenario_sha256: string;
  runtime: typeof A1_GPUI_RUNTIME | typeof A1_SVELTE_RUNTIME;
  run: typeof GPUI_RUN_RECORD | typeof SVELTE_RUN_RECORD;
  nodes: Array<SnapshotNode>;
};

export type A1DiffEntry = { index: number; field: string; gpui: unknown; svelte: unknown };

export type LoadedScenario = { row: string; path: string; sha256: string; scenario: A1Scenario };

export function sha256Hex(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function listScenarioRows(root: string): Array<string> {
  const directory = path.join(root, A1_SCENARIO_DIR);
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length))
    .sort();
}

function isAction(value: unknown): value is A1Action {
  if (!isUnparsedObject(value)) {
    return false;
  }
  if (value.type === "programmatic_append") {
    return isUnparsedObject(value.item);
  }
  const { target } = value;
  return (
    isUnparsedObject(target) &&
    (target.role === undefined || typeof target.role === "string") &&
    (target.name === undefined || typeof target.name === "string") &&
    (value.type === "pointer_activate" || (value.type === "key" && typeof value.key === "string"))
  );
}

function isExclusion(value: unknown): value is A1Exclusion {
  return (
    isUnparsedObject(value) &&
    typeof value.attribute === "string" &&
    typeof value.reason === "string"
  );
}

function isRoleRemap(value: unknown): value is A1RoleRemap {
  return (
    isUnparsedObject(value) &&
    typeof value.index === "number" &&
    typeof value.field === "string" &&
    "gpui" in value &&
    "svelte" in value &&
    typeof value.reason === "string"
  );
}

export function readScenario(root: string, row: string): LoadedScenario {
  const relative = `${A1_SCENARIO_DIR}/${row}.json`;
  const bytes = readFileSync(path.join(root, relative));
  const scenario = parseObject(bytes.toString("utf8"), relative);
  if (scenario.schema !== A1_SCENARIO_SCHEMA) {
    throw new Error(`${relative} schema is not ${A1_SCENARIO_SCHEMA}`);
  }
  const capture = scenario.capture;
  if (!isUnparsedObject(capture)) {
    throw new Error(`${relative} capture is required`);
  }
  const captureKeys = Object.keys(capture).sort();
  if (captureKeys.join(",") !== "height,width") {
    throw new Error(`${relative} capture must contain only width and height`);
  }
  if (
    typeof capture.width !== "number" ||
    !Number.isInteger(capture.width) ||
    capture.width <= 0 ||
    typeof capture.height !== "number" ||
    !Number.isInteger(capture.height) ||
    capture.height <= 0
  ) {
    throw new Error(`${relative} capture dimensions must be positive integers`);
  }
  if (!Array.isArray(scenario.declared_states)) {
    throw new Error(`${relative} declared_states must be an array`);
  }
  const declaredStates: Array<A1StateName> = [];
  for (const state of scenario.declared_states) {
    const recognized = A1_STATE_NAMES.find((name) => name === state);
    if (recognized === undefined) {
      throw new Error(`${relative} declares an unknown state ${state}`);
    }
    declaredStates.push(recognized);
  }
  const { component, scenario_id, props, fixtures, actions, web_only_exclusions, roleRemaps } =
    scenario;
  if (
    typeof component !== "string" ||
    typeof scenario_id !== "string" ||
    !isUnparsedObject(props) ||
    (fixtures !== undefined && !isUnparsedObject(fixtures)) ||
    !Array.isArray(actions) ||
    !actions.every(isAction) ||
    !Array.isArray(web_only_exclusions) ||
    !web_only_exclusions.every(isExclusion) ||
    (roleRemaps !== undefined && (!Array.isArray(roleRemaps) || !roleRemaps.every(isRoleRemap)))
  ) {
    throw new Error(`${relative} has malformed scenario fields`);
  }
  return {
    row,
    path: relative,
    sha256: sha256Hex(bytes),
    scenario: {
      schema: A1_SCENARIO_SCHEMA,
      component,
      scenario_id,
      props,
      fixtures,
      actions,
      declared_states: declaredStates,
      web_only_exclusions,
      roleRemaps,
      capture: { width: capture.width, height: capture.height },
    },
  };
}

export function snapshotPath(row: string, runtime: "gpui" | "svelte"): string {
  return `${A1_SNAPSHOT_DIR}/${row}.${runtime}.json`;
}

export function serializeSnapshot(file: SnapshotFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    isUnparsedObject(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );
}

/// Positional, field-by-field comparison. An extra node on either side is
/// reported against `role` with `null` on the side that lacks it.
export function diffSnapshotNodes(
  gpui: Array<UnparsedObject>,
  svelte: Array<SnapshotNode>,
  remaps: Array<A1RoleRemap> = [],
): Array<A1DiffEntry> {
  const diff: Array<A1DiffEntry> = [];
  const length = Math.max(gpui.length, svelte.length);
  for (let index = 0; index < length; index += 1) {
    const left = gpui[index];
    const right = svelte[index];
    if (left === undefined || right === undefined) {
      diff.push({ index, field: "role", gpui: left?.role ?? null, svelte: right?.role ?? null });
      continue;
    }
    const svelteFields: UnparsedObject = right;
    const keys = [...new Set([...Object.keys(left), ...Object.keys(svelteFields)])].sort();
    for (const key of keys) {
      const leftValue = left[key] ?? null;
      const rightValue = svelteFields[key] ?? null;
      if (
        canonical(leftValue) !== canonical(rightValue) &&
        !remapCovers(remaps, index, key, leftValue, rightValue)
      ) {
        diff.push({ index, field: key, gpui: leftValue, svelte: rightValue });
      }
    }
  }
  return diff;
}

/** Whether a scenario-declared sanctioned projection covers one diff entry:
 * same node, same field, and both runtimes' exact declared values with a
 * recorded reason. Anything else stays a divergence. */
export function remapCovers(
  remaps: Array<A1RoleRemap>,
  index: number,
  field: string,
  gpui: unknown,
  svelte: unknown,
): boolean {
  return remaps.some(
    (remap) =>
      remap.index === index &&
      remap.field === field &&
      canonical(remap.gpui) === canonical(gpui) &&
      canonical(remap.svelte) === canonical(svelte) &&
      remap.reason.trim().length > 0,
  );
}
