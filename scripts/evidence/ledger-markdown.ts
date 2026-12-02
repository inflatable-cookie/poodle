import {
  cell,
  COMPONENT_COLUMNS,
  EVIDENCE_STATUSES,
  expectedSummary,
  NUCLEUS_COLUMNS,
} from "./ledger-schema";
import type { ComponentRow } from "./ledger-schema";
import { pathRef, tableHeader, tableRow } from "./markdown";
import { EXPECTED_MOUNTED_BEHAVIOUR_TESTS, HEADLESS_TEST_FILE } from "./mounted-tests";
import { NUCLEUS_MANIFEST_PATH, NUCLEUS_RECEIPT_SCHEMA } from "./nucleus-schema";
import type { NucleusReceiptRow } from "./nucleus-schema";

/** The map's size when g16.062 stopped promoting from it. Fixed: the live
 * counts below keep growing and must not rewrite this baseline. */
const HISTORICAL_PROMOTED_COMPONENT_COUNT = 142;
const HISTORICAL_PROMOTED_TEST_COUNT = 158;
const EXPECTED_MOUNTED_COMPONENT_COUNT = Object.keys(EXPECTED_MOUNTED_BEHAVIOUR_TESTS).length;
const EXPECTED_MOUNTED_TEST_COUNT = Object.values(EXPECTED_MOUNTED_BEHAVIOUR_TESTS).reduce(
  (count, tests) => count + (Array.isArray(tests) ? tests.length : 1),
  0,
);

function summaryMarkdown(rows: Array<ComponentRow>): string {
  const summary = expectedSummary(rows);
  const headers = ["Claim", ...EVIDENCE_STATUSES];
  const lines = [tableHeader(headers)];
  for (const [claim, counts] of summary) {
    lines.push(tableRow([claim, ...EVIDENCE_STATUSES.map((status) => counts[status])]));
  }
  return lines.join("\n");
}

function rowMarkdown(row: ComponentRow): string {
  return tableRow(COMPONENT_COLUMNS.map((column) => row[column]));
}

export function nucleusRow(nucleus: NucleusReceiptRow): Array<string> {
  const { entry, receipt, receiptPath, a1Receipt, a1ReceiptPath, v1Receipt, v1ReceiptPath } =
    nucleus;
  return [
    entry.name,
    pathRef(NUCLEUS_MANIFEST_PATH, entry.scenario_id),
    entry.direct_dependencies.length === 0 ? "none" : entry.direct_dependencies.join(", "),
    entry.expected_test === null
      ? `${entry.expected_selector}; no named test yet`
      : `${entry.expected_selector}; ${pathRef(HEADLESS_TEST_FILE, entry.expected_test)}`,
    receipt === undefined || receiptPath === undefined
      ? cell("missing", "no validated execution receipt")
      : cell(
          "mounted",
          `validated ${pathRef(receiptPath, "proof_level")}; ${pathRef(receiptPath, "outcome")}`,
        ),
    a1Receipt === undefined || a1ReceiptPath === undefined
      ? cell(
          "missing",
          "M1 does not infer executable accessibility semantics; no validated A1 receipt",
        )
      : cell(
          "mounted",
          `validated ${pathRef(a1ReceiptPath, "proof_level")}; ${pathRef(a1ReceiptPath, "accessibility")}`,
        ),
    v1Receipt === undefined || v1ReceiptPath === undefined
      ? cell("missing", "M1 does not infer visual comparison; no validated V1 receipt")
      : cell(
          "compared",
          `validated ${pathRef(v1ReceiptPath, "proof_level")}; Lab run ${v1Receipt.lab_bundle.run_id} ${v1Receipt.pairs.length} pair verdicts in ${pathRef(`${v1Receipt.lab_bundle.dir}/summary.json`, "runId")}; ${v1Receipt.finding_count} findings retained as open evidence`,
        ),
  ];
}

function nucleusTable(rows: Array<NucleusReceiptRow>): string {
  return [tableHeader(NUCLEUS_COLUMNS), ...rows.map((row) => tableRow(nucleusRow(row)))].join("\n");
}

function expectedMapTable(): string {
  const rows = Object.entries(EXPECTED_MOUNTED_BEHAVIOUR_TESTS).map(([component, tests]) => {
    const names = Array.isArray(tests) ? tests : [tests];
    return tableRow([
      component,
      names.map((testName) => pathRef(HEADLESS_TEST_FILE, testName)).join("; "),
      "expected only",
    ]);
  });
  return [tableHeader(["Component", "Expected test name(s)", "Execution status"]), ...rows].join(
    "\n",
  );
}

function evidenceUpdatedDate(nucleusRows: Array<NucleusReceiptRow>): string {
  const days = nucleusRows.flatMap((row) => {
    const day = row.v1Receipt?.lab_bundle.run_id.slice(0, 10);
    return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? [day] : [];
  });
  days.sort();
  return days.at(-1) ?? "1970-01-01";
}

/** Drop the evidence-derived Updated line so reproduction fails on cells, not the header date. */
export function ledgerComparableText(markdown: string): string {
  return markdown.replace(/^Updated: \d{4}-\d{2}-\d{2}\n/m, "");
}

export function renderLedger({
  rows,
  nucleusRows,
  publicCount,
  portableCount,
}: {
  rows: Array<ComponentRow>;
  nucleusRows: Array<NucleusReceiptRow>;
  publicCount: number;
  portableCount: number;
}): string {
  return `# g16.001 — Active-Cohort Parity Evidence Ledger

Status: current evidence snapshot
Updated: ${evidenceUpdatedDate(nucleusRows)}
Source: live public Svelte exports, generated portable catalogue, runtime registries, focused tests, validated execution receipts, and retained g15 evidence

## Purpose

This ledger records what Poodle proves today for the active cohort: Svelte,
React, shared Rust composition, and GPUI. It separates implementation presence,
focused tests, mounted behaviour, accessibility, and visual comparison. A
specimen route proves construction only; a focused test or expected test name
proves no mounted execution; one runtime's evidence never transfers to another
runtime.

## Denominator

- Public Svelte components: **${publicCount}**, derived from
  \`packages/svelte/components/src/index.ts\`.
- Portable native components: **${portableCount}**, derived from the generated catalogue.
- Native \`not-applicable\`: **MeterSurface** only, by the fixed web-only
  boundary. It remains in the ${publicCount}-component public denominator.

## Evidence vocabulary

| Status | Meaning |
| --- | --- |
| \`present\` | The named implementation, export, contract, or structural surface exists. |
| \`focused\` | A named owner-local test or bounded probe proves one scoped claim. |
| \`mounted\` | A named test drives the real runtime tree. |
| \`compared\` | A named cross-runtime comparison has a fixed inventory and evidence. |
| \`manual\` | Human review remains required; no automated pass is claimed. |
| \`missing\` | Required active-cohort evidence is absent. |
| \`not-applicable\` | The contract-approved runtime exclusion applies. |
| \`deferred\` | The target is outside the active cohort by program decision. |

## Summary

${summaryMarkdown(rows)}

## Runtime posture

| Runtime | Posture | Evidence |
| --- | --- | --- |
| Svelte | reference implementation; focused component tests and Svelte axe sweep are present | \`test/a11y/component-a11y.test.ts\` |
| React | implementation and focused tests are present; React axe sweep is missing | no React axe equivalent; Svelte axe evidence does not transfer |
| Shared Rust | ${portableCount} renderer-neutral surfaces present; MeterSurface is not-applicable | \`packages/contracts/components/src/\`; \`packages/render/src/\` |
| GPUI | ${portableCount}/${portableCount} portable specimen routes construct headlessly; mounted behaviour is bounded | \`packages/gpui/preview/src/specimen_probe.rs\`; \`packages/gpui/preview/tests/headless_regressions.rs\` |

## Component evidence ledger

${tableHeader(COMPONENT_COLUMNS)}
${rows.map(rowMarkdown).join("\n")}

## Nucleus fixed cohort execution ledger

The Nucleus denominator is **29 rendered components**. \`IconProvider\` is one
separate construction prerequisite and is not row 30. A row is \`mounted\` only
when its validated receipt was emitted after the real GPUI render, node backend,
or \`V1\`. An \`A1\` row is \`mounted\` only when its validated paired receipt
(g16.111) records an empty diff between the mounted GPUI node-tree projection
and the mounted Svelte DOM for the same shared scenario file. A \`V1\` row is
\`compared\` only when its validated receipt (g17.001) cites the pinned Lab
bundle by run id, validator version, and directory hash and retains every
reported finding as open evidence; findings adjudicate nothing.

Manifest: ${pathRef(NUCLEUS_MANIFEST_PATH)}; receipt schema: \`${NUCLEUS_RECEIPT_SCHEMA}\`.
Poodle resolution: \`${nucleusRows[0]?.receipt?.package ?? "poodle-gpui-preview"}@${nucleusRows[0]?.receipt?.package_version ?? "0.3.0"}\`;
source commit and Cargo.lock resolution are pinned in the manifest. A run that
uses a published package must produce a separate resolution; this workspace
receipt does not claim publication.

${nucleusTable(nucleusRows)}

## Historical mounted expectation map

Before g16.062, the generator promoted **${HISTORICAL_PROMOTED_COMPONENT_COUNT}
component entries across ${HISTORICAL_PROMOTED_TEST_COUNT} named tests** to
\`mounted\`. The map remains planning input and is shown for traceability only;
the current component ledger consumes validated receipts, so expected-without-
receipt remains \`missing\`.
The map now lists ${EXPECTED_MOUNTED_COMPONENT_COUNT} component entries across
${EXPECTED_MOUNTED_TEST_COUNT} named tests.

${expectedMapTable()}

## Limitations and measured next gaps

- GPUI mounted behaviour is the named regression set, not a ${portableCount}-component
  behaviour pass. Expected test names are not execution evidence; the fixed
  Nucleus cohort advances only from validated receipts.
- GPUI accessibility remains manual except where a validated \`A1\` receipt
  pairs the mounted node-tree projection with the Svelte DOM for one scenario;
  shared specs, bounded mounted tests, and \`A1\` do not prove broad native
  semantics, announcement, or assistive-technology parity (\`A2\`).
- Web accessibility is asymmetric: the Svelte axe sweep covers the live Svelte
  surface; no React axe sweep currently exists.
- Outside the Nucleus V1 cohort, the accepted three-runtime visual comparison
  is Button-only: 18 named fixtures across Svelte, React, and GPUI. GPUI pixels
  require the operator-approved, non-activating windowed diagnostic and are
  absent from default QA/CI. The 29-row Nucleus V1 cohort adds 58 fixtures × 3
  runtimes from Lab run 2026-09-08T14-06-48 (174 captures, 116 comparisons);
  its 160 findings remain open evidence and adjudicate nothing.
- The next evidence decision should be chosen from the measured missing cells:
  semantic/interface, mounted behaviour, accessibility, web visual, or GPUI
  visual. \`g16.002\` closed three selection-control mounted rows. \`g16.003\`
  closed RadioGroup's GPUI mounted-behaviour cell after host-owned native
  identity landed. \`g16.004\` closed ToggleGroup after resulting-selection
  payloads, single-mode roving focus, and instance-scoped native identity
  landed. \`g16.005\` closed Slider axis, keyboard, and mounted parity.
  \`g16.006\` closed Tabs drag, keyboard, and mounted parity. This ledger
  does not compile another card or choose a visual-fixture lane.

## Checker

Run \`effigy check:parity-evidence-ledger\` to derive the roster, validate every
row and evidence reference, and verify that summary counts match the rows. The
checker intentionally fails on missing, extra, duplicate, or unresolved
component evidence rather than treating a specimen or another runtime's proof
as a pass. The Nucleus receipt directory is the only committed execution
input for this foundation; unmanifested receipts are rejected.
`;
}
