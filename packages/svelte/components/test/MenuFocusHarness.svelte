<script lang="ts">
  import type { MenuTriggerState } from "@inflatable-cookie/poodle-core/internal";

  import AlertDialog from "../src/AlertDialog.svelte";
  import IconButton from "../src/IconButton.svelte";
  import Menu from "../src/Menu.svelte";
  import type { MenuItem } from "../src/types";

  interface Props {
    interactive?: boolean;
    open?: boolean | null;
    refuseClose?: boolean;
    confirm?: boolean;
    /** Opens the dialog from a later task, as an async `onAction` would. */
    confirmDelay?: number;
    onAction?: (value: string) => void;
    onOpenChange?: (open: boolean) => void;
  }

  let {
    interactive = false,
    open = $bindable(null),
    refuseClose = false,
    confirm = false,
    confirmDelay = 0,
    onAction = undefined,
    onOpenChange = undefined,
  }: Props = $props();

  const items: MenuItem[] = [
    { value: "rename", label: "Rename" },
    { value: "delete", label: "Delete" },
    { value: "move", label: "Move", children: [{ value: "archive", label: "Archive" }] },
  ];

  let confirming = $state(false);

  function handleAction(value: string): void {
    if (confirm && confirmDelay > 0) setTimeout(() => (confirming = true), confirmDelay);
    else if (confirm) confirming = true;
    onAction?.(value);
  }

  function handleOpenChange(next: boolean): void {
    if (refuseClose && !next) open = true;
    onOpenChange?.(next);
  }
</script>

<AlertDialog open={confirming} title="Delete?" onOpenChange={(next) => (confirming = next)} />
{#if interactive}
  <Menu {items} bind:open onAction={handleAction} onOpenChange={handleOpenChange} triggerIsInteractive>
    {#snippet trigger(state: MenuTriggerState)}
      <IconButton icon="ellipsis" ariaLabel="Actions" expanded={state.expanded} hasPopup={state.hasPopup} />
    {/snippet}
  </Menu>
{:else}
  <Menu {items} bind:open onAction={handleAction} onOpenChange={handleOpenChange} triggerAriaLabel="Actions">
    {#snippet trigger()}Actions{/snippet}
  </Menu>
{/if}
<button type="button">Elsewhere</button>
