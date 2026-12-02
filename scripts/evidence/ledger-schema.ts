import { parseTable } from "./markdown";

export const COMPONENT_COLUMNS = [
  "Component",
  "Contract",
  "Svelte surface",
  "React surface",
  "Shared Rust surface",
  "GPUI construction",
  "GPUI mounted behaviour",
  "Web accessibility",
  "GPUI accessibility",
  "Web visual",
  "GPUI visual",
  "Known deltas",
] as const;

export const EVIDENCE_STATUSES = [
  "present",
  "focused",
  "mounted",
  "compared",
  "manual",
  "missing",
  "not-applicable",
  "deferred",
] as const;

type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];
type ComponentColumn = (typeof COMPONENT_COLUMNS)[number];
export type ComponentRow = Record<ComponentColumn, string>;

export const NUCLEUS_COLUMNS = [
  "Component",
  "Scenario",
  "Direct dependencies",
  "Expected mounted run",
  "M1 execution",
  "A1",
  "V1",
] as const;

export function cell(status: EvidenceStatus, evidence: string): string {
  return `${status} — ${evidence}`;
}

function isEvidenceStatus(value: string): value is EvidenceStatus {
  return (EVIDENCE_STATUSES as ReadonlyArray<string>).includes(value);
}

export function statusOf(value: string): EvidenceStatus {
  const match = value.match(/^([^\s]+)\s+—\s+/);
  const candidate = match?.[1];
  if (candidate === undefined || !isEvidenceStatus(candidate)) {
    throw new Error(`Unknown evidence status in cell: ${value}`);
  }
  return candidate;
}

export function parseComponentRows(markdown: string): Array<ComponentRow> {
  const rows = parseTable(markdown, "## Component evidence ledger");
  const header = rows[0];
  if (header === undefined) {
    throw new Error("The component evidence table is empty.");
  }
  if (header.join("|") !== COMPONENT_COLUMNS.join("|")) {
    throw new Error(`Unexpected component ledger columns: ${header.join(" | ")}.`);
  }

  return rows.slice(1).map((values): ComponentRow => {
    if (values.length !== COMPONENT_COLUMNS.length) {
      throw new Error(
        `Component ledger row has ${values.length} cells; expected ${COMPONENT_COLUMNS.length}.`,
      );
    }
    const [
      Component = "",
      Contract = "",
      SvelteSurface = "",
      ReactSurface = "",
      SharedRustSurface = "",
      GpuiConstruction = "",
      GpuiMountedBehaviour = "",
      WebAccessibility = "",
      GpuiAccessibility = "",
      WebVisual = "",
      GpuiVisual = "",
      KnownDeltas = "",
    ] = values;
    return {
      Component,
      Contract,
      "Svelte surface": SvelteSurface,
      "React surface": ReactSurface,
      "Shared Rust surface": SharedRustSurface,
      "GPUI construction": GpuiConstruction,
      "GPUI mounted behaviour": GpuiMountedBehaviour,
      "Web accessibility": WebAccessibility,
      "GPUI accessibility": GpuiAccessibility,
      "Web visual": WebVisual,
      "GPUI visual": GpuiVisual,
      "Known deltas": KnownDeltas,
    };
  });
}

export function parseSummary(markdown: string): Map<string, Record<string, number>> {
  const rows = parseTable(markdown, "## Summary");
  const header = rows[0];
  if (header === undefined) {
    throw new Error("The evidence summary is empty.");
  }
  const statuses: Array<EvidenceStatus> = [];
  for (const col of header.slice(1)) {
    if (!isEvidenceStatus(col)) {
      throw new Error(`Unexpected summary status column: ${col}.`);
    }
    statuses.push(col);
  }
  const summary = new Map<string, Record<string, number>>();

  for (const values of rows.slice(1)) {
    if (values.length !== header.length) {
      throw new Error(`Summary row has ${values.length} cells; expected ${header.length}.`);
    }
    const claim = values[0];
    if (claim === undefined) {
      continue;
    }
    const counts: Record<string, number> = {};
    statuses.forEach((status, index) => {
      const value = Number(values[index + 1]);
      if (!Number.isInteger(value) || value < 0) {
        throw new Error(`Invalid summary count for ${claim} / ${status}.`);
      }
      counts[status] = value;
    });
    summary.set(claim, counts);
  }

  return summary;
}

export function expectedSummary(rows: Array<ComponentRow>): Map<string, Record<string, number>> {
  const summary = new Map<string, Record<string, number>>();
  for (const column of COMPONENT_COLUMNS.slice(1)) {
    const counts: Record<string, number> = Object.fromEntries(
      EVIDENCE_STATUSES.map((status) => [status, 0]),
    );
    for (const row of rows) {
      const status = statusOf(row[column]);
      counts[status] = (counts[status] ?? 0) + 1;
    }
    summary.set(column, counts);
  }
  return summary;
}
