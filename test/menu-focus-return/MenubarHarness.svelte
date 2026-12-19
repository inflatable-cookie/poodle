<script lang="ts">
  import Menubar from "../../packages/svelte/components/src/Menubar.svelte";
  import { menubarItems } from "./items";

  // `mounted` picks the prop that opens the bar before anything is pressed.
  let { mounted }: { mounted: string | null } = $props();

  let value = $state<string | null>(mounted === "value" ? "file" : null);
</script>

<Menubar
  items={menubarItems}
  {value}
  onValueChange={(next) => (value = mounted === "value" ? next : null)}
  defaultValue={mounted === "defaultValue" ? "file" : null}
/>
