<script lang="ts">
  import Dialog from "../src/Dialog.svelte";

  let {
    initialFocus = "auto",
    bare = false,
    wrapInDialogBody = false,
    title = "Settings",
    ariaLabel = null,
  }: {
    initialFocus?: "auto" | "none" | string;
    bare?: boolean;
    wrapInDialogBody?: boolean;
    title?: string | null;
    ariaLabel?: string | null;
  } = $props();
</script>

<Dialog open {title} {ariaLabel} showCloseButton {initialFocus} {bare}>
  {#if wrapInDialogBody}
    <div class="poodle-dialog__body">
      <input data-testid="first-field" type="text" />
      <button type="button" data-testid="in-body-button">In body</button>
    </div>
  {:else}
    <input data-testid="first-field" type="text" />
    <button type="button" data-testid="in-body-button">In body</button>
  {/if}
</Dialog>
