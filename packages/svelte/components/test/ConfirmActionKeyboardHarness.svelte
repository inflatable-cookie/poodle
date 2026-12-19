<script lang="ts">
  import { default as Button } from "../src/Button.svelte";
  import ConfirmAction from "../src/ConfirmAction.svelte";

  type TriggerKind = "native-button" | "poodle-button" | "link" | "focusable";

  let {
    kind = "native-button",
    disabled = false,
    onTrigger = () => {},
    onConfirm = () => {},
  } = $props<{
    kind?: TriggerKind;
    disabled?: boolean;
    onTrigger?: (event: MouseEvent) => void;
    onConfirm?: () => void;
  }>();
</script>

<ConfirmAction title="Delete?" {onConfirm}>
  {#snippet trigger()}
    {#if kind === "poodle-button"}
      <Button {disabled} onClick={onTrigger}>Trigger</Button>
    {:else if kind === "link"}
      <a href="#trigger" onclick={(event) => { event.preventDefault(); onTrigger(event); }}>Trigger</a>
    {:else if kind === "focusable"}
      <div role="button" tabindex="0" onclick={onTrigger}>Trigger</div>
    {:else}
      <button type="button" {disabled} onclick={onTrigger}>Trigger</button>
    {/if}
  {/snippet}
</ConfirmAction>
