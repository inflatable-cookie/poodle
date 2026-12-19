<script lang="ts">
  let { name, autofocus = false }: { name: string; autofocus?: boolean } = $props();

  let field = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    if (autofocus) field?.focus();
  });
</script>

<button type="button" bind:this={field}>{name} field</button>
