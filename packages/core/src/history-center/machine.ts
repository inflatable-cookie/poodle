import type { TransitionResult } from "../machine";
import type {
  HistoryCenterOpenFork,
  HistoryContinuation,
  HistoryEntry,
  HistoryPathPage,
} from "./records";
import {
  historyCenterForkCount,
  historyCenterForksAt,
  historyCenterJoinPages,
  historyCenterVisibleRows,
} from "./rows";
import type { HistoryCenterRow, HistoryCenterRowId } from "./rows";

export type HistoryCenterState = "closed" | "open";

/**
 * Rejections the machine can display, structurally declared (R2 — no Longhorn
 * type reaches Poodle). The host's bridge maps protocol rejections onto these
 * five renderer-neutral meanings; the machine owns the display copy.
 *
 * The deletion refusals are deliberately three, not one: a stale revision, an
 * entry the authority protects, and a deletion the authority cannot offer at
 * all are different facts, and collapsing them onto `UnknownEntry` told an
 * operator their entry had vanished when it had not. Current-line and
 * pinned/checkpoint policy share `ProtectedEntry` — both are entry-level
 * protection, and Poodle has no business splitting the host's reason.
 */
export type HistoryCenterRejectionCode =
  | "AlreadyAtTarget"
  | "UnknownEntry"
  | "StaleHistory"
  | "ProtectedEntry"
  | "DeletionUnavailable";

export function historyCenterRejectionMessage(code: HistoryCenterRejectionCode): string {
  switch (code) {
    case "AlreadyAtTarget":
      return "Already at the requested target";
    case "UnknownEntry":
      return "Entry does not exist";
    case "StaleHistory":
      return "History changed; this entry was not deleted";
    case "ProtectedEntry":
      return "This history entry is protected";
    case "DeletionUnavailable":
      return "History deletion is unavailable";
  }
}

export interface HistoryCenterContext {
  /** Root path pages in fetch order (newest page first); null disables the list. */
  pages: Array<HistoryPathPage> | null;
  /** Open forks at root entries, keyed by anchor entry id; null when none is open. */
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null;
  /** Currently focused visible row identity; null when nothing is focused. */
  focusRow: HistoryCenterRowId | null;
  /** Currently displayed rejection message; null when none. */
  rejection: string | null;
}

export type HistoryCenterEvent =
  | { type: "TOGGLE" }
  | { type: "OPEN" }
  | { type: "CLOSE" }
  | { type: "FOCUS_MOVE"; direction: "next" | "prev" | "first" | "last" }
  | { type: "ACTIVATE_ROW"; row?: HistoryCenterRowId }
  | { type: "DISCLOSE"; entryId: string }
  | { type: "CONTINUATIONS_LOADED"; entryId: string; continuations: Array<HistoryContinuation> }
  | { type: "PICK_CONTINUATION"; entryId: string }
  | { type: "CONFIRM"; anchorEntryId: string }
  | { type: "DELETE_CONTINUATION"; entryId: string }
  | { type: "RUN_LOADED"; fromEntryId: string; pages: Array<HistoryPathPage> }
  | { type: "RENAME"; branchId: string; name: string }
  | { type: "SHOW_REJECTION"; code: HistoryCenterRejectionCode }
  | { type: "DISMISS_REJECTION" }
  /**
   * The host supplied new root pages. Carries nothing and changes nothing on
   * its own — its only job is to let the standing stale-level reconcile run
   * (g13-034 R2), which needs a transition to ride and a pages prop change
   * dispatches none. Without it the reconcile was correct code that never
   * fired: a level went stale, rendered `not-yet-loaded`, and sat there until
   * the operator closed and reopened the popover.
   *
   * Idempotent by construction. The reconcile drops a stale level's data once
   * and then has no shown fork to find, so repeat sends emit nothing. A host
   * that rebuilds its pages array every render costs one no-op transition, not
   * a loop — the adapter reference-diffs before sending anyway.
   */
  | { type: "PAGES_CHANGED" };

export type HistoryCenterEffect =
  | { type: "emitOpenChange"; open: boolean }
  | { type: "focusRow"; row: HistoryCenterRowId }
  | { type: "emitNavigateEntry"; branchId: string | null; entryId: string }
  | { type: "emitRenameBranch"; branchId: string; name: string }
  | { type: "loadContinuations"; entryId: string }
  | { type: "loadContinuationRun"; fromEntryId: string }
  | { type: "checkoutContinuation"; entryId: string }
  | { type: "deleteContinuation"; entryId: string };

export type HistoryCenterResult = TransitionResult<
  HistoryCenterState,
  HistoryCenterContext,
  HistoryCenterEffect
>;

export function historyCenterDefaultContext(
  overrides: Partial<HistoryCenterContext> = {},
): HistoryCenterContext {
  return {
    pages: null,
    open: null,
    focusRow: null,
    rejection: null,
    ...overrides,
  };
}

function stay(state: HistoryCenterState, context: HistoryCenterContext): HistoryCenterResult {
  return { state, context, effects: [] };
}

function openResult(context: HistoryCenterContext): HistoryCenterResult {
  return {
    state: "open",
    context,
    effects: [{ type: "emitOpenChange", open: true }],
  };
}

function closeResult(context: HistoryCenterContext): HistoryCenterResult {
  // R5: nothing is cached across a close/reopen — the disclosure tree and the
  // loaded pages it holds are dropped with the popover.
  return {
    state: "closed",
    context: { ...context, open: null, focusRow: null },
    effects: [{ type: "emitOpenChange", open: false }],
  };
}

// ── Row identity and focus ─────────────────────────────────────────────

function rowIdOf(row: HistoryCenterRow): HistoryCenterRowId {
  return row.kind === "entry"
    ? { kind: "entry", entryId: row.entry.id }
    : { kind: row.kind, entryId: row.anchorEntryId };
}

function indexOfRow(rows: ReadonlyArray<HistoryCenterRow>, id: HistoryCenterRowId | null): number {
  if (id === null) {
    return -1;
  }
  return rows.findIndex((row) => {
    const candidate = rowIdOf(row);
    return candidate.kind === id.kind && candidate.entryId === id.entryId;
  });
}

/**
 * Keep focus on the same row identity after a disclosure toggle. If the
 * focused row vanished (its level closed), fall back to the toggled anchor's
 * entry row, then the first row — never a stale identity into a list that
 * changed shape (R1: identity, not index).
 */
function clampFocus(
  context: HistoryCenterContext,
  anchorEntryId: string | null,
): HistoryCenterContext {
  const rows = historyCenterVisibleRows(context.pages, context.open);
  if (rows.length === 0) {
    return { ...context, focusRow: null };
  }
  if (context.focusRow !== null && indexOfRow(rows, context.focusRow) !== -1) {
    return context;
  }
  if (anchorEntryId !== null) {
    const anchor = rows.findIndex((row) => row.kind === "entry" && row.entry.id === anchorEntryId);
    const anchorRow = anchor !== -1 ? rows[anchor] : undefined;
    if (anchorRow) {
      return { ...context, focusRow: rowIdOf(anchorRow) };
    }
  }
  const first = rows[0];
  return { ...context, focusRow: first ? rowIdOf(first) : null };
}

function moveFocus(
  context: HistoryCenterContext,
  direction: "next" | "prev" | "first" | "last",
): HistoryCenterResult {
  const rows = historyCenterVisibleRows(context.pages, context.open);
  if (rows.length === 0) {
    return stay("open", context);
  }

  const current = indexOfRow(rows, context.focusRow);
  let next: number;
  if (current === -1) {
    // No focus yet (or the focused row is gone): land on a boundary.
    next = direction === "prev" || direction === "last" ? rows.length - 1 : 0;
  } else if (direction === "first") {
    next = 0;
  } else if (direction === "last") {
    next = rows.length - 1;
  } else if (direction === "next") {
    next = (current + 1) % rows.length;
  } else {
    next = (current - 1 + rows.length) % rows.length;
  }

  const focused = rows[next];
  if (!focused) {
    return stay("open", context);
  }
  const row = rowIdOf(focused);
  return {
    state: "open",
    context: { ...context, focusRow: row },
    effects: [{ type: "focusRow", row }],
  };
}

function activateRow(
  context: HistoryCenterContext,
  rowId: HistoryCenterRowId | null,
): HistoryCenterResult {
  if (rowId === null) {
    return stay("open", context);
  }
  const rows = historyCenterVisibleRows(context.pages, context.open);
  const index = indexOfRow(rows, rowId);
  const row = index === -1 ? undefined : rows[index];
  if (row === undefined) {
    return stay("open", context);
  }

  // Sync focus to the activated row; only entry rows navigate.
  if (row.kind === "entry") {
    return {
      state: "open",
      context: { ...context, focusRow: rowId },
      effects: [{ type: "emitNavigateEntry", branchId: row.branchId, entryId: row.entry.id }],
    };
  }
  return { state: "open", context: { ...context, focusRow: rowId }, effects: [] };
}

// ── Disclosure tree helpers ────────────────────────────────────────────

function anchorEntryRow(
  rows: ReadonlyArray<HistoryCenterRow>,
  entryId: string,
): Extract<HistoryCenterRow, { kind: "entry" }> | null {
  const row = rows.find(
    (candidate) => candidate.kind === "entry" && candidate.entry.id === entryId,
  );
  return row !== undefined && row.kind === "entry" ? row : null;
}

function runContains(pages: ReadonlyArray<HistoryPathPage>, entryId: string): boolean {
  return pages.some((page) => page.entries.some((entry) => entry.id === entryId));
}

/** The level whose run contains the entry, deepest first; null when none does. */
function containingLevel(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  entryId: string,
): HistoryCenterOpenFork | null {
  if (open === null) {
    return null;
  }
  for (const level of open.values()) {
    const inner = containingLevel(level.inner, entryId);
    if (inner !== null) {
      return inner;
    }
    if (runContains(level.runPages, entryId)) {
      return level;
    }
  }
  return null;
}

/** The level anchored at the entry, at any depth; null when none. */
function findLevel(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  entryId: string,
): HistoryCenterOpenFork | null {
  if (open === null) {
    return null;
  }
  const own = open.get(entryId);
  if (own !== undefined) {
    return own;
  }
  for (const level of open.values()) {
    const found = findLevel(level.inner, entryId);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

/** Remove the level anchored at the entry, dropping its whole subtree (R5). */
function withoutLevel(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  entryId: string,
): ReadonlyMap<string, HistoryCenterOpenFork> | null {
  if (open === null) {
    return null;
  }
  if (open.has(entryId)) {
    const next = new Map(open);
    next.delete(entryId);
    return next.size === 0 ? null : next;
  }
  let changed = false;
  const next = new Map<string, HistoryCenterOpenFork>();
  for (const [id, level] of open) {
    const inner = withoutLevel(level.inner, entryId);
    next.set(id, inner === level.inner ? level : { ...level, inner });
    changed ||= inner !== level.inner;
  }
  return changed ? next : open;
}

/**
 * Add a level to the tree: under the level whose run contains the entry
 * (inner), or at the root when `container` is null. The container is always
 * found — DISCLOSE only fires when the anchor's entry row is visible, which
 * means its containing run is loaded.
 */
function withAddedLevel(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  container: HistoryCenterOpenFork | null,
  level: HistoryCenterOpenFork,
): ReadonlyMap<string, HistoryCenterOpenFork> {
  if (container === null) {
    const next = new Map(open ?? []);
    next.set(level.anchorEntryId, level);
    return next;
  }
  // The container level must already be in the tree; rebuild it with the new
  // inner level. Unreachable when DISCLOSE's visibility guard held.
  const base = new Map(open ?? []);
  for (const [id, candidate] of base) {
    if (candidate === container) {
      base.set(id, { ...candidate, inner: withAddedLevel(candidate.inner, null, level) });
      return base;
    }
    base.set(id, replaceContainer(candidate, container, level));
  }
  return base;
}

function replaceContainer(
  level: HistoryCenterOpenFork,
  container: HistoryCenterOpenFork,
  added: HistoryCenterOpenFork,
): HistoryCenterOpenFork {
  if (level === container) {
    return { ...level, inner: withAddedLevel(level.inner, null, added) };
  }
  if (level.inner === null) {
    return level;
  }
  const inner = new Map(level.inner);
  let changed = false;
  for (const [id, candidate] of inner) {
    const replaced = replaceContainer(candidate, container, added);
    if (replaced !== candidate) {
      inner.set(id, replaced);
      changed = true;
    }
  }
  return changed ? { ...level, inner } : level;
}

/** The anchor's run context (display-ordered entries and its index there). */
function anchorRunContext(
  context: HistoryCenterContext,
  entryId: string,
): { entries: Array<HistoryEntry>; index: number } | null {
  const root = historyCenterJoinPages(context.pages ?? []);
  const rootIndex = root.findIndex((entry) => entry.id === entryId);
  if (rootIndex !== -1) {
    return { entries: root, index: rootIndex };
  }
  for (const level of walkLevels(context.open)) {
    const run = historyCenterJoinPages(level.runPages);
    const index = run.findIndex((entry) => entry.id === entryId);
    if (index !== -1) {
      return { entries: run, index };
    }
  }
  return null;
}

function* walkLevels(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
): Generator<HistoryCenterOpenFork> {
  if (open === null) {
    return;
  }
  for (const level of open.values()) {
    yield level;
    yield* walkLevels(level.inner);
  }
}

function disclose(context: HistoryCenterContext, entryId: string): HistoryCenterResult {
  const rows = historyCenterVisibleRows(context.pages, context.open);
  const anchor = anchorEntryRow(rows, entryId);
  if (anchor === null) {
    return stay("open", context);
  }

  // Toggle: a fork already open at this entry closes, dropping its subtree (R5).
  if (findLevel(context.open, entryId) !== null) {
    const open = withoutLevel(context.open, entryId);
    return {
      state: "open",
      context: clampFocus({ ...context, open }, entryId),
      effects: [],
    };
  }

  if (historyCenterForkCount(anchor.entry.continuationCount) < 1) {
    return stay("open", context);
  }

  const level: HistoryCenterOpenFork = {
    anchorEntryId: entryId,
    continuations: null,
    pick: null,
    chosen: null,
    runPages: [],
    inner: null,
  };
  const container = containingLevel(context.open, entryId);
  const open = withAddedLevel(context.open, container, level);
  return {
    state: "open",
    context: clampFocus({ ...context, open }, entryId),
    effects: [{ type: "loadContinuations", entryId }],
  };
}

function continuationsLoaded(
  context: HistoryCenterContext,
  entryId: string,
  continuations: Array<HistoryContinuation>,
): HistoryCenterResult {
  const level = findLevel(context.open, entryId);
  if (level === null) {
    // A response for an entry that is not open: stale, drop it.
    return stay("open", context);
  }

  let updated: HistoryCenterOpenFork = { ...level, continuations };
  let isTentative = false;
  const effects: Array<HistoryCenterEffect> = [];

  const runContext = anchorRunContext(context, entryId);
  if (runContext !== null) {
    const anchor = runContext.entries[runContext.index];
    if (anchor) {
      const forkCount = historyCenterForkCount(anchor.continuationCount);
      if (forkCount === 1) {
        // Exactly one fork: no picker needed — choose it and request its run.
        const forks = historyCenterForksAt(continuations, runContext.entries, runContext.index);
        const chosen = forks[0];
        if (chosen) {
          updated = { ...updated, chosen };
          effects.push({ type: "loadContinuationRun", fromEntryId: chosen.entryId });
        }
      } else if (forkCount > 1) {
        // R3: more than one fork — select the current one (preferred; first in
        // supplied order when none is preferred) and show its run. The select
        // previews; checkout is CONFIRM's job (R2).
        const forks = historyCenterForksAt(continuations, runContext.entries, runContext.index);
        const initial = forks.find((fork) => fork.preferred) ?? forks[0] ?? null;
        if (initial !== null) {
          updated = withPick(updated, initial);
          isTentative = true;
          effects.push({ type: "loadContinuationRun", fromEntryId: initial.entryId });
        }
      }
    }
  }

  const replaced = replaceLevel(context.open, updated);
  const open = isTentative ? retainPickPath(replaced, entryId).open : replaced;
  return {
    state: "open",
    context: clampFocus({ ...context, open }, entryId),
    effects,
  };
}

function replaceLevel(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  updated: HistoryCenterOpenFork,
): ReadonlyMap<string, HistoryCenterOpenFork> | null {
  if (open === null) {
    return null;
  }
  const own = open.get(updated.anchorEntryId);
  if (own !== undefined) {
    const next = new Map(open);
    next.set(updated.anchorEntryId, updated);
    return next;
  }
  let changed = false;
  const next = new Map<string, HistoryCenterOpenFork>();
  for (const [id, level] of open) {
    const inner = replaceLevel(level.inner, updated);
    next.set(id, inner === level.inner ? level : { ...level, inner });
    changed ||= inner !== level.inner;
  }
  return changed ? next : open;
}

interface PickPath {
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null;
  containsPick: boolean;
}

/** Keep the active pick and any selections needed to show its anchor. */
function retainPickPath(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  anchorEntryId: string,
): PickPath {
  if (open === null) {
    return { open, containsPick: false };
  }
  let containsPick = false;
  let changed = false;
  const next = new Map<string, HistoryCenterOpenFork>();
  for (const [id, level] of open) {
    const inner = retainPickPath(level.inner, anchorEntryId);
    const onPath = id === anchorEntryId || inner.containsPick;
    containsPick ||= onPath;
    if (!onPath && level.pick !== null) {
      next.set(id, { ...level, pick: null, runPages: [], inner: null });
      changed = true;
    } else {
      next.set(id, inner.open === level.inner ? level : { ...level, inner: inner.open });
      changed ||= inner.open !== level.inner;
    }
  }
  return { open: changed ? next : open, containsPick };
}

/** A different selection replaces the run and its disclosures. */
function withPick(level: HistoryCenterOpenFork, pick: HistoryContinuation): HistoryCenterOpenFork {
  const shown = level.pick ?? level.chosen;
  return shown?.entryId === pick.entryId
    ? { ...level, pick }
    : { ...level, pick, runPages: [], inner: null };
}

function pickContinuation(context: HistoryCenterContext, entryId: string): HistoryCenterResult {
  // The tentative pick lands on the level whose picker offers this fork.
  let picked: HistoryCenterOpenFork | null = null;
  let match: HistoryContinuation | null = null;
  for (const level of walkLevels(context.open)) {
    if (level.continuations === null) {
      continue;
    }
    const runContext = anchorRunContext(context, level.anchorEntryId);
    if (runContext === null) {
      continue;
    }
    const anchor = runContext.entries[runContext.index];
    if (!anchor || historyCenterForkCount(anchor.continuationCount) <= 1) {
      continue;
    }
    const forks = historyCenterForksAt(level.continuations, runContext.entries, runContext.index);
    const candidate = forks.find((fork) => fork.entryId === entryId);
    if (candidate !== undefined) {
      picked = level;
      match = candidate;
      break;
    }
  }
  if (picked === null || match === null) {
    return stay("open", context);
  }

  // R2: the entries below the select follow the pick. When the loaded run
  // belongs to another fork, drop it and load the picked fork's run; the
  // pick itself commits nothing and emits no host operation — checkout is
  // CONFIRM's job.
  const previous = picked.pick ?? picked.chosen;
  const switching = previous === null || previous.entryId !== match.entryId;
  const updated = withPick(picked, match);
  const { open } = retainPickPath(replaceLevel(context.open, updated), picked.anchorEntryId);
  return {
    state: "open",
    context: clampFocus({ ...context, open }, null),
    effects: switching ? [{ type: "loadContinuationRun", fromEntryId: match.entryId }] : [],
  };
}

function confirm(context: HistoryCenterContext, anchorEntryId: string): HistoryCenterResult {
  const level = findLevel(context.open, anchorEntryId);
  const shown = level?.pick ?? level?.chosen ?? null;
  if (shown === null) {
    return stay("open", context);
  }

  // R2: checkout makes the selected fork primary. Poodle does not build the
  // new root — it emits the command and renders whatever root pages the host
  // supplies afterwards. The fork is becoming the root, so the open level no
  // longer describes anything: clear the disclosure state for the anchor.
  const open = withoutLevel(context.open, anchorEntryId);
  return {
    state: "open",
    context: clampFocus({ ...context, open }, anchorEntryId),
    effects: [{ type: "checkoutContinuation", entryId: shown.entryId }],
  };
}

/**
 * b033 (R4): delete is a host command for the selected fork — the fork the
 * level's picker shows, exactly as checkout would commit. Poodle deletes
 * nothing itself and does not guess at the resulting history: the effect
 * leaves, the host runs the operation and supplies new pages. No
 * confirmation inside Poodle — that is the host's call. The fork must be
 * offered by an open level's picker (the auto-chosen single fork included);
 * unknown forks are inert.
 */
function deleteContinuation(context: HistoryCenterContext, entryId: string): HistoryCenterResult {
  for (const level of walkLevels(context.open)) {
    if (level.continuations === null) {
      continue;
    }
    const runContext = anchorRunContext(context, level.anchorEntryId);
    if (runContext === null) {
      continue;
    }
    const forks = historyCenterForksAt(level.continuations, runContext.entries, runContext.index);
    if (forks.some((fork) => fork.entryId === entryId)) {
      // The level's cached data describes a fork that is about to stop
      // existing, so it is invalidated here rather than by the stale rule.
      // Staleness is "the shown fork's run is now on the spine", and a deleted
      // fork never reaches the spine — its entries simply vanish. Left alone,
      // the cached run keeps rendering indented under the anchor and clicking
      // it navigates to an entry the host has deleted ("Entry does not exist").
      //
      // Same shape as the stale reconcile: the anchor stays open (disclosure is
      // UI state, b028 R1), the loaded data goes, and the continuations are
      // re-requested so the picker re-reads without the deleted fork. Nested
      // anchors must be replaced where they already live — a root Map.set
      // leaves the stale inner level in place and adds a ghost root key.
      const invalidated: HistoryCenterOpenFork = {
        anchorEntryId: level.anchorEntryId,
        continuations: null,
        pick: null,
        chosen: null,
        runPages: [],
        inner: null,
      };
      const open = replaceLevel(context.open, invalidated);
      return {
        state: "open",
        context: { ...context, open },
        effects: [
          { type: "deleteContinuation", entryId },
          { type: "loadContinuations", entryId: level.anchorEntryId },
        ],
      };
    }
  }
  return stay("open", context);
}

function runLoaded(
  context: HistoryCenterContext,
  fromEntryId: string,
  pages: Array<HistoryPathPage>,
): HistoryCenterResult {
  let updated: HistoryCenterOpenFork | null = null;
  for (const level of walkLevels(context.open)) {
    // The run below the select follows the displayed fork — the pick, or the
    // auto-chosen single fork (R2, R3).
    const shown = level.pick ?? level.chosen;
    if (shown !== null && shown.entryId === fromEntryId) {
      // Pages arrive in fetch order; append so the join can reverse once.
      updated = { ...level, runPages: [...level.runPages, ...pages] };
      break;
    }
  }
  if (updated === null) {
    return stay("open", context);
  }
  const open = replaceLevel(context.open, updated);
  return {
    state: "open",
    context: clampFocus({ ...context, open }, null),
    effects: [],
  };
}

// ── Transitions ────────────────────────────────────────────────────────

/**
 * R2 (g13-034): reconcile open levels against the current root pages before
 * an open-state event runs. A level whose shown fork's first entry now sits
 * on the joined root pages is stale — the host navigated into the fork and
 * supplied root pages that already contain its run. The level drops its
 * loaded data (continuations, pick, chosen, run pages and the inner subtree:
 * they describe a run the host already made primary) but stays open at its
 * anchor — disclosure is UI state and persists (b028 R1); this is not a
 * close. The re-request rides the existing `loadContinuations` effect so the
 * picker re-reads its continuations and offers the line just left; until the
 * result lands the level renders the existing not-yet-loaded row. The check
 * is data-based and idempotent: once dropped, the level has no shown fork,
 * so a later transition emits nothing — exactly one re-request, never per
 * derivation.
 */
function reconcileStaleLevels(
  context: HistoryCenterContext,
): Pick<HistoryCenterResult, "context" | "effects"> {
  if (context.pages === null || context.pages.length === 0 || context.open === null) {
    return { context, effects: [] };
  }
  const rootIds = new Set(historyCenterJoinPages(context.pages).map((entry) => entry.id));
  const effects: Array<HistoryCenterEffect> = [];
  const open = dropStaleLevels(context.open, rootIds, effects);
  if (open === context.open) {
    return { context, effects: [] };
  }
  return { context: { ...context, open }, effects };
}

function dropStaleLevels(
  open: ReadonlyMap<string, HistoryCenterOpenFork> | null,
  rootIds: ReadonlySet<string>,
  effects: Array<HistoryCenterEffect>,
): ReadonlyMap<string, HistoryCenterOpenFork> | null {
  if (open === null) {
    return null;
  }
  let changed = false;
  const next = new Map<string, HistoryCenterOpenFork>();
  for (const [id, level] of open) {
    const shown = level.pick ?? level.chosen;
    if (shown !== null && rootIds.has(shown.entryId)) {
      // Stale: drop the level's loaded data and its subtree, keep the anchor
      // open, re-request the continuations. Same shape as a fresh disclosure
      // (R5) minus the anchor, so the level renders the not-yet-loaded row.
      next.set(id, {
        anchorEntryId: id,
        continuations: null,
        pick: null,
        chosen: null,
        runPages: [],
        inner: null,
      });
      effects.push({ type: "loadContinuations", entryId: id });
      changed = true;
    } else {
      const inner = dropStaleLevels(level.inner, rootIds, effects);
      next.set(id, inner === level.inner ? level : { ...level, inner });
      changed ||= inner !== level.inner;
    }
  }
  return changed ? next : open;
}

export function historyCenterTransition(
  state: HistoryCenterState,
  context: HistoryCenterContext,
  event: HistoryCenterEvent,
): HistoryCenterResult {
  // R2 (g13-034): reconcile before every open-state event except the two that
  // close the popover — CLOSE and a closing TOGGLE drop the whole tree anyway
  // and must not emit a re-request on the way out. The caller supplies the
  // current pages on every transition, so the pass sees the new root as soon
  // as the host has navigated; the event then runs against the reconciled
  // state.
  if (state === "open" && event.type !== "CLOSE" && event.type !== "TOGGLE") {
    const reconciled = reconcileStaleLevels(context);
    if (reconciled.context !== context || reconciled.effects.length > 0) {
      const next = dispatch(state, reconciled.context, event);
      return {
        state: next.state,
        context: next.context,
        effects: [...reconciled.effects, ...next.effects],
      };
    }
  }
  return dispatch(state, context, event);
}

function dispatch(
  state: HistoryCenterState,
  context: HistoryCenterContext,
  event: HistoryCenterEvent,
): HistoryCenterResult {
  switch (event.type) {
    case "PAGES_CHANGED":
      // Deliberately inert. The reconcile above this call is the whole point;
      // returning `context` unchanged keeps the adapter's state assignment a
      // no-op when nothing was stale.
      return { state, context, effects: [] };
    case "TOGGLE":
      return state === "closed" ? openResult(context) : closeResult(context);
    case "OPEN":
      return state === "closed" ? openResult(context) : stay(state, context);
    case "CLOSE":
      return state === "open" ? closeResult(context) : stay(state, context);
    case "FOCUS_MOVE":
      return state === "open" ? moveFocus(context, event.direction) : stay(state, context);
    case "ACTIVATE_ROW":
      return state === "open"
        ? activateRow(context, event.row ?? context.focusRow)
        : stay(state, context);
    case "DISCLOSE":
      return state === "open" ? disclose(context, event.entryId) : stay(state, context);
    case "CONTINUATIONS_LOADED":
      return state === "open"
        ? continuationsLoaded(context, event.entryId, event.continuations)
        : stay(state, context);
    case "PICK_CONTINUATION":
      return state === "open" ? pickContinuation(context, event.entryId) : stay(state, context);
    case "CONFIRM":
      return state === "open" ? confirm(context, event.anchorEntryId) : stay(state, context);
    case "DELETE_CONTINUATION":
      return state === "open" ? deleteContinuation(context, event.entryId) : stay(state, context);
    case "RUN_LOADED":
      return state === "open"
        ? runLoaded(context, event.fromEntryId, event.pages)
        : stay(state, context);
    case "RENAME":
      return {
        state,
        context,
        effects: [{ type: "emitRenameBranch", branchId: event.branchId, name: event.name }],
      };
    case "SHOW_REJECTION": {
      const message = historyCenterRejectionMessage(event.code);
      return message === context.rejection
        ? stay(state, context)
        : { state, context: { ...context, rejection: message }, effects: [] };
    }
    case "DISMISS_REJECTION":
      return context.rejection === null
        ? stay(state, context)
        : { state, context: { ...context, rejection: null }, effects: [] };
  }
}

/**
 * Map a row-list keydown to a machine event. Returns null for keys the
 * machine does not own (adapter lets them propagate).
 */
export function historyCenterKeydownEvent(key: string): HistoryCenterEvent | null {
  if (key === "ArrowDown") {
    return { type: "FOCUS_MOVE", direction: "next" };
  }

  if (key === "ArrowUp") {
    return { type: "FOCUS_MOVE", direction: "prev" };
  }

  if (key === "Home") {
    return { type: "FOCUS_MOVE", direction: "first" };
  }

  if (key === "End") {
    return { type: "FOCUS_MOVE", direction: "last" };
  }

  if (key === "Enter" || key === " ") {
    return { type: "ACTIVATE_ROW" };
  }

  return null;
}
