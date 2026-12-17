<script module lang="ts">
  // Throws once per module load: the boundary re-creates the failed subtree
  // from scratch on reset, so a per-instance counter would throw again.
  let hasThrown = false;

  export function resetBomb(): void {
    hasThrown = false;
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";

  let { error = new Error("render exploded") } = $props<{ error?: unknown }>();

  if (!hasThrown) {
    hasThrown = true;
    throw untrack(() => error);
  }
</script>

<span class="harness-ok">ok</span>
