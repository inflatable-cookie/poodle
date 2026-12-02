// ── Record types (structural mirrors of the authority's shapes; R2) ─────

export type HistoryEntryPosition = "past" | "current" | "future";

export interface HistoryEntry {
  id: string;
  label: string;
  position: HistoryEntryPosition;
  /** Renders as a named pin. */
  checkpoint?: boolean;
  groupId?: string | null;
  /** Optional recorded-at timestamp supplied by the authority; never invented here. */
  recordedAtMs?: number;
  /**
   * How many entries continue from this one, the run's own next row included
   * (the authority's `ForkEntryRecord.continuation_count`). A fork count is
   * one less (R4); a run's last entry is always zero.
   */
  continuationCount: number;
}

/**
 * One bounded page of a path, newest first (the authority's
 * `ForkPathPageSnapshot`). `offset` counts from the newest entry, so the page
 * at a higher offset holds older entries (R3).
 */
export interface HistoryPathPage {
  /** Bounded records, newest first. */
  entries: Array<HistoryEntry>;
  /** Newest-first offset of this page. */
  offset: number;
  /**
   * How many entries continue from the root — the same fact as an entry's
   * `continuationCount`, one level above the first entry (R4). A root fork
   * count is one less. Carried on the record for the host and the renderer;
   * the derivation emits no root-level row for it.
   */
  precedingContinuationCount: number;
  /** Whether newer records precede this page. */
  truncatedBefore: boolean;
  /** Whether older records follow this page. */
  truncatedAfter: boolean;
}

/**
 * One continuation at an anchor (the authority's `ForkContinuationRecord`):
 * the operator's fork. The continuations page returns every child of the
 * anchor, including the child already rendered on the list — the derivation
 * filters that one out by id and never assumes its position (R4).
 */
export interface HistoryContinuation {
  /** Stable identity of the continuing entry — the run's first entry. */
  entryId: string;
  /** Consumer-owned label. */
  label: string;
  /** Optional host-supplied recorded-at stamp; never invented here. */
  recordedAtMs?: number;
  /** Whether a redo from the anchor takes this continuation. */
  preferred: boolean;
  /** Entries in the run starting here, this one included. */
  entryCount: number;
  /** Branch a consumer lands on by taking this continuation. */
  branchId: string;
  /** That branch's optional name. */
  branchName: string | null;
}

/**
 * One level of the disclosure tree: a fork open at an entry. Levels nest
 * because forks fork (R1) — a fork open inside an open run is that level's
 * `inner` — and multiple entries can be open at any level, keyed by anchor
 * entry id. Core holds only what is open (R5): closing a level drops its
 * continuations, pick, chosen fork, run pages and everything inner.
 */
export interface HistoryCenterOpenFork {
  /** Entry the fork hangs off. */
  anchorEntryId: string;
  /**
   * Forks at the anchor in supplied order; null until loaded. The child
   * already on the list is filtered by the derivation, never here.
   */
  continuations: Array<HistoryContinuation> | null;
  /** The tentative pick, or an ancestor selection that keeps it visible. */
  pick: HistoryContinuation | null;
  /**
   * The chosen fork — the auto-chosen single fork (`forkCount === 1`), which
   * is also every run row's `forkId`. The multi-fork picker never commits a
   * `chosen`: checkout (CONFIRM) clears the level and the host supplies the
   * new root (R2).
   */
  chosen: HistoryContinuation | null;
  /** The chosen fork's run pages in fetch order (newest page first); empty until loaded. */
  runPages: Array<HistoryPathPage>;
  /** Forks open inside this run, keyed by anchor entry id; null when none. */
  inner: ReadonlyMap<string, HistoryCenterOpenFork> | null;
}
