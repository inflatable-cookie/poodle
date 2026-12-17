<script lang="ts">
  import type { Snippet } from "svelte";
  import { formatBoundaryError } from "@inflatable-cookie/poodle-core/internal";

  import { default as EmptyState } from "./EmptyState.svelte";
  import { default as Button } from "./Button.svelte";

  interface Props {
    children: Snippet;
    title?: string;
    retryLabel?: string;
  }

  let {
    children,
    title = "Something went wrong",
    retryLabel = "Try again",
  }: Props = $props();

  let errorMessage = $state<string | null>(null);

  function handleError(error: unknown) {
    errorMessage = formatBoundaryError(error);
  }

  function reset() {
    errorMessage = null;
  }
</script>

{#if errorMessage !== null}
  <EmptyState {title} message={errorMessage}>
    {#snippet actions()}
      <Button variant="secondary" onclick={reset}>{retryLabel}</Button>
    {/snippet}
  </EmptyState>
{:else}
  <svelte:boundary onerror={handleError}>
    {@render children()}
  </svelte:boundary>
{/if}
