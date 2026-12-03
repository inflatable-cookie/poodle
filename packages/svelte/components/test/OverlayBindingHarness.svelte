<script lang="ts">
  import { untrack } from "svelte";
  import { createOverlayBinding, type OverlayBindingOptions } from "@inflatable-cookie/poodle-svelte";
  import OverlayBindingHarness from "./OverlayBindingHarness.svelte";

  interface Props extends Omit<OverlayBindingOptions, "open" | "onDismiss"> {
    name?: string;
    nested?: boolean;
    onDismiss?: OverlayBindingOptions["onDismiss"];
  }

  let { name = "Outer", nested = false, onDismiss, ...options }: Props = $props();
  let open = $state(false);
  const overlay = createOverlayBinding({
    ...untrack(() => options),
    get open() {
      return open;
    },
    onDismiss(reason) {
      onDismiss?.(reason);
      open = false;
    },
  });
</script>

<div {...overlay.root}>
  <button {...overlay.trigger} type="button" onclick={() => { open = !open; }}>{name}</button>
  {#if open}
    <div {...overlay.surface}>
      <button type="button" onclick={() => { open = false; }}>Close {name}</button>
      {#if nested}
        <OverlayBindingHarness name="Inner" />
      {/if}
    </div>
  {/if}
</div>
