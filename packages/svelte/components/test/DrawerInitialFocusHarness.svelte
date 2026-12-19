<script lang="ts">
  import Drawer from "../src/Drawer.svelte";

  interface Props {
    open?: boolean;
    modal?: boolean;
    content?: "controls" | "empty";
  }

  let { open = true, modal = true, content = "controls" }: Props = $props();
</script>

<Drawer {open} {modal} title="Settings">
  {#if content === "controls"}
    <button type="button" data-testid="first-control">First</button>
    <button type="button" data-testid="second-control">Second</button>
  {:else}
    <p>No focusable controls</p>
  {/if}
</Drawer>
