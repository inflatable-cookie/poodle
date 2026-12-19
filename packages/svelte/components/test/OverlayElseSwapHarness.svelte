<script lang="ts">
  import Dialog from "../src/Dialog.svelte";
  let { step = 0 }: { step?: number } = $props();
</script>
<button>Trigger</button>
{#if step === 1}
  <Dialog open title="First"><button>First inside</button></Dialog>
{:else if step === 2}
  <Dialog open title="Second"><button>Second inside</button></Dialog>
{/if}
