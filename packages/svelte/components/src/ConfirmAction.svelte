<script lang="ts">
  import { type Snippet } from "svelte";

  import { default as AlertDialog } from "./AlertDialog.svelte";
  import { default as Button } from "./Button.svelte";
  import { getUiPresentation, resolveSemanticControlSize } from "./presentation";

  import type { AlertDialogTone, ControlDensity, ControlSize, SemanticControlSizeRole } from "./types";

  interface Props {
    title: string;
    description?: string | null;
    tone?: AlertDialogTone;
    triggerLabel?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm?: (() => void | Promise<void>) | null;
    onCancel?: (() => void) | null;
    size?: ControlSize | null;
    sizeRole?: SemanticControlSizeRole;
    density?: ControlDensity | null;
    trigger?: Snippet<[]>;
    children?: Snippet<[]>;
  }

  let {
    title,
    description = null,
    tone = "danger",
    triggerLabel = "Delete",
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    onConfirm = null,
    onCancel = null,
    size = null,
    sizeRole = "control",
    density = null,
    trigger,
    children,
  }: Props = $props();

  const uiPresentation = getUiPresentation();

  let open = $state(false);
  let keyboardFallbackTarget: HTMLElement | null = null;
  let keyboardFallbackKey: "Enter" | " " | null = null;

  const resolvedSize = $derived(size ?? resolveSemanticControlSize($uiPresentation.sizeScale, sizeRole));
  const resolvedDensity = $derived(density ?? $uiPresentation.density);
  const triggerTone = $derived(tone === "danger" ? "danger" as const : "default" as const);

  function handleTrigger(): void {
    open = true;
  }

  function handleTriggerKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== " ") return;

    // A held key must not activate again. Native controls still get the first
    // key press below, then their browser-generated click opens the dialog.
    if (event.repeat) {
      event.preventDefault();
      return;
    }

    const target = event.target;
    const control = target instanceof Element
      ? target.closest("button, input, select, textarea, summary, a[href]")
      : null;
    if (control && event.currentTarget instanceof HTMLElement && event.currentTarget.contains(control)) {
      if (control.matches(":disabled")) return;
      // Buttons and links already have keyboard activation. Space is not a
      // native link activation, so that case falls through to the fallback.
      if (!control.matches("a[href]") || event.key === "Enter") return;
    }

    event.preventDefault();
    keyboardFallbackTarget = target instanceof HTMLElement ? target : event.currentTarget as HTMLElement;
    keyboardFallbackKey = event.key;
  }

  function handleTriggerKeyup(event: KeyboardEvent): void {
    if (event.key !== keyboardFallbackKey) return;
    const target = keyboardFallbackTarget;
    keyboardFallbackTarget = null;
    keyboardFallbackKey = null;
    if (!target || !target.isConnected) return;

    // Dispatch the same click a native control would produce, after the key
    // is released. Opening on keyup keeps this key from activating dialog UI.
    target.click();
  }

  function handleTriggerFocusout(event: FocusEvent): void {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget instanceof HTMLElement && event.currentTarget.contains(nextTarget)) {
      return;
    }
    keyboardFallbackTarget = null;
    keyboardFallbackKey = null;
  }

  function handleCancel(): void {
    onCancel?.();
    open = false;
  }

  function handleOpenChange(nextOpen: boolean): void {
    open = nextOpen;
  }
</script>

{#if trigger}
  <span
    class="poodle-confirm-action__trigger"
    data-size={resolvedSize}
    data-density={resolvedDensity}
    role="presentation"
    onclick={handleTrigger}
    onkeydown={handleTriggerKeydown}
    onkeyup={handleTriggerKeyup}
    onfocusout={handleTriggerFocusout}
  >
    {@render trigger?.()}
  </span>
{:else}
  <Button variant="secondary" tone={triggerTone} size={resolvedSize} density={resolvedDensity} onClick={handleTrigger}>
    {triggerLabel}
  </Button>
{/if}

<AlertDialog
  {open}
  {title}
  {description}
  {tone}
  {confirmLabel}
  {cancelLabel}
  size={resolvedSize}
  density={resolvedDensity}
  {onConfirm}
  onCancel={handleCancel}
  onOpenChange={handleOpenChange}
>
  {@render children?.()}
</AlertDialog>
