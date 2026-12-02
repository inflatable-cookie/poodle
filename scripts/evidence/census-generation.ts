import {
  PORTABLE_ROUTE_COUNT,
  PUBLIC_COMPONENT_COUNT,
  ROSTER_NATIVE_DEFERRED_NAMES,
  ROSTER_WEB_ONLY_NAMES,
} from "../component-denominator";
import { deriveNucleusReceiptRows } from "../nucleus-parity-receipts";
import {
  loadExecutionRecord,
  loadPreviewPackageVersion,
  validateExecutionRecord,
} from "./census-execution";
import {
  deriveCapabilityManifest,
  validateCapabilityManifest,
  validateManifestRefs,
} from "./census-manifest";
import {
  CENSUS_AXES,
  CENSUS_SCHEMA,
  GPUI_LOCKFILE,
  NATIVE_ACCESSIBILITY_PROOF_PATH,
  NATIVE_SELECTOR,
  PREVIEW_PACKAGE,
  RECEIPT_DIR,
  RECEIPT_SCHEMA,
} from "./census-schema";
import type {
  AdmittedVia,
  CensusAdmission,
  CensusAxis,
  CensusDoc,
  CensusRow,
  LivePlatformProofAttempt,
  MissingGroup,
} from "./census-schema";
import { deriveLiveRoster } from "./component-roster";
import { EXPECTED_MOUNTED_BEHAVIOUR_TESTS, HEADLESS_TEST_FILE } from "./mounted-tests";
import { read, readJson, ROOT } from "./repository";
import {
  admitTestAxes,
  extractTestBodyFromSource,
  observedDriver,
  observedRenderer,
} from "./rust-source";

/** Axes whose test signals are present but whose claim the live component does
 * not yet earn. Each entry is a recorded refusal with its reason, never a
 * silent skip; remove the entry when the gap closes. */
export const WITHHELD_AXES = {
  CardToggleGroup: {
    // Planner ruling 2026-10-04 (brief v2): the contract's
    // `min(100%, max(min-width, track width))` clamp stays normative. GPUI
    // cannot express it with today's node vocabulary, so the visual claim is
    // withheld and the shared layout capability is planned as its own task.
    visual: "narrow-container clamp needs a shared min(100%, max(…)) layout capability",
  },
  ListGrid: {
    // Same clamp class as the CardToggleGroup ruling above: the contract's
    // `min(minItemWidth, 100%)` / `min(100%, max(…))` track floor stays
    // normative, and the static flex vocabulary cannot clamp the tile floor
    // to the container width, so a sub-floor host overflows where Svelte
    // collapses to one full-width column. Withheld pending the same shared
    // container-relative layout capability; the cap, gap, and token proofs
    // stay asserted in the retained test as regression value.
    visual: "narrow-container floor clamp needs a shared container-relative layout capability",
  },
} satisfies Record<string, Partial<Record<CensusAxis, string>>>;

const WITHHELD_AXES_MAP: ReadonlyMap<string, Partial<Record<CensusAxis, string>>> = new Map(
  Object.entries(WITHHELD_AXES),
);

const RECEIPT_TEXT_SIGNALS: Record<Exclude<CensusAxis, "semantic">, RegExp> = {
  events: /emit|callback|payload|change|commit|toggle|dismiss|select/i,
  pointer: /pointer|mouse|click|press/i,
  keyboard_focus: /keyboard|focus|tab|roving|enter|space|escape|blur/i,
  accessibility: /role|accessible name|aria|announce|checked|mixed|toggled|label/i,
  visual: /px\b|geometry|token|resolv|dimension|layout|bound/i,
};

/** Only a passing clean-tree read plus the planted unnamed-control case can
 * release a component's generated A2 hold. The artifact remains the single
 * source of the component allowlist; callers cannot silently promote a name
 * absent from the portable census roster. */
export function deriveLiveA2Clearances(
  attempt: LivePlatformProofAttempt,
  portableComponents: Array<string>,
): Set<string> {
  if (!Array.isArray(attempt.a2ClearedComponents)) {
    throw new Error("Live platform proof must carry a string a2ClearedComponents list.");
  }
  const cleared: Array<string> = [];
  for (const rawName of attempt.a2ClearedComponents) {
    const name: unknown = rawName;
    if (typeof name !== "string") {
      throw new Error("Live platform proof must carry a string a2ClearedComponents list.");
    }
    cleared.push(name);
  }
  if (new Set(cleared).size !== cleared.length) {
    throw new Error("Live platform proof duplicates an A2-cleared component.");
  }
  if (attempt.outcome === "blocked") {
    if (cleared.length > 0) {
      throw new Error("A blocked live platform proof cannot clear A2 holds.");
    }
    return new Set();
  }
  if (attempt.outcome !== "passed") {
    throw new Error(`Unsupported live platform proof outcome ${String(attempt.outcome)}.`);
  }
  if (
    attempt.cleanTree?.outcome !== "passed" ||
    attempt.plantedUnnamedControl?.outcome !== "passed"
  ) {
    throw new Error("Live platform proof can clear A2 only after both tree assertions pass.");
  }
  const portable = new Set(portableComponents);
  for (const component of cleared) {
    if (!portable.has(component)) {
      throw new Error(`Live platform proof clears non-portable or unknown component ${component}.`);
    }
  }
  return new Set(cleared);
}

/** Claim-bound axis admission for validated Nucleus receipt prose. The receipt
 * is already execution evidence; this maps only what its recorded actions and
 * assertions actually name. Semantic is the mounted-production-render baseline. */
export function admitReceiptTextAxes(text: string): Array<CensusAxis> {
  const axes: Array<CensusAxis> = ["semantic"];
  for (const axis of CENSUS_AXES) {
    if (axis === "semantic") {
      continue;
    }
    if (RECEIPT_TEXT_SIGNALS[axis].test(text)) {
      axes.push(axis);
    }
  }
  return axes;
}

const OBSERVED_SENTENCES: Record<CensusAxis, string> = {
  semantic:
    "mounted the production renderer through HeadlessDriver and asserted spec/state meaning",
  events: "asserted emitted payloads or handler delivery through mounted input",
  pointer: "drove real pointer activation through the mounted GPUI node backend",
  keyboard_focus: "drove real keyboard input or backend focus through the mounted tree",
  accessibility: "asserted node-level role, label, state, or focusability in the mounted tree",
  visual: "asserted resolved token values or mounted geometry",
};

export function receiptFileName(component: string, test: string): string {
  const slug = test
    .replaceAll(/[^a-z0-9]+/gi, "-")
    .replaceAll(/^-+|-+$/g, "")
    .toLowerCase();
  return `${RECEIPT_DIR}/${component}--${slug}.json`;
}

export type ExpectedTestReceiptInput = {
  component: string;
  test: string;
  command: string;
  axes: Array<CensusAxis>;
  signals: Record<CensusAxis, Array<string>>;
  driver: string;
  renderer: string;
  packageVersion: string;
  sourceCommit: string;
  lockfileSha256: string;
  runId: string;
  bodySha256: string;
};

/** Build one checked-in mounted receipt. The release identity is injected, so
 * the caller must supply the live preview manifest version instead of a
 * literal that silently survives a version bump. */
export function expectedTestReceiptContent(input: ExpectedTestReceiptInput): string {
  return `${JSON.stringify(
    {
      schema: RECEIPT_SCHEMA,
      component: input.component,
      test: input.test,
      selector: NATIVE_SELECTOR,
      scenario_id: null,
      scenario_note:
        "Expected-test rows carry no Nucleus scenario; the named mounted test is the scenario identity.",
      contract_claims: input.axes,
      signals: Object.fromEntries(input.axes.map((axis) => [axis, input.signals[axis]])),
      production_path_observation: {
        observed: true,
        mount: "HeadlessDriver",
        driver: input.driver,
        render_path: "poodle_render -> poodle_gpui_node_backend::to_gpui",
        renderer: input.renderer,
        input_dispatch: "gpui-test-platform-dispatch",
      },
      package: PREVIEW_PACKAGE,
      package_version: input.packageVersion,
      source_commit: input.sourceCommit,
      lockfile: GPUI_LOCKFILE,
      lockfile_sha256: input.lockfileSha256,
      distribution: "workspace",
      execution: {
        command: input.command,
        run_id: input.runId,
        outcome: "passed",
        body_sha256: input.bodySha256,
      },
      observed: input.axes.map((axis) => OBSERVED_SENTENCES[axis]),
      outcome: "passed",
    },
    null,
    2,
  )}\n`;
}

export type GeneratedCensus = {
  doc: CensusDoc;
  receipts: Array<{ file: string; content: string }>;
};

function axisOrder(axis: CensusAxis): number {
  return CENSUS_AXES.indexOf(axis);
}

function emptyAxisTally(): Record<CensusAxis, number> {
  return {
    semantic: 0,
    events: 0,
    pointer: 0,
    keyboard_focus: 0,
    accessibility: 0,
    visual: 0,
  };
}

function parseLivePlatformProofAttempt(raw: unknown): LivePlatformProofAttempt {
  if (typeof raw !== "object" || raw === null || !("livePlatformProofAttempt" in raw)) {
    throw new Error(`${NATIVE_ACCESSIBILITY_PROOF_PATH} has no livePlatformProofAttempt.`);
  }
  const attempt = raw.livePlatformProofAttempt;
  if (
    typeof attempt !== "object" ||
    attempt === null ||
    !("outcome" in attempt) ||
    (attempt.outcome !== "blocked" && attempt.outcome !== "passed")
  ) {
    throw new Error(`${NATIVE_ACCESSIBILITY_PROOF_PATH} livePlatformProofAttempt is malformed.`);
  }
  const parsed: LivePlatformProofAttempt = {
    outcome: attempt.outcome,
    a2ClearedComponents: "a2ClearedComponents" in attempt ? attempt.a2ClearedComponents : undefined,
  };
  if (
    "cleanTree" in attempt &&
    typeof attempt.cleanTree === "object" &&
    attempt.cleanTree !== null
  ) {
    const cleanOutcome =
      "outcome" in attempt.cleanTree && typeof attempt.cleanTree.outcome === "string"
        ? attempt.cleanTree.outcome
        : undefined;
    parsed.cleanTree = cleanOutcome !== undefined ? { outcome: cleanOutcome } : {};
  }
  if (
    "plantedUnnamedControl" in attempt &&
    typeof attempt.plantedUnnamedControl === "object" &&
    attempt.plantedUnnamedControl !== null
  ) {
    const plantedOutcome =
      "outcome" in attempt.plantedUnnamedControl &&
      typeof attempt.plantedUnnamedControl.outcome === "string"
        ? attempt.plantedUnnamedControl.outcome
        : undefined;
    parsed.plantedUnnamedControl = plantedOutcome !== undefined ? { outcome: plantedOutcome } : {};
  }
  return parsed;
}

export function generateCensus(root = ROOT): GeneratedCensus {
  const roster = deriveLiveRoster(root);
  const liveAttempt = readJson(
    root,
    NATIVE_ACCESSIBILITY_PROOF_PATH,
    parseLivePlatformProofAttempt,
  );
  const liveA2Clearances = deriveLiveA2Clearances(
    liveAttempt,
    roster.filter((component) => component.portable).map((component) => component.name),
  );
  const manifest = deriveCapabilityManifest(root);
  validateCapabilityManifest(manifest);
  validateManifestRefs(manifest, root);
  const manifestByName = new Map(manifest.map((entry) => [entry.component, entry]));
  const nucleusRows = deriveNucleusReceiptRows(root);
  const nucleusByName = new Map(nucleusRows.map((row) => [row.entry.name, row]));
  const record = loadExecutionRecord(root);
  validateExecutionRecord(record, root);
  // Release identity comes from the live preview manifest, never a literal.
  const packageVersion = loadPreviewPackageVersion(root);
  // Evidence identity is record state, never live HEAD: a commit cannot
  // contain its own hash, so embedding the current checkout would make every
  // checked-in artifact disagree with the generator on every later commit.
  const commit = record.source_commit;
  const receipts: Array<{ file: string; content: string }> = [];

  const expectedMountedMap: ReadonlyMap<string, string | Array<string>> = new Map(
    Object.entries(EXPECTED_MOUNTED_BEHAVIOUR_TESTS),
  );
  const headlessSource = read(root, HEADLESS_TEST_FILE);

  const rows: Array<CensusRow> = roster.map((component) => {
    const entry = manifestByName.get(component.name);
    const contractPath = `docs/contracts/components/${component.slug}.md`;
    if (!component.portable) {
      return {
        component: component.name,
        portable: false,
        contract: contractPath,
        substrate: ROSTER_NATIVE_DEFERRED_NAMES.includes(component.name)
          ? "native-deferred"
          : "web-only",
        required: [],
        admitted: [],
        missing: [],
        holds: [],
        receipts: [],
        refusals: [],
      };
    }
    if (entry === undefined) {
      throw new Error(`Capability manifest has no row for portable ${component.name}.`);
    }
    const admitted: Array<CensusAdmission> = [];
    const files: Array<string> = [];
    const refusals: Array<string> = [];
    const admit = (axis: CensusAxis, via: AdmittedVia, ref: string): void => {
      if (!entry.required.includes(axis)) {
        return;
      }
      if (admitted.some((item) => item.axis === axis)) {
        return;
      }
      admitted.push({ axis, via, ref });
    };

    const nucleus = nucleusByName.get(component.name);
    if (nucleus?.receipt !== undefined && nucleus.receiptPath !== undefined) {
      const text = [...(nucleus.receipt.actions ?? []), ...(nucleus.receipt.assertions ?? [])].join(
        "\n",
      );
      for (const axis of admitReceiptTextAxes(text)) {
        admit(axis, "nucleus-m1", `${nucleus.receiptPath}#proof_level`);
      }
    } else if (nucleus !== undefined) {
      refusals.push(
        `No validated M1 receipt for ${component.name} (expected ${nucleus.entry.expected_selector} ${nucleus.entry.expected_test ?? "with no named test yet"}); nucleus row stays missing.`,
      );
    }
    if (nucleus?.a1Receipt !== undefined && nucleus.a1ReceiptPath !== undefined) {
      admit("accessibility", "nucleus-a1", `${nucleus.a1ReceiptPath}#accessibility`);
    }
    if (nucleus?.v1Receipt !== undefined && nucleus.v1ReceiptPath !== undefined) {
      admit("visual", "nucleus-v1", `${nucleus.v1ReceiptPath}#proof_level`);
    }

    const expected = expectedMountedMap.get(component.name);
    const tests = expected === undefined ? [] : Array.isArray(expected) ? expected : [expected];
    if (tests.length === 0 && nucleus?.receipt === undefined) {
      refusals.push(
        `No validated receipt and no retained expected test for ${component.name}; every required capability stays missing.`,
      );
    }
    for (const test of tests) {
      const body = extractTestBodyFromSource(headlessSource, test);
      if (body === undefined) {
        refusals.push(
          `Retained expected test ${test} is stale: it no longer exists in ${HEADLESS_TEST_FILE}.`,
        );
        continue;
      }
      const admission = admitTestAxes(body, headlessSource, test);
      if (!admission.production) {
        refusals.push(
          `Expected test ${test} bypasses the mounted GPUI node backend; it admits nothing.`,
        );
        continue;
      }
      const withheld = WITHHELD_AXES_MAP.get(component.name) ?? {};
      const axes = admission.axes.filter(
        (axis) => entry.required.includes(axis) && withheld[axis] === undefined,
      );
      const skipped = admission.axes.filter((axis) => !entry.required.includes(axis));
      const notApplicableAxes = new Set(entry.notApplicable.map((item) => item.axis));
      for (const axis of admission.axes) {
        const reason = withheld[axis];
        if (reason !== undefined && entry.required.includes(axis)) {
          refusals.push(
            `Expected test ${test} shows ${axis} signals, but ${axis} is withheld: ${reason}.`,
          );
        }
      }
      for (const axis of skipped) {
        if (notApplicableAxes.has(axis)) {
          continue;
        }
        refusals.push(
          `Expected test ${test} shows ${axis} signals the contract does not require; not admitted.`,
        );
      }
      for (const axis of entry.required) {
        if (!axes.includes(axis) && !admitted.some((item) => item.axis === axis)) {
          refusals.push(`Expected test ${test} proves no ${axis} claim; ${axis} stays missing.`);
        }
      }
      if (axes.length === 0) {
        refusals.push(`Expected test ${test} mounts the backend but proves no required claim.`);
        continue;
      }
      const file = receiptFileName(component.name, test);
      files.push(file);
      for (const axis of axes) {
        admit(axis, "expected-test", `${HEADLESS_TEST_FILE}#${test}`);
      }
      const testResult = record.results[test];
      if (testResult === undefined) {
        throw new Error(`Execution record has no result for expected test ${test}.`);
      }
      receipts.push({
        file,
        content: expectedTestReceiptContent({
          component: component.name,
          test,
          command: testResult.command ?? record.command,
          axes,
          signals: admission.signals,
          driver: observedDriver(body, headlessSource, test),
          renderer: observedRenderer(body, headlessSource, test),
          packageVersion,
          sourceCommit: testResult.source_commit ?? record.source_commit,
          lockfileSha256: testResult.lockfile_sha256 ?? record.lockfile_sha256,
          runId: testResult.run_id ?? record.run_id,
          bodySha256: testResult.body_sha256,
        }),
      });
    }

    admitted.sort((a, b) => axisOrder(a.axis) - axisOrder(b.axis));
    const missing = entry.required.filter((axis) => !admitted.some((item) => item.axis === axis));
    return {
      component: component.name,
      portable: true,
      contract: contractPath,
      substrate: entry.substrate,
      required: [...entry.required],
      admitted,
      missing,
      holds: liveA2Clearances.has(component.name)
        ? []
        : [
            {
              axis: "accessibility",
              kind: "A2-platform-hold",
              note: "No live platform-tree assertion yet.",
              ref: "docs/contracts/003-native-accessibility.md",
            },
          ],
      receipts: files,
      refusals,
    };
  });

  const missingTally = emptyAxisTally();
  let admittedRows = 0;
  let fullyAdmittedRows = 0;
  let refusalCount = 0;
  for (const row of rows) {
    if (row.portable && row.admitted.length > 0) {
      admittedRows += 1;
    }
    if (row.portable && row.required.length > 0 && row.missing.length === 0) {
      fullyAdmittedRows += 1;
    }
    for (const axis of row.missing) {
      missingTally[axis] += 1;
    }
    refusalCount += row.refusals.length;
  }

  const groups: Array<MissingGroup> = (() => {
    const bySubstrate = new Map<string, Array<CensusRow>>();
    for (const row of rows) {
      if (!row.portable || row.missing.length === 0) {
        continue;
      }
      const list = bySubstrate.get(row.substrate) ?? [];
      list.push(row);
      bySubstrate.set(row.substrate, list);
    }
    return [...bySubstrate.entries()]
      .map(([substrate, members]) => {
        const tally = emptyAxisTally();
        for (const member of members) {
          for (const axis of member.missing) {
            tally[axis] += 1;
          }
        }
        return {
          substrate,
          components: members.map((member) => member.component).sort(),
          missingTally: tally,
          contracts: members.map((member) => member.contract).sort(),
        };
      })
      .sort((a, b) => b.components.length - a.components.length);
  })();

  const doc: CensusDoc = {
    schema: CENSUS_SCHEMA,
    task: "g18.001",
    source_commit: commit,
    denominator: {
      public: PUBLIC_COMPONENT_COUNT,
      portable: PORTABLE_ROUTE_COUNT,
      notApplicable: [...ROSTER_WEB_ONLY_NAMES],
    },
    axes: [...CENSUS_AXES],
    manifest,
    rows,
    summary: {
      admittedRows,
      fullyAdmittedRows,
      missingTally,
      holdCount: rows.reduce((count, row) => count + row.holds.length, 0),
      refusalCount,
    },
    groups,
    crossRuntime: {
      constructionClaim:
        "Every portable component route constructs through the headless GPUI specimen probe.",
      mountedScope:
        "bounded named regression set, not a roster-wide behaviour pass; the g18.001 capability census is the compilation input for repair tranches",
      note: "Construction is not functional completion. A passing route, a test name, or one passing test never marks a component complete.",
    },
  };
  return { doc, receipts };
}
