import type {
  HistoryCenterOpenFork,
  HistoryContinuation,
  HistoryEntry,
  HistoryPathPage,
} from "./records";

// ── Visible-row model (R1) ─────────────────────────────────────────────

/**
 * Stable identity of one visible row, used for roving focus. Keyed by kind
 * plus entry id, never by array position: a disclosure toggle changes the
 * list shape underneath an index, which is the bug v3 exists to avoid.
 */
export type HistoryCenterRowId =
  | { kind: "entry"; entryId: string }
  | { kind: "picker"; entryId: string }
  | { kind: "not-yet-loaded"; entryId: string };

/**
 * One row of the flat visible list. Every row carries `depth` (indentation
 * only), `parentEntryId` (the entry it hangs off; null at the root) and
 * `forkId` (the run's first entry — the fork it belongs to; null on the spine
 * and before a run is chosen) as identifiers, not as indentation (R1
 * condition: two forks at one entry are never confusable with a fork off a
 * fork, at any depth, with no cap).
 */
export type HistoryCenterRow =
  | {
      kind: "entry";
      entry: HistoryEntry;
      depth: number;
      parentEntryId: string | null;
      forkId: string | null;
      /** Branch this row's run lands on; null on the spine (the host knows its own branch). */
      branchId: string | null;
      /** Forks at this entry (continuationCount - 1, floored at 0; R4). */
      forkCount: number;
    }
  | {
      kind: "picker";
      /** Entry whose forks are offered. */
      anchorEntryId: string;
      depth: number;
      parentEntryId: string | null;
      forkId: string | null;
      /** Forks at the anchor, the child already on the list filtered out (R4). Empty while loading. */
      continuations: Array<HistoryContinuation>;
      /**
       * The select's value — the shown fork: the tentative pick (its first
       * entry id), else the auto-chosen single fork (b033 R3). Null only
       * while the level's continuations are still in flight. The picker
       * persists for as long as the level is open (R1), so the current
       * selection stays visible and reachable.
       */
      pickedEntryId: string | null;
      /**
       * The renderer disables the Select on this signal — it never infers it
       * from `continuations.length`. True when the level has exactly one
       * fork: there is nothing to choose between (b033 R3). The row still
       * carries the pencil, the opt-in delete and checkout.
       */
      disabled: boolean;
    }
  | {
      kind: "not-yet-loaded";
      /** Open entry whose run has not arrived — never an empty gap, never a dropped entry. */
      anchorEntryId: string;
      depth: number;
      parentEntryId: string | null;
      forkId: string | null;
      branchId: string | null;
    };

// ── Derivation helpers (R3, R4) ────────────────────────────────────────

/** Forks at an entry: one less than its continuation count, floored at 0 (R4). */
export function historyCenterForkCount(continuationCount: number): number {
  return continuationCount <= 1 ? 0 : continuationCount - 1;
}

/**
 * Join path pages — the root or a run — into display order (oldest entry
 * first). Pages arrive newest-first in fetch order and display oldest-first,
 * so the later-fetched (older) page renders before the first page (R3). This
 * is the only reversal and every level reverses by this same code. Overlapping
 * page seams dedupe by entry id; entries are immutable graph nodes, so an id
 * names exactly one entry.
 */
export function historyCenterJoinPages(pages: ReadonlyArray<HistoryPathPage>): Array<HistoryEntry> {
  const newestFirst: Array<HistoryEntry> = [];
  const seen = new Set<string>();
  for (const page of pages) {
    for (const entry of page.entries) {
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        newestFirst.push(entry);
      }
    }
  }
  newestFirst.reverse();
  return newestFirst;
}

/**
 * The forks at an anchor: the loaded continuations minus the child already on
 * the list (R4). That child is the anchor's successor in the run — filter by
 * id, never by array position. When the successor is not on a loaded page
 * (truncated paging), the preferred flag identifies the same record: the run
 * follows preferred children, so the child already on the list is the
 * preferred continuation.
 */
export function historyCenterForksAt(
  continuations: Array<HistoryContinuation> | null,
  runEntries: ReadonlyArray<HistoryEntry>,
  anchorIndex: number,
): Array<HistoryContinuation> {
  if (continuations === null) {
    return [];
  }
  const successor = runEntries[anchorIndex + 1];
  const ownId = successor ? successor.id : null;
  return continuations.filter((continuation) =>
    ownId === null ? !continuation.preferred : continuation.entryId !== ownId,
  );
}

/**
 * The visible-row derivation (pure, exported): one flat array of rows in
 * display order over the root path pages plus the open forks. The renderer
 * receives a depth number and knows nothing about topology — core knows it,
 * which is core's job (R1).
 */
export function historyCenterVisibleRows(
  pages: ReadonlyArray<HistoryPathPage> | null,
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
): Array<HistoryCenterRow> {
  const rows: Array<HistoryCenterRow> = [];
  if (pages === null || pages.length === 0) {
    return rows;
  }
  const rootEntries = historyCenterJoinPages(pages);
  pushRun(rows, rootEntries, 0, null, null, null, open, rootEntries);
  return rows;
}

function pushRun(
  rows: Array<HistoryCenterRow>,
  entries: ReadonlyArray<HistoryEntry>,
  depth: number,
  parentOfFirst: string | null,
  forkId: string | null,
  branchId: string | null,
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  rootEntries: ReadonlyArray<HistoryEntry>,
): void {
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry) {
      continue;
    }
    const previous = entries[i - 1];
    rows.push({
      kind: "entry",
      entry,
      depth,
      parentEntryId: i === 0 ? parentOfFirst : (previous?.id ?? null),
      forkId,
      branchId,
      forkCount: historyCenterForkCount(entry.continuationCount),
    });

    const level = open?.get(entry.id);
    if (level !== undefined) {
      pushDisclosed(rows, level, entry, entries, i, depth, rootEntries);
    }
  }
}

function pushDisclosed(
  rows: Array<HistoryCenterRow>,
  level: HistoryCenterOpenFork,
  entry: HistoryEntry,
  runEntries: ReadonlyArray<HistoryEntry>,
  anchorIndex: number,
  depth: number,
  rootEntries: ReadonlyArray<HistoryEntry>,
): void {
  const childDepth = depth + 1;
  const forkCount = historyCenterForkCount(entry.continuationCount);
  // The run below the select follows the pick (R2): the displayed fork is the
  // tentative pick, falling back to the auto-chosen single fork.
  const shown = level.pick ?? level.chosen;
  // R2 (g13-034): a level is stale when its shown fork's first entry id sits
  // on the joined root pages — the host navigated into the fork and supplied
  // root pages that already contain the run. Staleness is a data fact, never
  // an array-identity fact: a host that rebuilds its pages array each render
  // cannot loop it. A stale level never splices its cached run — that would
  // duplicate spine entries — and renders the existing not-yet-loaded row
  // until the machine drops the level's data and re-requests its
  // continuations. Its picker renders empty, exactly as it will after the
  // drop, so the row set does not change shape at the reconcile boundary.
  const stale = shown !== null && rootEntries.some((rootEntry) => rootEntry.id === shown.entryId);

  if (forkCount >= 1) {
    // b033 (R3): the picker row serves every open level — the single fork
    // included. The renderer disables the Select on the row's `disabled`
    // signal (nothing to choose between); it never infers it from
    // `continuations.length`. The picker persists for as long as the level
    // is open, whatever `chosen` holds (R1) — a second fork is one
    // interaction away, never a close-and-reopen.
    rows.push({
      kind: "picker",
      anchorEntryId: entry.id,
      depth: childDepth,
      parentEntryId: entry.id,
      forkId: null,
      continuations: stale
        ? []
        : historyCenterForksAt(level.continuations, runEntries, anchorIndex),
      pickedEntryId: stale ? null : (level.pick?.entryId ?? level.chosen?.entryId ?? null),
      disabled: forkCount <= 1,
    });
  }

  if (stale) {
    rows.push({
      kind: "not-yet-loaded",
      anchorEntryId: entry.id,
      depth: childDepth,
      parentEntryId: entry.id,
      forkId: shown.entryId,
      branchId: shown.branchId,
    });
    return;
  }

  if (shown === null) {
    if (forkCount <= 1) {
      // Single fork (or its continuations still in flight): the run is what
      // will show, so mark it not-yet-loaded rather than leaving a gap.
      rows.push({
        kind: "not-yet-loaded",
        anchorEntryId: entry.id,
        depth: childDepth,
        parentEntryId: entry.id,
        forkId: null,
        branchId: null,
      });
    }
    return;
  }

  if (level.runPages.length === 0) {
    rows.push({
      kind: "not-yet-loaded",
      anchorEntryId: entry.id,
      depth: childDepth,
      parentEntryId: entry.id,
      forkId: shown.entryId,
      branchId: shown.branchId,
    });
    return;
  }

  pushRun(
    rows,
    historyCenterJoinPages(level.runPages),
    childDepth,
    entry.id,
    shown.entryId,
    shown.branchId,
    level.inner,
    rootEntries,
  );
}
