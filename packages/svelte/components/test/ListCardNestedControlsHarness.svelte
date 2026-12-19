<script lang="ts">
  import ListCard from "../src/ListCard.svelte";
  import ListCardCounter from "../src/ListCardCounter.svelte";
  import type { MenuItem } from "../src/types";

  interface Props {
    interactive?: boolean;
    selectable?: boolean;
    contextMenuTrigger?: "context" | "leading";
    contextMenuItems?: MenuItem[] | null;
    onClick?: ((event: MouseEvent) => void) | null;
    onSelectedChange?: ((next: boolean) => void) | null;
    onNestedClick?: (name: string) => void;
  }

  let {
    interactive = false,
    selectable = false,
    contextMenuTrigger = "context",
    contextMenuItems = [{ value: "rename", label: "Rename" }],
    onClick = null,
    onSelectedChange = null,
    onNestedClick = undefined,
  }: Props = $props();
</script>

<ListCard
  title="Trashed clip"
  {interactive}
  {selectable}
  {contextMenuTrigger}
  {contextMenuItems}
  {onClick}
  {onSelectedChange}
>
  {#snippet leading()}
    <span>M</span>
  {/snippet}
  {#snippet footer()}
    <button type="button" data-testid="restore" onclick={() => onNestedClick?.("restore")}>
      Restore
    </button>
    <ListCardCounter icon="file-text" count={3} href="#notes" tooltip={null} />
    <input type="text" aria-label="Note" data-testid="note" />
    <input type="checkbox" aria-label="Flag" data-testid="flag" />
  {/snippet}
</ListCard>
