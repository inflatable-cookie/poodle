<script lang="ts">
  import AlertDialog from "../../packages/svelte/components/src/AlertDialog.svelte";
  import IconButton from "../../packages/svelte/components/src/IconButton.svelte";
  import Menu from "../../packages/svelte/components/src/Menu.svelte";
  import type { MenuTriggerState } from "@inflatable-cookie/poodle-core/internal";
  import { items } from "./items";

  let {
    interactive,
    late,
    slow,
    mounted,
  }: { interactive: boolean; late: boolean; slow: boolean; mounted: boolean } = $props();

  // `late` is a controlled host that applies each change in a later update.
  // `slow` opens the dialog after async work, but still before that close.
  let hostOpen = $state(false);

  let confirming = $state(false);
  let opens = $state(0);

  function onAction(value: string): void {
    if (value === "delete") {
      if (slow) {
        setTimeout(() => (confirming = true), 100);
      } else {
        confirming = true;
      }
    }
  }

  function onOpenChange(open: boolean): void {
    if (late) {
      setTimeout(() => (hostOpen = open), open ? 0 : 300);
    }
    if (open) {
      opens += 1;
    }
  }
</script>

<AlertDialog open={confirming} title="Delete?" onOpenChange={(open) => (confirming = open)} />
{#if interactive}
  <Menu {items} {onAction} {onOpenChange} defaultOpen={mounted} bind:open={() => (late ? hostOpen : null), () => {}} triggerIsInteractive>
    {#snippet trigger(state: MenuTriggerState)}
      <IconButton icon="ellipsis" ariaLabel="Actions" expanded={state.expanded} hasPopup={state.hasPopup} />
    {/snippet}
  </Menu>
{:else}
  <Menu {items} {onAction} {onOpenChange} defaultOpen={mounted} bind:open={() => (late ? hostOpen : null), () => {}} triggerAriaLabel="Actions">
    {#snippet trigger()}Actions{/snippet}
  </Menu>
{/if}
<button type="button" style="margin-left: 320px">Elsewhere</button>
<output>{opens}</output>
