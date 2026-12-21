<script lang="ts">
  import { Eyebrow, Text } from "@inflatable-cookie/poodle-svelte";
  let {
    label,
    description,
    children,
  }: {
    label: string;
    description?: string;
    children?: import("svelte").Snippet;
  } = $props();
</script>

<div class="poodle-specimen-group">
  <Eyebrow>{label}</Eyebrow>
  {#if description}
    <Text tone="muted" size="sm" spacing="compact">{description}</Text>
  {/if}
  <div class="poodle-specimen-group__content">
    {@render children?.()}
  </div>
</div>

<style>
  .poodle-specimen-group {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .poodle-specimen-group:last-child {
    margin-bottom: 0;
  }

  .poodle-specimen-group__content {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
</style>
