<script lang="ts">
  import AlertDialog from "../../packages/svelte/components/src/AlertDialog.svelte";
  import ListCard from "../../packages/svelte/components/src/ListCard.svelte";
  import type { MenuItem } from "../../packages/svelte/components/src/types";

  const items: Array<MenuItem> = [
    { value: "disabled-first", label: "Disabled first", disabled: true },
    { value: "rename", label: "Rename" },
    { value: "delete", label: "Delete" },
  ];

  let confirming = $state(false);
</script>

<AlertDialog open={confirming} title="Delete?" onOpenChange={(open) => (confirming = open)} />
<ListCard
  title="Media clip"
  contextMenuTrigger="leading"
  contextMenuItems={items}
  contextMenuAriaLabel="Clip actions"
  onContextAction={(value) => {
    if (value === "delete") {
      confirming = true;
    }
  }}
>
  {#snippet leading()}
    <span>M</span>
  {/snippet}
</ListCard>
<button type="button" style="margin-left: 320px">Elsewhere</button>
