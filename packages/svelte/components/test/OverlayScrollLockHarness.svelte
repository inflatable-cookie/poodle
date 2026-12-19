<script lang="ts">
  import CommandPalette from "../src/CommandPalette.svelte";
  import Dialog from "../src/Dialog.svelte";
  import Drawer from "../src/Drawer.svelte";

  type OverlayKind = "Dialog" | "Drawer" | "CommandPalette";

  interface Props {
    first?: OverlayKind | null;
    firstOpen?: boolean;
    firstModal?: boolean;
    second?: OverlayKind | null;
    secondOpen?: boolean;
    secondModal?: boolean;
  }

  let {
    first = null,
    firstOpen = true,
    firstModal = true,
    second = null,
    secondOpen = true,
    secondModal = true,
  }: Props = $props();

  const items = [{ id: "save", title: "Save", group: "File" }];
</script>

{#if first === "Dialog"}
  <Dialog open={firstOpen} title="First">
    <button type="button">First inside</button>
  </Dialog>
{:else if first === "Drawer"}
  <Drawer open={firstOpen} modal={firstModal} title="First">
    <button type="button">First inside</button>
  </Drawer>
{:else if first === "CommandPalette"}
  <CommandPalette open={firstOpen} title="First" {items} />
{/if}

{#if second === "Dialog"}
  <Dialog open={secondOpen} title="Second">
    <button type="button">Second inside</button>
  </Dialog>
{:else if second === "Drawer"}
  <Drawer open={secondOpen} modal={secondModal} title="Second">
    <button type="button">Second inside</button>
  </Drawer>
{:else if second === "CommandPalette"}
  <CommandPalette open={secondOpen} title="Second" {items} />
{/if}
