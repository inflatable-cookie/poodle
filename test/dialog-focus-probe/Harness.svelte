<script lang="ts">
import Dialog from "../../packages/svelte/components/src/Dialog.svelte";
import TextInput from "../../packages/svelte/components/src/TextInput.svelte";
import EffectField from "./EffectField.svelte";
let mode = $state("");
</script>
<button onclick={() => mode = "text"}>text</button><button onclick={() => mode = "plain"}>plain</button><button onclick={() => mode = "effect"}>effect</button>
{#if mode}<Dialog open title="Example" onOpenChange={(open) => { if (!open) mode = ""; }}><button>first</button>{#if mode === "text"}<TextInput autofocus ariaLabel="target" />{:else if mode === "plain"}<input autofocus aria-label="target" />{:else}<EffectField />{/if}</Dialog>{/if}
