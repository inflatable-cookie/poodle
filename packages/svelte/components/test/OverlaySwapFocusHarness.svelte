<script lang="ts">
  import AlertDialog from "../src/AlertDialog.svelte";
  import Dialog from "../src/Dialog.svelte";
  import Drawer from "../src/Drawer.svelte";
  import Field from "./OverlaySwapFocusField.svelte";
  import type { Slot } from "./overlaySwapSlot";

  interface Props {
    a?: Slot | null;
    b?: Slot | null;
    c?: Slot | null;
  }

  let { a = null, b = null, c = null }: Props = $props();
</script>

{#snippet content(name: string, slot: Slot)}
  <button type="button">{name} inside</button>
  <Field {name} autofocus={slot.autofocus} />
{/snippet}

{#snippet overlay(name: string, slot: Slot | null)}
  {#if slot}
    {#if slot.kind === "Dialog"}
      <Dialog open={slot.open ?? true} title={name} initialFocus={slot.initialFocus ?? "auto"}>
        {@render content(name, slot)}
      </Dialog>
    {:else if slot.kind === "AlertDialog"}
      <AlertDialog open={slot.open ?? true} title={name} />
    {:else}
      <Drawer open={slot.open ?? true} modal={slot.modal ?? true} title={name}>
        {@render content(name, slot)}
      </Drawer>
    {/if}
  {/if}
{/snippet}

<button type="button">Trigger</button>
<button type="button">Elsewhere</button>

{@render overlay("A", a)}
{@render overlay("B", b)}
{@render overlay("C", c)}
