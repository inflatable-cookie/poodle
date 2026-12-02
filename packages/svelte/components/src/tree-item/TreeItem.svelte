<script lang="ts">
  import {
    type DragDropCommitResult,
    type DragSubject,
    type DragSession,
    type DragSourceRegistration,
    type DragTerminalOutcome,
    type DropEligibility,
    type DropIntent,
    type DropTargetRegistration,
  } from "@inflatable-cookie/poodle-core";
  import {
    treeAcceptedDropDepth,
    treeResolveOutlineDrop,
    readTreeDropMetrics,
    type TreeOutlineRow,
  } from "@inflatable-cookie/poodle-core/internal";
  import type { Snippet } from "svelte";

  import { useDragDrop } from "../drag-drop";
  import { tryDragDrop } from "../drag-drop-context";
  import type { TreeNode } from "../types";

  interface Props {
    node: TreeNode;
    nodes: TreeNode[];
    outlineRows: TreeOutlineRow[];
    depth: number;
    parent: string | null;
    branch: boolean;
    open: boolean;
    selected: boolean;
    muted: boolean;
    focused: boolean;
    reorderable: boolean;
    editing: boolean;
    row: Snippet;
    group?: Snippet;
    showGroup?: boolean;
    canDrop: (intent: DropIntent, subject: DragSubject) => boolean | DropEligibility;
    onDrop: (intent: DropIntent) => DragDropCommitResult | Promise<DragDropCommitResult>;
    onDragStart: (session: DragSession) => void;
    onDragEnd: (outcome: DragTerminalOutcome) => void;
    onClick: (event: MouseEvent) => void;
    onDblClick: (event: MouseEvent) => void;
    onContextMenu: (event: MouseEvent) => void;
    onKeyDown: (event: KeyboardEvent) => void;
  }

  let {
    node,
    nodes,
    outlineRows,
    depth,
    parent: _parent,
    branch,
    open,
    selected,
    muted,
    focused,
    reorderable,
    editing,
    row,
    group,
    showGroup = false,
    canDrop,
    onDrop,
    onDragStart,
    onDragEnd,
    onClick,
    onDblClick,
    onContextMenu,
    onKeyDown,
  }: Props = $props();

  const { dragSource, dropTarget } = useDragDrop();
  const controller = tryDragDrop()?.controller;
  const canDrag = $derived(reorderable && !node.isDisabled && !editing);
  let rowEl: HTMLElement | undefined;
  let itemEl: HTMLElement | undefined;

  function applyDropDepth(): void {
    if (!itemEl) return;
    const snap = controller?.getSnapshot();
    if (
      !snap ||
      snap.targetId !== node.value ||
      snap.targetPosture !== "accepted" ||
      !snap.session?.intent
    ) {
      itemEl.style.removeProperty("--poodle-tree-drop-depth");
      return;
    }
    const depth = treeAcceptedDropDepth(nodes, snap.session.intent);
    if (depth == null) itemEl.style.removeProperty("--poodle-tree-drop-depth");
    else itemEl.style.setProperty("--poodle-tree-drop-depth", String(depth));
  }

  $effect(() => {
    void itemEl;
    void rowEl;
    void nodes;
    if (!controller) return;
    applyDropDepth();
    return controller.subscribe(applyDropDepth);
  });

  const sourceRegistration = $derived<DragSourceRegistration>({
    sourceId: node.value,
    subject: { kind: "poodle.tree", id: node.value },
    allowedOperations: ["move"],
    label: node.label,
    disabled: !canDrag,
    handle: ".poodle-tree__row",
    onDragStart,
    onDragEnd,
  });

  const targetRegistration = $derived<DropTargetRegistration>({
    targetId: node.value,
    acceptedKinds: ["poodle.tree"],
    disabled: !canDrag,
    label: node.label,
    resolvePosition: (input) => {
      const rect = rowEl?.getBoundingClientRect() ?? input.rect;
      const metrics = rowEl ? readTreeDropMetrics(rowEl) : { indentPx: 16, gutterPx: 24 };
      const placement = treeResolveOutlineDrop({
        rows: outlineRows,
        from: input.subject.id,
        to: node.value,
        x: input.x,
        y: input.y,
        rect,
        ...metrics,
      });
      if (!placement) return null;
      return {
        position: placement.indicator,
        destination: { targetId: placement.to, position: placement.position },
      };
    },
    canDrop,
    onDrop,
  });
</script>

<div
  bind:this={itemEl}
  class="poodle-tree__item"
  role="treeitem"
  aria-label={node.label}
  data-value={node.value}
  data-branch={branch ? "true" : undefined}
  data-selected={selected ? "true" : undefined}
  data-muted={muted ? "true" : undefined}
  tabindex={focused ? 0 : -1}
  aria-level={depth + 1}
  aria-selected={selected}
  aria-expanded={branch ? open : undefined}
  aria-disabled={node.isDisabled ? "true" : undefined}
  onclick={onClick}
  ondblclick={onDblClick}
  oncontextmenu={onContextMenu}
  onkeydown={onKeyDown}
  use:dragSource={sourceRegistration}
  use:dropTarget={targetRegistration}
>
  <div class="poodle-tree__row" bind:this={rowEl}>
    {@render row()}
  </div>
  {#if showGroup && group}
    <div class="poodle-tree__group" role="group">
      {@render group()}
    </div>
  {/if}
</div>
