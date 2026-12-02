import fs from "node:fs";
import path from "node:path";
import { deriveLiveRoster } from "./evidence/component-roster";
import { ledgerComparableText, nucleusRow, renderLedger } from "./evidence/ledger-markdown";
import {
  COMPONENT_COLUMNS,
  EVIDENCE_STATUSES,
  expectedSummary,
  NUCLEUS_COLUMNS,
  parseComponentRows,
  parseSummary,
  statusOf,
} from "./evidence/ledger-schema";
import type { ComponentRow } from "./evidence/ledger-schema";
import { deriveRows } from "./evidence/ledger-rows";
import { parseTable } from "./evidence/markdown";
import type { NucleusReceiptRow } from "./evidence/nucleus-schema";
import { exists, read, ROOT } from "./evidence/repository";
import { deriveNucleusReceiptRows } from "./nucleus-parity-receipts";

/** @public */
export { deriveLiveRoster, resolveSourceFile } from "./evidence/component-roster";
/** @public */
export { ledgerComparableText } from "./evidence/ledger-markdown";
/** @public */
export { deriveRows } from "./evidence/ledger-rows";
/** @public */
export { EXPECTED_MOUNTED_BEHAVIOUR_TESTS } from "./evidence/mounted-tests";

export const LEDGER_PATH = "docs/evidence/nucleus/parity-evidence-ledger.md";

type EvidenceReference = { path: string; fragment?: string };

function referencedPaths(value: string): Array<EvidenceReference> {
  return [
    ...value.matchAll(/`((?:docs|packages|scripts|test|tasks)\/[^`#;]+)(?:#([^`]*))?`/g),
  ].flatMap((match) => {
    if (match[1] === undefined) {
      return [];
    }
    return [match[2] === undefined ? { path: match[1] } : { path: match[1], fragment: match[2] }];
  });
}

function evidenceReferenceExists(
  root: string,
  reference: EvidenceReference,
): "path" | "fragment" | undefined {
  if (!exists(root, reference.path)) {
    return "path";
  }
  if (reference.fragment === undefined) {
    return undefined;
  }

  const source = read(root, reference.path);
  if (source.includes(reference.fragment)) {
    return undefined;
  }
  if (
    reference.fragment.endsWith(" has no axe violations") &&
    source.includes("has no axe violations")
  ) {
    return undefined;
  }
  return "fragment";
}

export function generateLedgerMarkdown(root = ROOT): string {
  const nucleusRows = deriveNucleusReceiptRows(root);
  const rows = deriveRows(root, nucleusRows);
  const roster = deriveLiveRoster(root);
  const publicCount = roster.length;
  const portableCount = roster.filter((component) => component.portable).length;
  return renderLedger({ rows, nucleusRows, publicCount, portableCount });
}

export function validateLedgerText(markdown: string, root = ROOT): void {
  const errors: Array<string> = [];
  let expectedRows: Array<ComponentRow>;
  let expectedNucleusRows: Array<NucleusReceiptRow>;
  try {
    expectedRows = deriveRows(root);
    expectedNucleusRows = deriveNucleusReceiptRows(root);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : String(error), { cause: error });
  }

  let actualRows: Array<ComponentRow>;
  try {
    actualRows = parseComponentRows(markdown);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : String(error), { cause: error });
  }

  const expectedNames = expectedRows.map((row) => row.Component);
  const actualNames = actualRows.map((row) => row.Component);
  const expectedSet = new Set(expectedNames);
  const actualSet = new Set(actualNames);
  const duplicates = actualNames.filter((name, index) => actualNames.indexOf(name) !== index);
  const missing = expectedNames.filter((name) => !actualSet.has(name));
  const extra = actualNames.filter((name) => !expectedSet.has(name));
  if (duplicates.length > 0) {
    errors.push(`duplicate component rows: ${[...new Set(duplicates)].join(", ")}`);
  }
  if (missing.length > 0) {
    errors.push(`missing component rows: ${missing.join(", ")}`);
  }
  if (extra.length > 0) {
    errors.push(`extra component rows: ${extra.join(", ")}`);
  }

  const expectedByName = new Map(expectedRows.map((row) => [row.Component, row]));
  for (const row of actualRows) {
    for (const column of COMPONENT_COLUMNS.slice(1)) {
      try {
        statusOf(row[column]);
      } catch (error) {
        errors.push(
          `${row.Component}/${column}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      for (const reference of referencedPaths(row[column])) {
        const failure = evidenceReferenceExists(root, reference);
        if (failure === "path") {
          errors.push(`${row.Component}/${column}: unresolved evidence path ${reference.path}`);
        }
        if (failure === "fragment") {
          errors.push(
            `${row.Component}/${column}: unresolved evidence reference ${reference.path}#${reference.fragment}`,
          );
        }
      }
    }

    const expected = expectedByName.get(row.Component);
    if (expected !== undefined) {
      for (const column of COMPONENT_COLUMNS.slice(1)) {
        if (row[column] !== expected[column]) {
          errors.push(
            `${row.Component}/${column}: ledger cell differs from live evidence or contains an unresolved claim`,
          );
        }
      }
    }
  }

  try {
    const actualNucleusRows = parseTable(markdown, "## Nucleus fixed cohort execution ledger");
    const expectedHeader = NUCLEUS_COLUMNS.join("|");
    const actualHeader = actualNucleusRows[0];
    if (actualHeader === undefined || actualHeader.join("|") !== expectedHeader) {
      errors.push("Nucleus receipt ledger has unexpected columns");
    } else {
      const actualValues = actualNucleusRows.slice(1);
      const expectedValues = expectedNucleusRows.map((row) => nucleusRow(row));
      if (actualValues.length !== expectedValues.length) {
        errors.push(
          `Nucleus receipt ledger has ${actualValues.length} rows; expected ${expectedValues.length}`,
        );
      }
      for (
        let index = 0;
        index < Math.max(actualValues.length, expectedValues.length);
        index += 1
      ) {
        if (actualValues[index]?.join("|") !== expectedValues[index]?.join("|")) {
          errors.push(
            `Nucleus receipt ledger row ${index + 1} differs from the manifest or validated receipts`,
          );
        }
      }
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }

  try {
    const actualSummary = parseSummary(markdown);
    const expectedSummaryValues = expectedSummary(expectedRows);
    for (const [claim, expected] of expectedSummaryValues) {
      const actual = actualSummary.get(claim);
      if (actual === undefined) {
        errors.push(`missing summary row: ${claim}`);
        continue;
      }
      for (const status of EVIDENCE_STATUSES) {
        if ((actual[status] ?? 0) !== expected[status]) {
          errors.push(
            `summary drift for ${claim}/${status}: expected ${expected[status]}, found ${actual[status] ?? 0}`,
          );
        }
      }
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }

  const portableCount = deriveLiveRoster(root).filter((component) => component.portable).length;
  const requiredPhrases = [
    `${portableCount}/${portableCount} portable specimen routes construct headlessly`,
    "29 rendered components",
    "expected-without-",
    "Button-only",
    "non-activating windowed",
    "Svelte axe evidence does not transfer",
  ];
  for (const phrase of requiredPhrases) {
    if (!markdown.includes(phrase)) {
      errors.push(`missing limitations statement: ${phrase}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
}

function main(): void {
  const ledgerPath = path.join(ROOT, LEDGER_PATH);
  if (process.argv.includes("--write")) {
    fs.writeFileSync(ledgerPath, generateLedgerMarkdown(ROOT));
    console.log(`Wrote ${LEDGER_PATH}.`);
    return;
  }

  const committed = fs.readFileSync(ledgerPath, "utf8");
  validateLedgerText(committed, ROOT);
  const generated = generateLedgerMarkdown(ROOT);
  if (ledgerComparableText(generated) !== ledgerComparableText(committed)) {
    throw new Error(
      `${LEDGER_PATH} differs from live evidence. Reproduction ignores the evidence-derived Updated header; a cell change must match generateLedgerMarkdown.`,
    );
  }
  console.log(
    `Validated ${deriveLiveRoster(ROOT).length} component evidence rows in ${LEDGER_PATH}.`,
  );
}

if (import.meta.main) {
  main();
}
