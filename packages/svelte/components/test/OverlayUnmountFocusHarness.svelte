<script lang="ts">
  import AlertDialog from "../src/AlertDialog.svelte";
  import Dialog from "../src/Dialog.svelte";
  import EffectField from "../../../../test/dialog-focus-probe/EffectField.svelte";
  import Drawer from "../src/Drawer.svelte";

  interface Props {
    kind?: "Dialog" | "AlertDialog" | "Drawer";
    shown?: boolean;
    open?: boolean;
    modal?: boolean;
    /** A second overlay, mounted independently of the first. */
    second?: "Dialog" | "Drawer" | null;
    selfFocus?: boolean;
    secondInitialFocus?: "auto" | "none";
  }

  let {
    kind = "Dialog",
    shown = false,
    open = true,
    modal = true,
    second = null,
    secondInitialFocus = "auto",
    selfFocus = false,
  }: Props = $props();
</script>

<button type="button">Trigger</button>
<button type="button">Elsewhere</button>

{#if shown}
  {#if kind === "Dialog"}
    <Dialog {open} title="First"><button type="button">Inside</button></Dialog>
  {:else if kind === "AlertDialog"}
    <AlertDialog {open} title="First" />
  {:else}
    <Drawer {open} {modal} title="First"><button type="button">Inside</button>{#if selfFocus}<EffectField />{/if}</Drawer>
  {/if}
{/if}

{#if second === "Dialog"}
  <Dialog open title="Second" initialFocus={secondInitialFocus}>
    <button type="button">Second inside</button>{#if selfFocus}<EffectField />{/if}
  </Dialog>
{:else if second === "Drawer"}
  <Drawer open title="Second"><button type="button">Second inside</button>{#if selfFocus}<EffectField />{/if}</Drawer>
{/if}
