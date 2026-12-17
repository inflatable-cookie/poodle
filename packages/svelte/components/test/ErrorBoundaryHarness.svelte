<script lang="ts">
  import ErrorBoundary from "../src/ErrorBoundary.svelte";
  import ErrorBoundaryBomb from "./ErrorBoundaryBomb.svelte";

  let { shouldThrow, title, retryLabel, error } = $props<{
    shouldThrow: boolean;
    title?: string;
    retryLabel?: string;
    error?: unknown;
  }>();
</script>

<ErrorBoundary {title} {retryLabel}>
  {#snippet children()}
    {#if shouldThrow}
      <ErrorBoundaryBomb {error} />
    {:else}
      <span class="harness-ok">ok</span>
    {/if}
  {/snippet}
</ErrorBoundary>
