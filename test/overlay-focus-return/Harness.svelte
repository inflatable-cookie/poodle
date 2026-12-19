<script lang="ts">
  import Menu from "../../packages/svelte/components/src/Menu.svelte";
  import ContextMenu from "../../packages/svelte/components/src/ContextMenu.svelte";
  import ListCard from "../../packages/svelte/components/src/ListCard.svelte";
  import SplitButton from "../../packages/svelte/components/src/SplitButton.svelte";
  import Menubar from "../../packages/svelte/components/src/Menubar.svelte";
  import NavigationMenu from "../../packages/svelte/components/src/NavigationMenu.svelte";
  import Popover from "../../packages/svelte/components/src/Popover.svelte";
  import FilterBuilder from "../../packages/svelte/components/src/FilterBuilder.svelte";
  import OrderBy from "../../packages/svelte/components/src/OrderBy.svelte";
  import ModelPicker from "../../packages/svelte/components/src/ModelPicker.svelte";
  import ThemeSelect from "../../packages/svelte/components/src/ThemeSelect.svelte";
  import RefSelect from "../../packages/svelte/components/src/RefSelect.svelte";
  import Select from "../../packages/svelte/components/src/Select.svelte";
  import ColorPicker from "../../packages/svelte/components/src/ColorPicker.svelte";
  import DatePicker from "../../packages/svelte/components/src/DatePicker.svelte";
  import DateRangePicker from "../../packages/svelte/components/src/DateRangePicker.svelte";
  import DateTimePicker from "../../packages/svelte/components/src/DateTimePicker.svelte";
  import DateTimeRangePicker from "../../packages/svelte/components/src/DateTimeRangePicker.svelte";
  import DateTimeZonePicker from "../../packages/svelte/components/src/DateTimeZonePicker.svelte";
  import AlertDialog from "../../packages/svelte/components/src/AlertDialog.svelte";
  import { createOverlayBinding } from "../../packages/svelte/components/src/overlay-binding.svelte";
  import { items, options, refs, themes } from "./data";

  let { component }: { component: string } = $props();
  let open = $state(false);
  let dialog = $state(false);
  let appFocus = $state(false);
  const binding = createOverlayBinding({
    get open() { return open; },
    onDismiss: () => setOpen(false),
    focusSurface: true,
    restoreFocus: true,
  });

  function setOpen(next: boolean) {
    open = next;
  }

  function choose() {
    if (appFocus) {
      document.getElementById("elsewhere")?.focus();
    }
    setOpen(false);
  }

  function openDialog() {
    dialog = true;
    setTimeout(() => setOpen(false), 100);
  }

  function onAction(value: unknown) {
    if (value === "dialog") {
      openDialog();
    } else {
      choose();
    }
  }
</script>

<AlertDialog open={dialog} title="Confirm action" onOpenChange={(next) => (dialog = next)} />
{#if component === "Menu"}
  <Menu {items} {onAction}>
    {#snippet trigger()}Open{/snippet}
  </Menu>
{:else if component === "ContextMenu"}
  <ContextMenu items={items} onAction={onAction}>Open</ContextMenu>
{:else if component === "ListCard"}
  <ListCard title="Card" contextMenuTrigger="leading" contextMenuItems={items} onContextAction={onAction}>
    {#snippet leading()}Open{/snippet}
  </ListCard>
{:else if component === "SplitButton"}
  <SplitButton items={items} onAction={onAction}>Run</SplitButton>
{:else if component === "Menubar"}
  <Menubar items={[{ value: "menu", label: "Open", items }]} {onAction} />
{:else if component === "NavigationMenu"}
  <NavigationMenu items={options}><button type="button" onclick={() => onAction("dialog")}>Dialog</button></NavigationMenu>
{:else if component === "Popover"}
  <Popover {open} onOpenChange={setOpen}>
    {#snippet trigger()}Open{/snippet}
    <button type="button" onclick={choose}>Choose</button>
    <button type="button" onclick={openDialog}>Dialog</button>
  </Popover>
{:else if component === "Binding"}
  <div {...binding.root}>
    <button type="button" {...binding.trigger} onclick={() => setOpen(!open)}>Open</button>
    {#if open}
      <div {...binding.surface}>
        <button type="button" onclick={choose}>Choose</button>
        <button type="button" onclick={openDialog}>Dialog</button>
      </div>
    {/if}
  </div>
{:else if component === "FilterBuilder"}
  <FilterBuilder fields={[{ key: "name", label: "Name", kind: "text" }]} />
{:else if component === "OrderBy"}
  <OrderBy fields={options} />
{:else if component === "ModelPicker"}
  <ModelPicker models={options} />
{:else if component === "ThemeSelect"}
  <ThemeSelect themes={themes} />
{:else if component === "RefSelect"}
  <RefSelect refs={refs} />
{:else if component === "Select"}
  <Select native={false} options={options} />
{:else if component === "ColorPicker"}
  <ColorPicker value="#6366f1" />
{:else if component === "DatePicker"}
  <DatePicker defaultValue="2026-03-14" />
{:else if component === "DateRangePicker"}
  <DateRangePicker defaultValue={{ start: "2026-03-14", end: "2026-03-15" }} />
{:else if component === "DateTimePicker"}
  <DateTimePicker defaultValue={{ date: "2026-03-14", time: "12:00" }} />
{:else if component === "DateTimeRangePicker"}
  <DateTimeRangePicker defaultValue={{ start: { date: "2026-03-14", time: null }, end: { date: "2026-03-15", time: null } }} />
{:else if component === "DateTimeZonePicker"}
  <DateTimeZonePicker defaultValue={{ date: "2026-03-14", time: "12:00", timeZone: "UTC" }} />
{/if}
<button id="elsewhere" type="button">Elsewhere</button>
<label><input type="checkbox" bind:checked={appFocus} />Move focus in callback</label>
<div id="blank" style="position: fixed; bottom: 0; right: 0; width: 40px; height: 40px;"></div>
