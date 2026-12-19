<script module lang="ts">
  let nextDrawerId = 0;
</script>

<script lang="ts">
  import "@inflatable-cookie/poodle-core/styles/drawer.css";
  import {
    getFocusableElements,
    registerDismissLayer,
    trapFocusKeydown,
  } from "@inflatable-cookie/poodle-core";
  import {
    lockBodyScroll,
    modalTransition,
    openFocusLayer,
    queueFocusReturn,
    type FocusLayer,
    type ModalEvent,
  } from "@inflatable-cookie/poodle-core/internal";
  import { onDestroy, tick, untrack, type Snippet } from "svelte";
  import { fade } from "svelte/transition";
  import { getUiPresentation, resolveSemanticControlSize } from "./presentation";

  import type { ControlDensity, ControlSize, DrawerEdge, SemanticControlSizeRole } from "./types";

  interface Props {
    open?: boolean | null | undefined;
    defaultOpen?: boolean;
    edge?: DrawerEdge;
    modal?: boolean;
    title?: string | null;
    description?: string | null;
    dismissOnEscape?: boolean;
    dismissOnBackdrop?: boolean;
    dismissOnOutsideInteract?: boolean;
    ariaLabel?: string | null;
    size?: ControlSize | null;
    sizeRole?: SemanticControlSizeRole;
    density?: ControlDensity | null;
    onOpenChange?: ((open: boolean) => void) | undefined;
    onRequestClose?: (() => void) | undefined;
    children?: Snippet<[]>;
    actions?: Snippet<[]>;
  }

  let {
    open = $bindable<boolean | null | undefined>(undefined),
    defaultOpen = false,
    edge = "right",
    modal = true,
    title = null,
    description = null,
    dismissOnEscape = true,
    dismissOnBackdrop = true,
    dismissOnOutsideInteract = false,
    ariaLabel = null,
    size = null,
    sizeRole = "control",
    density = null,
    onOpenChange = undefined,
    onRequestClose = undefined,
    children,
    actions,
  }: Props = $props();

  const uiPresentation = getUiPresentation();
  const duration = 200;

  let surfaceElement = $state<HTMLDivElement | null>(null);
  let uncontrolledOpen = $state(false);
  let seededDefaultOpen = $state(false);
  // Not reactive: nothing renders from it, and `onDestroy` reads it.
  let lastFocusedElement: HTMLElement | null = null;
  let focusLayer: FocusLayer | null = null;
  let cancelPendingRestore: (() => void) | null = null;
  let previousOpen = $state(false);

  /**
   * Hand focus back after a close or an unmount while open. Forgetting the
   * target keeps a close followed by an unmount to one restore.
   */
  function restoreFocus(): void {
    focusLayer?.release();
    if (lastFocusedElement !== null) {
      cancelPendingRestore?.();
      cancelPendingRestore = queueFocusReturn(lastFocusedElement, surfaceElement, focusLayer);
      lastFocusedElement = null;
    }
  }

  $effect.pre(() => {
    if (!seededDefaultOpen && open === undefined) {
      uncontrolledOpen = defaultOpen;
      seededDefaultOpen = true;
    }
  });

  const resolvedSize = $derived(size ?? resolveSemanticControlSize($uiPresentation.sizeScale, sizeRole));
  const resolvedDensity = $derived(density ?? $uiPresentation.density);
  // Titled drawers take their accessible name from the rendered title via
  // aria-labelledby; ariaLabel is the fallback only when there is no title.
  const titleId = `poodle-drawer-title-${nextDrawerId++}`;
  const labelledBy = $derived(title ? titleId : undefined);
  const isControlled = $derived(open !== undefined);
  const isOpen = $derived(isControlled ? open === true : uncontrolledOpen);

  let openingFocus: Element | null = untrack(() => isOpen && typeof document !== "undefined" ? document.activeElement : null);
  let firstFocusCapture = true;
  $effect.pre(() => {
    if (isOpen && !previousOpen && !(firstFocusCapture && openingFocus)) {
      openingFocus = document.activeElement;
    }
    firstFocusCapture = false;
  });

  $effect(() => {
    if (isOpen && !previousOpen) {
      // A restore queued by the previous close must not land after a reopen.
      cancelPendingRestore?.();
      // Untracked: capturing the return target reads other overlays' state.
      focusLayer = untrack(() => openFocusLayer(() => surfaceElement, () => modal, () => isOpen, openingFocus));
      lastFocusedElement = focusLayer.returnTarget;
      tick().then(() => {
        if (!surfaceElement || surfaceElement.contains(document.activeElement)) {
          return;
        }
        const focusable = getFocusableElements(surfaceElement);
        (focusable[0] ?? surfaceElement).focus();
      });
    }

    if (!isOpen && previousOpen) {
      restoreFocus();
    }

    previousOpen = isOpen;
  });

  $effect(() => {
    if (!isOpen || !modal) {
      return;
    }
    return lockBodyScroll();
  });

  /** Custom Svelte transition: slides from the configured edge. */
  function slideEdge(node: HTMLElement) {
    const axis = edge === "left" || edge === "right" ? "X" : "Y";
    const sign = edge === "right" || edge === "bottom" ? 1 : -1;

    return {
      duration,
      css: (_t: number, u: number) => `transform: translate${axis}(${u * sign * 100}%)`,
    };
  }

  function send(event: ModalEvent): void {
    const result = modalTransition(
      isOpen ? "open" : "closed",
      { dismissOnEscape, dismissOnBackdrop },
      event,
    );

    for (const effect of result.effects) {
      if (effect.type === "emitRequestClose") {
        onRequestClose?.();
      } else if (effect.type === "emitOpenChange") {
        if (!isControlled) {
          uncontrolledOpen = effect.open;
        } else {
          // Write back through the binding before notifying, so `bind:open`
          // works as it does on every other bindable Poodle component. A host
          // that wants to refuse the close re-asserts the value inside
          // `onOpenChange`, which lands last and renders no intermediate
          // state — covered by DialogControlled.svelte.test.ts.
          open = effect.open;
        }

        onOpenChange?.(effect.open);
      }
      // Focus save/restore and scroll-lock intents run in the isOpen edge
      // effects above, which see the actual open flip.
    }
  }

  function requestClose(): void {
    send({ type: "REQUEST_CLOSE" });
  }

  function trapFocus(event: KeyboardEvent): void {
    if (!modal) {
      return;
    }

    trapFocusKeydown(surfaceElement, event);
  }

  $effect(() => {
    if (!isOpen) {
      return;
    }

    return registerDismissLayer({
      // The surface is the inside of the layer; the backdrop and the rest of
      // the page count as outside so the boolean stays meaningful for a
      // consumer that opts into outside dismissal. Defaults off: a modal that
      // vanishes on an outside click loses work (backdrop click stays the
      // modal's own dismissal path, guarded by `dismissOnBackdrop`).
      contains: (target) => surfaceElement?.contains(target) ?? false,
      dismissOnOutsideInteract,
      onDismiss: () => send({ type: "ESCAPE" }),
    });
  });

  onDestroy(() => {
    // Unmounting while open is a close. A restore already queued stays queued.
    restoreFocus();
  });
</script>

{#if isOpen}
  <div class="poodle-drawer" data-edge={edge} data-modal={modal} data-size={resolvedSize} data-density={resolvedDensity}>
    {#if modal}
      <button
        type="button"
        class="poodle-drawer__backdrop"
        aria-label="Dismiss drawer backdrop"
        transition:fade={{ duration }}
        onclick={() => send({ type: "BACKDROP_CLICK" })}
      ></button>
    {/if}

    <div
      bind:this={surfaceElement}
      class="poodle-drawer__surface"
      role="dialog"
      tabindex="-1"
      aria-modal={modal ? "true" : undefined}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : ariaLabel ?? undefined}
      transition:slideEdge
      onkeydown={trapFocus}
    >
      {#if title || description}
        <div class="poodle-drawer__header">
          {#if title}
            <strong id={titleId}>{title}</strong>
          {/if}

          {#if description}
            <p>{description}</p>
          {/if}
        </div>
      {/if}

      <div class="poodle-drawer__body">
        {@render children?.()}
      </div>

      {#if actions}
        <div class="poodle-drawer__actions">
          {@render actions()}
        </div>
      {/if}
    </div>
  </div>
{/if}

