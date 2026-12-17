<script lang="ts">
  import ListCard from "../../packages/svelte/components/src/ListCard.svelte";
  import Pill from "../../packages/svelte/components/src/Pill.svelte";

  let { cards } = $props<{
    cards: ReadonlyArray<{
      title: string;
      labels: ReadonlyArray<string>;
      layout?: "compact" | "stacked";
      href?: string;
    }>;
  }>();
</script>

{#each cards as { title, labels, layout, href } (title)}
  <ListCard {title} {layout} {href}>
    {#snippet leading()}PL{/snippet}
    {#snippet badges()}
      {#each labels as label (label)}
        <Pill>{label}</Pill>
      {/each}
    {/snippet}
  </ListCard>
{/each}
