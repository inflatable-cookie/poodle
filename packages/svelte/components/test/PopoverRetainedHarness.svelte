<script lang="ts">
  import type { PopoverTriggerState } from "@inflatable-cookie/poodle-core/internal";

  import Popover from "../src/Popover.svelte";

  interface Props {
    open?: boolean | null;
    defaultOpen?: boolean;
    disabled?: boolean;
    triggerIsInteractive?: boolean;
    onOpenChange?: (open: boolean) => void;
  }

  let {
    open = null,
    defaultOpen = false,
    disabled = false,
    triggerIsInteractive = false,
    onOpenChange = undefined,
  }: Props = $props();
</script>

<div data-poodle-theme-root>
  {#if triggerIsInteractive}
    <Popover {open} {defaultOpen} {disabled} triggerIsInteractive {onOpenChange}>
      {#snippet trigger(state: PopoverTriggerState)}
        <button
          type="button"
          data-testid="inner-trigger"
          aria-expanded={state.expanded}
          aria-controls={state.controls ?? undefined}
          disabled={state.disabled}
        >
          Open
        </button>
      {/snippet}
      <button type="button" data-testid="surface-action">Surface action</button>
    </Popover>
  {:else}
    <Popover {open} {defaultOpen} {disabled}>
      {#snippet trigger()}
        Open
      {/snippet}
      <button type="button" data-testid="surface-action">Surface action</button>
    </Popover>
  {/if}
</div>
