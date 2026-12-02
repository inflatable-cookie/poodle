// Machine-shape drift gate (g13-047 R5).
//
// Two rules, both halves of the card:
//
//  1. Pinning: a machine present in BOTH runtimes
//     (`packages/core/src/*.ts` and `packages/contracts/headless/src/*.rs`)
//     must be covered by a shared conformance vector that BOTH harnesses
//     execute. A vector one side runs is not a pin.
//
//  2. Convention: a machine module that declares a transition must follow the
//     documented shape (g11.002, "Machine Shape Convention" section): the
//     stateful form (State + Context + Event + Effect + TransitionResult /
//     `(State, Vec<Effect>)`) or the trivial-case form (single implicit
//     state, value in context; no State type). Modules that are correctly
//     different are baselined below, each with a reason.
//
// The convention statement is in
// task g11.002 (Git history).
// Closing a drift means deleting its baseline entry.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const vectorsDir = path.join(repoRoot, "packages/contracts/headless/vectors");
const tsSrcDir = path.join(repoRoot, "packages/core/src");
const rsSrcDir = path.join(repoRoot, "packages/contracts/headless/src");

type Pin = {
  file: string;
  coverage?: string; // Scope of a rule pin; omitted for transition sequences.
  vectorKeys?: readonly string[];
  tsRunner: string;
  tsEvidence: string | readonly string[];
  rsRunner: string;
  rsEvidence: string | readonly string[];
  modules?: { ts: string; rs: string };
};

function behaviorPin(key: string, modules?: Pin["modules"]): Pin {
  return {
    file: "behavior.json",
    vectorKeys: [key],
    tsRunner: "packages/core/test/contract-conformance.test.ts",
    tsEvidence: `cases(behavior, "${key}"`,
    rsRunner: "packages/contracts/headless/tests/conformance/shared.rs",
    rsEvidence: `behavior("${key}"`,
    modules,
  };
}

function audioPin(
  keys: readonly string[],
  modules: NonNullable<Pin["modules"]>,
  coverage?: string,
): Pin {
  return {
    file: "audio.json",
    coverage,
    vectorKeys: keys,
    tsRunner: "packages/core/test/contract-conformance.test.ts",
    tsEvidence: keys.map((key) => `cases(audio, "${key}"`),
    rsRunner: "packages/contracts/headless/tests/conformance/audio.rs",
    rsEvidence: keys.map((key) => `audio("${key}"`),
    modules,
  };
}

function integrationPin(key: string, ts: string, rs: string, coverage: string): Pin {
  return {
    file: "integration.json",
    vectorKeys: [key],
    tsRunner: "packages/core/test/integration-conformance.test.ts",
    tsEvidence: `vectors.${key}`,
    rsRunner: "packages/contracts/headless/tests/integration_conformance.rs",
    rsEvidence: `rows(&v, "${key}")`,
    modules: { ts, rs },
    coverage,
  };
}

/** Each pin names its fixture and the evidence that both runtimes use it. */
const PINNED: Record<string, Pin> = {
  checkbox: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "checkbox"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn checkbox_conformance",
  },
  disclosure: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "disclosure"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn disclosure_conformance",
  },
  hover: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "hover"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn hover_conformance",
  },
  menu: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "menu"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn menu_conformance",
  },
  modal: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "modal"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn modal_conformance",
  },
  singleSelect: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "singleSelect"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn single_select_conformance",
  },
  select: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "select"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn select_conformance",
  },
  slider: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "slider"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn slider_conformance",
  },
  tabs: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "tabs"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn tabs_conformance",
  },
  toggleGroup: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "toggleGroup"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn toggle_group_conformance",
  },
  dragDrop: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: "dragDrop",
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn drag_drop_conformance",
  },
  switch: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "switch"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn switch_conformance",
  },
  edit: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "edit"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: "fn edit_conformance",
  },
  color: {
    coverage: "shared helper rules",
    file: "domain.json",
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.color",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn color_conformance",
  },
  date: {
    coverage: "shared helper rules",
    file: "domain.json",
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.date",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn date_conformance",
  },
  duration: {
    coverage: "shared helper rules",
    file: "domain.json",
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.duration",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn duration_conformance",
  },
  nav: {
    coverage: "shared helper rules",
    file: "domain.json",
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.nav",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn nav_conformance",
  },
  pagination: {
    coverage: "shared helper rules",
    file: "domain.json",
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.pagination",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn pagination_conformance",
  },
  tree: {
    coverage: "shared helper rules",
    file: "domain.json",
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.tree",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn tree_conformance",
  },
  timeInput: {
    coverage: "shared helper rules",
    file: "domain.json",
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.timeInput",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn time_input_conformance",
  },
  activeOption: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "activeOption"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: 'active_option_conformance("activeOption")',
  },
  selection: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "selection"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: 'selection_conformance("selection")',
  },
  listbox: {
    file: "machines.json",
    tsRunner: "packages/core/test/conformance.test.ts",
    tsEvidence: 'case "listbox"',
    rsRunner: "packages/contracts/headless/tests/conformance.rs",
    rsEvidence: 'listbox_conformance("listbox")',
  },
  numberInput: {
    coverage: "shared helper rules",
    file: "domain.json",
    vectorKeys: ["numberInput"],
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.numberInput",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: "fn number_input_conformance",
  },
  rating: {
    coverage: "shared helper rules",
    file: "domain.json",
    vectorKeys: ["ratingDisplay", "ratingClamp"],
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: ["vectors.ratingDisplay", "vectors.ratingClamp"],
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: [
      'rating_display_vectors_match("ratingDisplay")',
      'rating_clamp_vectors_match("ratingClamp")',
    ],
  },
  token: {
    coverage: "shared helper rules",
    file: "domain.json",
    vectorKeys: ["tokenMerge", "tokenSplit"],
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: ["vectors.tokenMerge", "vectors.tokenSplit"],
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: [
      'token_merge_vectors_match("tokenMerge")',
      'token_split_vectors_match("tokenSplit")',
    ],
  },
  externalFileDrag: {
    coverage: "inbound acceptance only",
    file: "domain.json",
    vectorKeys: ["inboundAccept"],
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "vectors.inboundAccept",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: 'inbound_accept_vectors_match("inboundAccept")',
  },
  crossWindowDrag: {
    coverage: "receipt size caps only",
    file: "domain.json",
    vectorKeys: ["utf16Caps"],
    tsRunner: "packages/core/test/domain-conformance.test.ts",
    tsEvidence: "isCrossWindowDragReceipt({ protocolVersion: 1, token: value })",
    rsRunner: "packages/contracts/headless/tests/domain_conformance.rs",
    rsEvidence: 'utf16_cap_vectors_match("utf16Caps")',
  },
  motionPolicy: integrationPin(
    "motionPolicy",
    "motion-policy.ts",
    "motion_policy.rs",
    "restriction only",
  ),
  modelConnection: integrationPin(
    "modelConnection",
    "model-connection.ts",
    "model_connection/mod.rs",
    "setup guards only",
  ),
  meter: integrationPin("meter", "audio/meter.ts", "audio/meter.rs", "frame sequence only"),
  keyboard: integrationPin(
    "keyboard",
    "audio/keyboard.ts",
    "audio/keyboard.rs",
    "note ownership only",
  ),
  waveform: integrationPin(
    "waveform",
    "audio/waveform.ts",
    "audio/waveform.rs",
    "selection begin and move only",
  ),
  historyCenter: behaviorPin("historyCenter", {
    ts: "history-center/machine.ts",
    rs: "history_center/machine.rs",
  }),
  popover: behaviorPin("popover"),
  fileUpload: behaviorPin("fileUpload"),
  licence: behaviorPin("licence"),
  valueControls: audioPin(["typeIn", "dragNumber"], {
    ts: "audio/value-controls.ts",
    rs: "audio/value_controls.rs",
  }),
  envelope: audioPin(
    ["envelope"],
    { ts: "audio/envelope.ts", rs: "audio/envelope.rs" },
    "envelope helper rules",
  ),
  modMatrix: audioPin(
    ["modMatrix"],
    { ts: "audio/mod-matrix.ts", rs: "audio/mod_matrix.rs" },
    "matrix helper rules",
  ),
  update: {
    coverage: "shared helper rules",
    file: "update.json",
    vectorKeys: ["views", "rejections", "downloadLabels"],
    tsRunner: "packages/core/test/contract-conformance.test.ts",
    tsEvidence: [
      '"update", "views", "rejections", "downloadLabels"',
      "updateStatusView({",
      "updateRejectionRetry(code)",
      "updateDownloadLabel(number)",
    ],
    rsRunner: "packages/contracts/headless/tests/conformance/update.rs",
    rsEvidence: ['update("views"', 'update("rejections"', 'update("downloadLabels"'],
  },
  themeResolver: {
    coverage: "shared helper rules",
    file: "theme-resolver.json",
    tsRunner: "packages/core/test/theme-resolver.test.ts",
    tsEvidence: "theme-resolver.json",
    rsRunner: "packages/contracts/headless/tests/theme_resolver_conformance.rs",
    rsEvidence: "theme-resolver.json",
  },
  agentTranscript: {
    file: "agent-transcript.json",
    tsRunner: "packages/core/test/agent-transcript-conformance.test.ts",
    tsEvidence: "agent-transcript.json",
    rsRunner: "packages/contracts/headless/tests/agent_transcript_conformance.rs",
    rsEvidence: "agent-transcript.json",
  },
  agentPlan: {
    file: "agent-plan.json",
    tsRunner: "packages/core/test/agent-plan-conformance.test.ts",
    tsEvidence: "agent-plan.json",
    rsRunner: "packages/contracts/headless/tests/agent_plan_conformance.rs",
    rsEvidence: "agent-plan.json",
  },
  agentQuestion: {
    file: "agent-question.json",
    tsRunner: "packages/core/test/agent-question-conformance.test.ts",
    tsEvidence: "agent-question.json",
    rsRunner: "packages/contracts/headless/tests/agent_question_conformance.rs",
    rsEvidence: "agent-question.json",
  },
  agentSubagent: {
    file: "agent-subagent.json",
    tsRunner: "packages/core/test/agent-subagent-conformance.test.ts",
    tsEvidence: "agent-subagent.json",
    rsRunner: "packages/contracts/headless/tests/agent_subagent_conformance.rs",
    rsEvidence: "agent-subagent.json",
  },
};

/**
 * Correctly-different machine modules, exempt from the convention rule with a
 * reason. Key: `<runtime>:<module>`. The stateless trivial-case machines are
 * NOT listed here — the convention accommodates them, so they pass the check.
 */
const BASELINE: Record<string, string> = {
  "rs:text_input":
    "text editing model (caret/selection/keyboard-table contract), not a behavior machine; no Context/Event/Effect machine shape by design.",
};

/** Canonical name for a module: strip separators, lowercase. */
function canonicalName(name: string): string {
  return name.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function tsMachineModules(): string[] {
  return readdirSync(tsSrcDir)
    .filter((name) => name.endsWith(".ts"))
    .map((name) => name.replace(/\.ts$/, ""))
    .filter((name) => name !== "index" && name !== "machine");
}

function rsMachineModules(): string[] {
  return readdirSync(rsSrcDir)
    .filter((name) => name.endsWith(".rs"))
    .map((name) => name.replace(/\.rs$/, ""))
    .filter((name) => name !== "lib");
}

function duplicatedMachines(): string[] {
  const ts = new Set(tsMachineModules().map(canonicalName));
  const rs = new Set(rsMachineModules().map(canonicalName));
  return [...ts].filter((name) => rs.has(name));
}

/** Does the module declare a transition? */
function declaresTransition(src: string): boolean {
  return /export function \w+Transition\s*\(/.test(src) || /pub fn \w+_transition\s*\(/.test(src);
}

interface ShapeFlags {
  context: boolean;
  event: boolean;
  effect: boolean;
  result: boolean;
  state: boolean;
  transitionResult: boolean;
}

function tsShape(src: string): ShapeFlags {
  return {
    context: /export interface \w+Context\b/.test(src),
    event: /export type \w+Event\b/.test(src),
    effect: /export type \w+Effect\b/.test(src),
    result: /export (?:type|interface) \w+Result\b/.test(src),
    state: /export type \w+State\b/.test(src),
    transitionResult: /import type \{[^}]*TransitionResult/.test(src),
  };
}

function rsShape(src: string): ShapeFlags {
  return {
    context: /pub struct \w+Context\b/.test(src),
    event: /pub enum \w+Event\b/.test(src),
    effect: /pub enum \w+Effect\b/.test(src),
    result: false,
    state: /pub enum \w+State\b/.test(src),
    transitionResult: false,
  };
}

interface Finding {
  module: string;
  detail: string;
}

function pinningFindings(): Finding[] {
  const findings: Finding[] = [];
  const tsSet = new Set(tsMachineModules().map(canonicalName));
  const rsSet = new Set(rsMachineModules().map(canonicalName));
  const duplicated = duplicatedMachines();
  const pinnedNames = new Set(Object.keys(PINNED).map(canonicalName));

  for (const name of duplicated) {
    if (!pinnedNames.has(name)) {
      findings.push({
        module: name,
        detail: "present in both runtimes but not in the PINNED registry (no shared vector)",
      });
    }
  }

  for (const [name, entry] of Object.entries(PINNED)) {
    const canonical = canonicalName(name);

    const hasTs = entry.modules
      ? existsSync(path.join(tsSrcDir, entry.modules.ts))
      : tsSet.has(canonical);
    const hasRs = entry.modules
      ? existsSync(path.join(rsSrcDir, entry.modules.rs))
      : rsSet.has(canonical);
    if (!hasTs || !hasRs) {
      findings.push({
        module: name,
        detail: `PINNED registry entry has no ${!hasTs ? "TS" : "Rust"} module — delete the entry`,
      });
      continue;
    }

    const vectorPath = path.join(vectorsDir, entry.file);

    if (!existsSync(vectorPath)) {
      findings.push({ module: name, detail: `vector file missing: ${entry.file}` });
      continue;
    }

    const keys =
      entry.vectorKeys ??
      (entry.file === "machines.json" || entry.file === "domain.json" ? [name] : []);
    if (keys.length > 0) {
      const vector: unknown = JSON.parse(readFileSync(vectorPath, "utf8"));
      for (const key of keys) {
        if (typeof vector !== "object" || vector === null || !Object.hasOwn(vector, key)) {
          findings.push({ module: name, detail: `no vector key ${key} in ${entry.file}` });
        }
      }
    }

    for (const [runtime, runner, evidence] of [
      ["TS", entry.tsRunner, entry.tsEvidence],
      ["Rust", entry.rsRunner, entry.rsEvidence],
    ] as const) {
      const runnerPath = path.join(repoRoot, runner);
      if (!existsSync(runnerPath)) {
        findings.push({ module: name, detail: `${runtime} runner missing: ${runner}` });
        continue;
      }
      const source = readFileSync(runnerPath, "utf8");
      for (const snippet of typeof evidence === "string" ? [evidence] : evidence) {
        if (!source.includes(snippet)) {
          findings.push({
            module: name,
            detail: `${runtime} runner ${runner} does not reference the vector (${snippet})`,
          });
        }
      }
    }
  }

  return findings;
}

function shapeFindings(): Finding[] {
  const findings: Finding[] = [];

  for (const file of tsMachineModules()) {
    const src = readFileSync(path.join(tsSrcDir, `${file}.ts`), "utf8");

    if (!declaresTransition(src)) {
      continue;
    }

    const shape = tsShape(src);

    if (shape.state && !shape.transitionResult) {
      findings.push({
        module: `ts:${file}`,
        detail:
          "declares a State type but does not import TransitionResult (stateful machines must use the canonical Result)",
      });
    }

    if (!shape.context || !shape.event || !shape.effect || !shape.result) {
      findings.push({
        module: `ts:${file}`,
        detail: `transition without the machine shape: context=${shape.context} event=${shape.event} effect=${shape.effect} result=${shape.result}`,
      });
    }
  }

  for (const file of rsMachineModules()) {
    const src = readFileSync(path.join(rsSrcDir, `${file}.rs`), "utf8");

    if (!declaresTransition(src)) {
      continue;
    }

    const shape = rsShape(src);

    if (!shape.context || !shape.event || !shape.effect) {
      findings.push({
        module: `rs:${file}`,
        detail: `transition without the machine shape: context=${shape.context} event=${shape.event} effect=${shape.effect}`,
      });
    }
  }

  return findings;
}

export function machineShapeDrift(): { findings: Finding[]; baselined: Finding[] } {
  const findings = [...pinningFindings(), ...shapeFindings()];
  const baselined = findings.filter((finding) => finding.module in BASELINE);
  const fresh = findings.filter((finding) => !(finding.module in BASELINE));

  return { findings: fresh, baselined };
}

// Standalone gate: `bun packages/svelte/preview/scripts/machine-shape-drift.ts`
// (DRIFT_REPORT=1 lists the drift without exiting non-zero).
if (import.meta.main) {
  const { findings, baselined } = machineShapeDrift();

  console.log(
    `machine-shape-drift: checked ${Object.keys(PINNED).length} pins (${Object.values(PINNED).filter((pin) => pin.coverage).length} partial-rule), ` +
      `${tsMachineModules().length} TS modules, ${rsMachineModules().length} Rust modules\n`,
  );

  for (const b of baselined) {
    console.log(`baselined: [${b.module}] ${BASELINE[b.module]}`);
  }

  if (findings.length > 0) {
    console.log(`\nFAIL — ${findings.length} finding(s):`);
    for (const finding of findings) console.log(`  [${finding.module}] ${finding.detail}`);
  } else {
    console.log("OK — shared pins have both runners; every transition follows the convention.");
    for (const [name, pin] of Object.entries(PINNED)) {
      if (pin.coverage) console.log(`  partial: ${name} — ${pin.coverage}`);
    }
  }

  if (findings.length > 0 && process.env.DRIFT_REPORT !== "1") {
    process.exit(1);
  }
}
