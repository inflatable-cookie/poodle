<script lang="ts">
  import { moveActiveOption, popoverTransition, selectionTransition, type PopoverEvent, type PopoverState } from "@inflatable-cookie/poodle-core";
  import { createOverlayBinding } from "@inflatable-cookie/poodle-svelte";

  const options = [
    { value: "design", label: "Design", disabled: false },
    { value: "archive", label: "Archive", disabled: true },
    { value: "research", label: "Research", disabled: false },
  ];
  const context = { disabled: false, dismissOnOutsideInteract: true, initialFocus: "first-focusable" } as const;
  let popoverState = $state<PopoverState>("closed");
  let selected = $state.raw<readonly string[]>([]);
  let active = $state("design");
  let message = $state("");
  let surface = $state<HTMLElement>();
  const overlay = createOverlayBinding({
    get open() { return popoverState === "open"; },
    onDismiss: (reason) => transition({ type: reason === "escape" ? "ESCAPE" : "OUTSIDE_INTERACT" }),
    focusSurface: true,
    restoreFocus: true,
  });

  function transition(event: PopoverEvent) {
    const next = popoverTransition(popoverState, context, event);
    if (popoverState === "closed" && next.state === "open") active = "design";
    popoverState = next.state;
  }

  function toggle(option: typeof options[number]) {
    const next = selectionTransition(selected, { type: "TOGGLE", item: option.value, disabled: option.disabled }, { mode: "multiple" });
    if (next === selected) return;
    selected = next;
    message = `${option.label} ${selected.includes(option.value) ? "selected" : "removed"}. ${selected.length} filters selected.`;
  }

  function navigate(event: KeyboardEvent) {
    const movement = event.key === "ArrowDown" ? "next" : event.key === "ArrowUp" ? "previous" : event.key === "Home" ? "first" : event.key === "End" ? "last" : null;
    if (!movement) return;
    event.preventDefault();
    active = moveActiveOption(options, active, movement) ?? active;
    surface?.querySelector<HTMLElement>(`[data-value="${active}"]`)?.focus();
  }
</script>

<div {...overlay.root}>
  <button {...overlay.trigger} type="button" aria-haspopup="menu" onclick={() => transition({ type: "TOGGLE" })} onkeydown={(event) => { if (event.key === "ArrowDown") { event.preventDefault(); transition({ type: "OPEN" }); } }}>Filters</button>
  <span role="status" class="visually-hidden">{message}</span>
</div>
{#if popoverState === "open"}
  <div {...overlay.surface} bind:this={surface} class="facet-surface" role="menu" aria-label="Filters" onkeydown={navigate}>
    {#each options as option (option.value)}
      <button type="button" role="menuitemcheckbox" aria-checked={selected.includes(option.value)} disabled={option.disabled} tabindex={active === option.value ? 0 : -1} data-value={option.value} onfocus={() => { active = option.value; }} onclick={() => toggle(option)}>{option.label}</button>
    {/each}
  </div>
{/if}
<style>
  button { font: inherit; color: var(--poodle-color-text-primary); }
  [data-part="trigger"] { padding: var(--poodle-space-control-y) var(--poodle-space-control-x); border: var(--poodle-border-width-default) solid var(--poodle-color-border-default); border-radius: var(--poodle-radius-control); background: var(--poodle-color-background-surface); }
  .facet-surface[data-part="surface"] { z-index: var(--poodle-overlay-z-menu); display: grid; padding: var(--poodle-space-inline-xs); border: var(--poodle-border-width-default) solid var(--poodle-color-border-default); border-radius: var(--poodle-radius-surface); background: var(--poodle-recipe-popover-surface-fill, var(--poodle-color-background-elevated)); box-shadow: var(--poodle-recipe-popover-surface-shadow, var(--poodle-elevation-overlay)); }
  [role="menuitemcheckbox"] { text-align: left; padding: var(--poodle-space-control-y) var(--poodle-space-control-x); border: 0; border-radius: var(--poodle-radius-control); background: transparent; }
  [role="menuitemcheckbox"][aria-checked="true"]::before { content: "✓ "; }
  [role="menuitemcheckbox"]:focus-visible { outline: var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing); }
  [role="menuitemcheckbox"]:disabled { color: var(--poodle-color-text-secondary); }
  .visually-hidden { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
