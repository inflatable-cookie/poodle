<script lang="ts">
  import AlertDialog from "../src/AlertDialog.svelte";
  let { onOpenChange, bound = false, getOpen }: { onOpenChange: (open: boolean) => void; bound?: boolean; getOpen?: (value: boolean) => void } = $props();
  let open = $state(false);
  let shown = $state(false);
  function confirm() { shown = false; if (!bound) open = false; }
  $effect(() => { getOpen?.(open); });
</script>
<button onclick={() => { open = true; shown = true; }}>Open</button>
{#if shown}
  {#if bound}
    <AlertDialog bind:open title="Delete" onConfirm={confirm} {onOpenChange} />
  {:else}
    <AlertDialog {open} title="Delete" onConfirm={confirm} {onOpenChange} />
  {/if}
{/if}
