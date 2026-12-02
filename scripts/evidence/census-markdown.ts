import { ROSTER_NATIVE_DEFERRED_NAMES } from "../component-denominator";
import { CENSUS_AXES } from "./census-schema";
import type { CensusDoc } from "./census-schema";
import { tableHeader, tableRow } from "./markdown";

export function censusMarkdown(doc: CensusDoc): string {
  const lines: Array<string> = [];
  lines.push(
    "# g18.001 — Contract-bound GPUI functionality census",
    "",
    `Default full-selector source commit (individual mounted receipts carry their own execution identity): \`${doc.source_commit}\``,
  );
  const nativeDeferredSummary =
    ROSTER_NATIVE_DEFERRED_NAMES.length === 0
      ? "no native-deferred rows"
      : `${ROSTER_NATIVE_DEFERRED_NAMES.join(", ")} native implementation is deferred`;
  const a2Cleared = doc.rows
    .filter((row) => row.portable && row.holds.length === 0)
    .map((row) => row.component);
  lines.push(
    `Denominator: **${doc.denominator.public}** public / **${doc.denominator.portable}** portable; \`${doc.denominator.notApplicable[0]}\` is the single contract-approved web-only row; ${nativeDeferredSummary}.`,
    "",
    "<!-- g18-census-method -->",
    "## Method",
    "",
    "Capability axes are closed: `semantic`, `events`, `pointer`, `keyboard_focus`, `accessibility`, `visual`.",
    "Each portable row requires the axes its contract declares; `not-applicable` needs an exact contract section and can never cite platform state.",
    `Live macOS AXUIElement proof clears A2 for ${a2Cleared.length === 0 ? "no components" : a2Cleared.join(", ")}; every other portable row retains its hold because no live platform-tree assertion covers it yet.`,
    "Admitted capabilities trace to validated Nucleus M1/A1/V1 receipts or to retained expected tests whose individual execution records identify the source and dependency they ran against, mount the production renderer plus GPUI node backend, and show the claimed axis signals in their bodies.",
    "Construction is not functional completion. A passing route, a test name, or one passing test never marks a component complete.",
    "",
    "<!-- g18-census-summary -->",
    "## Summary",
    "",
    `Rows with at least one admitted capability: **${doc.summary.admittedRows}**/${doc.denominator.portable}.`,
    `Fully admitted rows: **${doc.summary.fullyAdmittedRows}**/${doc.denominator.portable}.`,
    `Missing by axis: ${CENSUS_AXES.map((axis) => `${axis} ${doc.summary.missingTally[axis]}`).join("; ")}.`,
    `Accessibility platform holds (A2, narrow): **${doc.summary.holdCount}**. Refusals recorded: **${doc.summary.refusalCount}**.`,
    "",
    "## Rows",
    "",
    tableHeader(["Component", "Required", "Admitted", "Missing", "Holds", "Receipts"]),
  );
  for (const row of doc.rows) {
    if (!row.portable) {
      const status =
        row.substrate === "native-deferred"
          ? "deferred (native implementation follows)"
          : "not-applicable (web-only)";
      lines.push(tableRow([row.component, status, "—", "—", "—", "—"]));
      continue;
    }
    const admitted =
      row.admitted.length === 0
        ? "—"
        : row.admitted.map((item) => `${item.axis} (${item.via})`).join("; ");
    const missing = row.missing.length === 0 ? "—" : row.missing.join("; ");
    const holds =
      row.holds.length === 0
        ? "—"
        : row.holds.map((hold) => `${hold.axis} (${hold.kind})`).join("; ");
    const receipts =
      row.receipts.length === 0 ? "—" : row.receipts.map((file) => `\`${file}\``).join("; ");
    lines.push(
      tableRow([row.component, row.required.join("; "), admitted, missing, holds, receipts]),
    );
  }
  lines.push("", "<!-- g18-census-refusals -->", "## Refusals", "");
  const refused = doc.rows.filter((row) => row.refusals.length > 0);
  if (refused.length === 0) {
    lines.push("None.");
  } else {
    for (const row of refused) {
      for (const refusal of row.refusals) {
        lines.push(`- ${row.component}: ${refusal}`);
      }
    }
  }
  lines.push(
    "",
    "## Missing-capability groups",
    "",
    "Shared-substrate groupings for repair-tranche compilation. Grouping only; no tranche is planned here.",
    "",
  );
  for (const group of doc.groups) {
    lines.push(
      `- ${group.substrate}: ${group.components.length} components (${group.components.join(", ")}); missing ${CENSUS_AXES.map((axis) => `${axis} ${group.missingTally[axis]}`).join("; ")}`,
    );
  }
  lines.push("");
  return lines.join("\n");
}
