/**
 * HistoryCentre v3 (card g13-028) — flat visible-row derivation and behavior
 * machine over path pages and continuations.
 *
 * Contract: docs/contracts/components/history-center.md, "Behavior Machine".
 *
 * v3 replaces the v2 stitcher (historyCenterRows, historyCenterRowCount,
 * HistoryCenterRow, HistoryRowLane, HISTORY_TREE_DEPTH_CAP, HistoryBranch and
 * the `paths` context field — all deleted with this card) with a flat list
 * that owns forks on the entry (ruling R1). The derivation walks the open
 * forks and emits ONE flat array of rows, each with a `depth` number, the
 * entry it hangs off (`parentEntryId`) and the fork it belongs to (`forkId`)
 * as data — never as indentation. No renderer recurses; core knows the
 * topology, which is core's job. `flattenVisibleTreeRows` in `tree.ts` is the
 * in-repo precedent; `packages/render/src/tree.rs` the native one.
 *
 * The record types below are structural mirrors of the authority's shapes
 * (ruling R2): Poodle never imports a Longhorn type and no manifest gains one.
 * The three continuation operations — load the continuations at an anchor,
 * load a continuation run, checkout a continuation — arrive as caller-supplied
 * callbacks and leave as effects. Checkout is Poodle's own word: the host
 * maps the callback onto Longhorn's `preferContinuation`, which is exactly
 * the decoupling ruling R2 established (b028).
 *
 * Display order is core-owned and reversed exactly once (ruling R3): pages
 * arrive newest-first and display oldest-first, so a page at a higher offset
 * (older) renders before the first page — joining in fetch order puts history
 * backwards. Every level — the root and each nested run — reverses by the
 * same join. `continuations` is not reversed: it is stable graph order, a
 * picker, not a timeline.
 *
 * `forkCount = max(0, continuationCount - 1)` (ruling R4): continuationCount counts
 * every continuation including the run's own next row, so a run's last entry
 * carries 0 and one fork reads 2. The continuations page also returns the
 * child already on the list; the derivation filters it out by id and never
 * assumes its position.
 *
 * Core holds only what is open (ruling R5): the loaded continuations and the
 * loaded run belong to the currently open entries and are dropped on close —
 * nothing is cached across a close/reopen; pages are not cached and not
 * refreshed.
 *
 * Rename survives (ruling R6): `emitRenameBranch` stays a pass-through
 * client-side affordance (it enforces no protocol rule) surfaced in the opened
 * region.
 *
 * No clocks: `recordedAtMs` is modelled on the record types so the data can
 * arrive later, but nothing here invents timestamps and no clock is ever read.
 */

export type {
  HistoryCenterOpenFork,
  HistoryContinuation,
  HistoryEntry,
  HistoryEntryPosition,
  HistoryPathPage,
} from "./history-center/records";
export {
  historyCenterForkCount,
  historyCenterForksAt,
  historyCenterJoinPages,
  historyCenterVisibleRows,
} from "./history-center/rows";
export type { HistoryCenterRow, HistoryCenterRowId } from "./history-center/rows";
export {
  historyCenterDefaultContext,
  historyCenterKeydownEvent,
  historyCenterRejectionMessage,
  historyCenterTransition,
} from "./history-center/machine";
export type {
  HistoryCenterContext,
  HistoryCenterEffect,
  HistoryCenterEvent,
  HistoryCenterRejectionCode,
  HistoryCenterResult,
  HistoryCenterState,
} from "./history-center/machine";
