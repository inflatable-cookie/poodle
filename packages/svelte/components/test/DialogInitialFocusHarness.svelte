<script lang="ts">
  import Dialog from "../src/Dialog.svelte";

  let {
    initialFocus = "auto",
    bare = false,
    title = "Settings",
    ariaLabel = null,
  }: {
    initialFocus?: "auto" | "none" | string;
    bare?: boolean;
    title?: string | null;
    ariaLabel?: string | null;
  } = $props();
</script>

<Dialog open {title} {ariaLabel} showCloseButton {initialFocus} {bare}>
  <input data-testid="first-field" type="text" />
  <button type="button" data-testid="in-body-button">In body</button>
</Dialog>
