<script lang="ts">
  import AlertDialog from "../src/AlertDialog.svelte";
  import ListCard from "../src/ListCard.svelte";
  import type { MenuItem } from "../src/types";

  interface Props {
    title?: string;
    interactive?: boolean;
    href?: string | null;
    contextMenuTrigger?: "context" | "leading";
    contextMenuItems?: MenuItem[] | null;
    contextMenuAriaLabel?: string | null;
    withLeading?: boolean;
    withActionChild?: boolean;
    showActionChild?: boolean;
    confirm?: boolean;
    onContextAction?: (value: string) => void;
  }

  let {
    title = "Media clip",
    interactive = false,
    href = null,
    contextMenuTrigger = "leading",
    contextMenuItems = [
      { value: "rename", label: "Rename" },
      { value: "delete", label: "Delete" },
    ],
    contextMenuAriaLabel = "Clip actions",
    withLeading = true,
    withActionChild = false,
    showActionChild = $bindable(true),
    confirm = false,
    onContextAction = undefined,
  }: Props = $props();

  let confirming = $state(false);

  function handleContextAction(value: string): void {
    if (confirm && value === "delete") {
      confirming = true;
    }
    onContextAction?.(value);
  }
</script>

<AlertDialog open={confirming} title="Delete?" onOpenChange={(next) => (confirming = next)} />
<button type="button">Elsewhere</button>
<ListCard
  {title}
  {interactive}
  {href}
  {contextMenuTrigger}
  {contextMenuItems}
  {contextMenuAriaLabel}
  onContextAction={handleContextAction}
>
  {#snippet leading()}
    {#if withLeading}
      <span>M</span>
    {/if}
  {/snippet}
  {#snippet actions()}
    {#if withActionChild && showActionChild}
      <button type="button" data-testid="card-action">Inspect</button>
    {/if}
  {/snippet}
</ListCard>
