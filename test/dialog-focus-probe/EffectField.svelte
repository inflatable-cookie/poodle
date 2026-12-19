<script lang="ts">
  let el: HTMLInputElement;
  $effect(() => { el.focus(); el.setSelectionRange(1, 3); });
</script>
<input bind:this={el} aria-label="target" value="abcdef" onfocus={() => console.log("target focus")} onblur={() => console.log("target blur")} />
