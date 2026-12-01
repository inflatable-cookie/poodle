/**
 * Tree behavior machinery.
 * Contract: docs/contracts/components/tree.md (pending — see the g11.004
 * classification sweep), "Behavior Machine" section.
 *
 * Pure logic for the tree: visible-row flattening (drives keyboard order,
 * range selection, and virtualization), tri-state checkbox cascade,
 * keyboard-intent resolution, shift-range selection, sibling-reorder
 * targets, and virtual-scroll windowing. Rename drafts, drag DOM plumbing,
 * and focus calls stay adapter-side.
 */

import { dropCommitDestination } from "./drag-drop";
import type { DragDropCommitResult, DropEligibility, DropIntent } from "./drag-drop";

export interface TreeNodeLike {
  value: string;
  children?: Array<TreeNodeLike>;
  isBranch?: boolean;
  isDisabled?: boolean;
}

export interface TreeRow<T extends TreeNodeLike = TreeNodeLike> {
  node: T;
  depth: number;
  parent: string | null;
}

export function isTreeBranch(node: TreeNodeLike): boolean {
  return Boolean(node.isBranch) || (node.children?.length ?? 0) > 0;
}

/** Depth-first flatten of the rows currently visible given the expansion set. */
export function flattenVisibleTreeRows<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  expandedValues: ReadonlyArray<string>,
): Array<TreeRow<T>> {
  const rows: Array<TreeRow<T>> = [];

  const walk = (list: ReadonlyArray<T>, depth: number, parent: string | null): void => {
    for (const node of list) {
      rows.push({ node, depth, parent });

      if (isTreeBranch(node) && expandedValues.includes(node.value) && node.children?.length) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The caller supplies a homogeneous tree, but TreeNodeLike itself has a non-generic child type.
        walk(node.children as Array<T>, depth + 1, node.value);
      }
    }
  };

  walk(nodes, 0, null);

  return rows;
}

export function findTreeNode<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  value: string,
): T | null {
  for (const node of nodes) {
    if (node.value === value) {
      return node;
    }

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Preserve the caller's node type when searching descendants of a homogeneous tree.
    const found = node.children ? findTreeNode(node.children as Array<T>, value) : null;

    if (found) {
      return found;
    }
  }

  return null;
}

// ── Tri-state checkbox cascade ──

/** Checkable atoms under a node: itself when childless, else every leaf descendant. */
export function treeCheckableUnder(node: TreeNodeLike): Array<string> {
  if (!node.children?.length) {
    return [node.value];
  }

  return node.children.flatMap(treeCheckableUnder);
}

export type TreeCheckState = "checked" | "unchecked" | "mixed";

export function treeCheckState(
  node: TreeNodeLike,
  checkedValues: ReadonlyArray<string>,
): TreeCheckState {
  const leaves = treeCheckableUnder(node);
  const checked = leaves.filter((value) => checkedValues.includes(value)).length;

  return checked === 0 ? "unchecked" : checked === leaves.length ? "checked" : "mixed";
}

/** Cascade toggle: all-on clears the subtree, otherwise checks it fully. */
export function treeToggleCheck(
  node: TreeNodeLike,
  checkedValues: ReadonlyArray<string>,
): Array<string> {
  const leaves = treeCheckableUnder(node);
  const allOn = leaves.every((value) => checkedValues.includes(value));

  return allOn
    ? checkedValues.filter((value) => !leaves.includes(value))
    : [...new Set([...checkedValues, ...leaves])];
}

// ── Shift-range selection over the visible order ──

export function treeRangeSelection<T extends TreeNodeLike>(
  rows: ReadonlyArray<TreeRow<T>>,
  anchorValue: string | null,
  toValue: string,
): Array<string> | null {
  const order = rows.map((row) => row.node.value);
  const a = order.indexOf(anchorValue ?? toValue);
  const b = order.indexOf(toValue);

  if (a === -1 || b === -1) {
    return null;
  }

  const [lo, hi] = a <= b ? [a, b] : [b, a];

  return order
    .slice(lo, hi + 1)
    .filter((value) => !rows.find((row) => row.node.value === value)?.node.isDisabled);
}

// ── Sibling reorder target ──

export function treeSiblingReorderTarget<T extends TreeNodeLike>(
  siblings: ReadonlyArray<T>,
  value: string,
  direction: 1 | -1,
): { target: string; position: "before" | "after" } | null {
  const index = siblings.findIndex((node) => node.value === value);
  const nextIndex = index + direction;

  if (index < 0 || nextIndex < 0 || nextIndex >= siblings.length) {
    return null;
  }

  const target = siblings[nextIndex];

  if (target === undefined) {
    return null;
  }

  return { target: target.value, position: direction < 0 ? "before" : "after" };
}

// ── Keyboard intents ──

export type TreeKeyIntent =
  | { type: "focus"; value: string | null; extendSelection: boolean }
  | { type: "expand"; value: string }
  | { type: "collapse"; value: string }
  | { type: "focusParent"; parent: string | null }
  | { type: "moveSibling"; direction: 1 | -1 }
  | { type: "activate" }
  | { type: "toggleSelection" }
  | { type: "startRename" };

/**
 * Resolve a treeitem keydown to an intent the adapter executes. Mirrors the
 * pre-machine Svelte behavior exactly, including Alt+Arrow reorder and
 * Shift+Arrow range extension over enabled rows.
 */
export function treeKeydownIntent<T extends TreeNodeLike>(
  rows: ReadonlyArray<TreeRow<T>>,
  currentValue: string,
  key: string,
  modifiers: { altKey: boolean; shiftKey: boolean },
  options: { reorderable: boolean; expandedValues: ReadonlyArray<string> },
): TreeKeyIntent | null {
  const index = rows.findIndex((row) => row.node.value === currentValue);
  const row = rows[index];

  if (!row) {
    return null;
  }

  const node = row.node;

  switch (key) {
    case "ArrowDown": {
      if (modifiers.altKey && options.reorderable) {
        return { type: "moveSibling", direction: 1 };
      }

      const next = rows[index + 1];

      return {
        type: "focus",
        value: next?.node.value ?? null,
        extendSelection: modifiers.shiftKey && next !== undefined && !next.node.isDisabled,
      };
    }
    case "ArrowUp": {
      if (modifiers.altKey && options.reorderable) {
        return { type: "moveSibling", direction: -1 };
      }

      const prev = rows[index - 1];

      return {
        type: "focus",
        value: prev?.node.value ?? null,
        extendSelection: modifiers.shiftKey && prev !== undefined && !prev.node.isDisabled,
      };
    }
    case "ArrowRight": {
      if (!isTreeBranch(node)) {
        return null;
      }

      if (!options.expandedValues.includes(node.value)) {
        return { type: "expand", value: node.value };
      }

      return { type: "focus", value: rows[index + 1]?.node.value ?? null, extendSelection: false };
    }
    case "ArrowLeft": {
      if (isTreeBranch(node) && options.expandedValues.includes(node.value)) {
        return { type: "collapse", value: node.value };
      }

      return { type: "focusParent", parent: row.parent };
    }
    case "Home":
      return { type: "focus", value: rows[0]?.node.value ?? null, extendSelection: false };
    case "End":
      return { type: "focus", value: rows.at(-1)?.node.value ?? null, extendSelection: false };
    case "Enter":
      return node.isDisabled ? null : { type: "activate" };
    case " ":
      return node.isDisabled ? null : { type: "toggleSelection" };
    case "F2":
      return { type: "startRename" };
    default:
      return null;
  }
}

// ── Virtual-scroll windowing ──

export interface TreeVirtualWindow {
  startIndex: number;
  endIndex: number;
  offsetY: number;
  totalHeight: number;
}

export function treeVirtualWindow(
  rowCount: number,
  rowHeightPx: number,
  scrollTop: number,
  viewportHeightPx: number,
  overscan = 6,
  pinIndex: number | null = null,
): TreeVirtualWindow {
  const firstRow = Math.floor(scrollTop / rowHeightPx);
  const afterLastRow = Math.ceil((scrollTop + viewportHeightPx) / rowHeightPx);
  let endIndex = Math.max(0, Math.min(rowCount, afterLastRow + overscan));
  let startIndex = Math.min(endIndex, Math.max(0, firstRow - overscan));

  if (pinIndex !== null && pinIndex >= 0 && pinIndex < rowCount) {
    if (pinIndex < startIndex) {
      startIndex = pinIndex;
    }
    if (pinIndex >= endIndex) {
      endIndex = pinIndex + 1;
    }
  }

  return {
    startIndex,
    endIndex,
    offsetY: startIndex * rowHeightPx,
    totalHeight: rowCount * rowHeightPx,
  };
}

/** True when `descendant` is in the subtree of `ancestor` (not itself). */
export function treeSubtreeContains<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  ancestor: string,
  descendant: string,
): boolean {
  const node = findTreeNode(nodes, ancestor);
  if (!node || ancestor === descendant) {
    return false;
  }
  return findTreeNode(node.children ?? [], descendant) !== null;
}

/**
 * Whether a tree drop is eligible: not self, not missing, not into the source
 * subtree. Hosts still apply `reorder_nodes`; this is hover/drop-time rejection.
 */
export function treeCanAcceptDrop<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  from: string,
  to: string,
): boolean {
  if (from === to) {
    return false;
  }
  if (!findTreeNode(nodes, from) || !findTreeNode(nodes, to)) {
    return false;
  }
  return !treeSubtreeContains(nodes, from, to);
}

/** Hover and commit eligibility against the authoritative destination. */
export function treeDropEligibility<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  from: string,
  intent: DropIntent,
): DropEligibility {
  const dest = dropCommitDestination(intent);
  const destNode = findTreeNode(nodes, dest.targetId);
  if (!destNode) {
    return { accepted: false, reason: "missing" };
  }
  if (destNode.isDisabled) {
    return { accepted: false, reason: "disabled" };
  }
  if (!treeCanAcceptDrop(nodes, from, dest.targetId)) {
    return { accepted: false, reason: dest.targetId === from ? "self" : "subtree" };
  }
  return { accepted: true, intent };
}

/** Where `value` sits in the tree: its parent, sibling list, and index. */
export interface TreeLocation<T extends TreeNodeLike = TreeNodeLike> {
  parent: string | null;
  siblings: ReadonlyArray<T>;
  index: number;
}

export function treeLocate<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  value: string,
): TreeLocation<T> | null {
  const search = (siblings: ReadonlyArray<T>, parent: string | null): TreeLocation<T> | null => {
    const index = siblings.findIndex((node) => node.value === value);
    if (index >= 0) {
      return { parent, siblings, index };
    }
    for (const node of siblings) {
      if (!node.children?.length) {
        continue;
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Preserve the caller's node type in the returned sibling list.
      const found = search(node.children as Array<T>, node.value);
      if (found) {
        return found;
      }
    }
    return null;
  };
  return search(nodes, null);
}

export type TreeDropPosition = "before" | "after" | "inside";

export interface TreeReorderSubject {
  readonly sourceValue: string;
  readonly movingValues: ReadonlyArray<string>;
}

export interface TreeReorderCandidate {
  readonly subject: TreeReorderSubject;
  readonly intent: DropIntent;
}

export interface TreeReorderAuthority {
  projectMovingValues(
    sourceValue: string,
    selectedValues: ReadonlyArray<string>,
  ): ReadonlyArray<string>;
  canDrop(candidate: TreeReorderCandidate): DropEligibility;
  onDrop(candidate: TreeReorderCandidate): DragDropCommitResult | Promise<DragDropCommitResult>;
}

export type TreeReorderProps =
  | {
      reorderAuthority?: null;
      onReorder?: (from: string, to: string, position: TreeDropPosition) => void;
    }
  | { reorderAuthority: TreeReorderAuthority; onReorder?: never };

export function isTreeDropPosition(position: DropIntent["position"]): position is TreeDropPosition {
  return position === "before" || position === "after" || position === "inside";
}

/**
 * True when a projected moving set is non-empty, unique, contains the source,
 * and every value exists in the current tree. Invalid sets are refused, never
 * reduced to `[sourceValue]`.
 */
export function treeMovingValuesAreValid<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  sourceValue: string,
  movingValues: ReadonlyArray<string>,
): boolean {
  if (movingValues.length === 0) {
    return false;
  }
  const seen = new Set<string>();
  for (const value of movingValues) {
    if (seen.has(value)) {
      return false;
    }
    seen.add(value);
    if (findTreeNode(nodes, value) === null) {
      return false;
    }
  }
  return seen.has(sourceValue);
}

/** Latch a valid projected subject, or `null` when the projection is refused. */
export function treeLatchReorderSubject<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  sourceValue: string,
  movingValues: ReadonlyArray<string>,
): TreeReorderSubject | null {
  if (!treeMovingValuesAreValid(nodes, sourceValue, movingValues)) {
    return null;
  }
  return freezeReorderSubject({ sourceValue, movingValues });
}

function cloneReorderSubject(subject: TreeReorderSubject): TreeReorderSubject {
  return {
    sourceValue: subject.sourceValue,
    movingValues: [...subject.movingValues],
  };
}

function freezeReorderSubject(subject: TreeReorderSubject): TreeReorderSubject {
  return Object.freeze({
    sourceValue: subject.sourceValue,
    movingValues: Object.freeze([...subject.movingValues]),
  });
}

/** Detached copy so a host cannot alias controller-owned hover fields. */
function snapshotDropIntent(intent: DropIntent): DropIntent {
  const snapshot: DropIntent = {
    targetId: intent.targetId,
    position: intent.position,
    operation: intent.operation,
  };
  if (intent.destination) {
    snapshot.destination = {
      targetId: intent.destination.targetId,
      position: intent.destination.position,
    };
  }
  return snapshot;
}

/**
 * Generic Tree safety, then live host policy, then structural validation of
 * any rewritten destination. Hover target, indicator position, and operation
 * must match the hovered intent exactly; only `destination` may change.
 * Illegal hover-field edits are refused, not rewritten onto `destination`.
 * The host sees a detached subject and intent; post-policy checks and the
 * latched session keep the frozen copy.
 */
export function treeAuthorityDropEligibility<T extends TreeNodeLike>(
  nodes: ReadonlyArray<T>,
  subject: TreeReorderSubject | null,
  authority: TreeReorderAuthority | null | undefined,
  intent: DropIntent,
): DropEligibility {
  if (!subject || !authority) {
    return { accepted: false, reason: "unavailable" };
  }
  const latched = freezeReorderSubject(subject);
  const hovered = snapshotDropIntent(intent);
  for (const moving of latched.movingValues) {
    const safety = treeDropEligibility(nodes, moving, hovered);
    if (!safety.accepted) {
      return safety;
    }
  }
  const policy = authority.canDrop({
    subject: cloneReorderSubject(latched),
    intent: snapshotDropIntent(intent),
  });
  if (!policy.accepted) {
    return policy;
  }
  if (
    policy.intent.targetId !== hovered.targetId ||
    policy.intent.position !== hovered.position ||
    policy.intent.operation !== hovered.operation
  ) {
    return { accepted: false, reason: "unavailable" };
  }
  const destSource = dropCommitDestination(policy.intent);
  if (!isTreeDropPosition(destSource.position) || !isTreeDropPosition(hovered.position)) {
    return { accepted: false, reason: "unavailable" };
  }
  const dest = { targetId: destSource.targetId, position: destSource.position };
  const acceptedIntent: DropIntent = {
    targetId: hovered.targetId,
    position: hovered.position,
    operation: hovered.operation,
    destination: dest,
  };
  const destIntent: DropIntent = {
    targetId: dest.targetId,
    position: dest.position,
    operation: hovered.operation,
  };
  for (const moving of latched.movingValues) {
    const safety = treeDropEligibility(nodes, moving, destIntent);
    if (!safety.accepted) {
      return safety;
    }
  }
  return { accepted: true, intent: acceptedIntent };
}
