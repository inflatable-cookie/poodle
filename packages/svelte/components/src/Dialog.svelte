<script module lang="ts">
  let nextDialogId = 0;
</script>

<script lang="ts">
  import "@inflatable-cookie/poodle-core/styles/dialog.css";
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
  import { portal } from "./portal";
  import { default as IconButton } from "./IconButton.svelte";
  import { getUiPresentation, resolveSemanticControlSize } from "./presentation";

  import type { ControlDensity, ControlSize, SemanticControlSizeRole } from "./types";

  interface Props {
    open?: boolean | null | undefined;
    defaultOpen?: boolean;
    title?: string | null;
    description?: string | null;
    role?: "dialog" | "alertdialog";
    dismissOnEscape?: boolean;
    dismissOnBackdrop?: boolean;
    dismissOnOutsideInteract?: boolean;
    ariaLabel?: string | null;
    contentClassName?: string;
    contentStyle?: string;
    overlayClassName?: string;
    overlayStyle?: string;
    showCloseButton?: boolean;
    closeLabel?: string;
    width?: "sm" | "md" | "lg" | "xl" | "full";
    bare?: boolean;
    size?: ControlSize | null;
    closeButtonSize?: ControlSize | null;
    sizeRole?: SemanticControlSizeRole;
    density?: ControlDensity | null;
    initialFocus?: "auto" | "none" | string;
    onOpenChange?: ((open: boolean) => void) | undefined;
    onRequestClose?: (() => void) | undefined;
    kind?: "dialog" | "alertdialog" | undefined;
    children?: Snippet<[]>;
    header?: Snippet<[]>;
    footer?: Snippet<[]>;
    actions?: Snippet<[]>;
  }

  let {
    open = $bindable<boolean | null | undefined>(undefined),
    defaultOpen = false,
    title = null,
    description = null,
    role = "dialog",
    dismissOnEscape = true,
    dismissOnBackdrop = true,
    dismissOnOutsideInteract = false,
    ariaLabel = null,
    contentClassName = "",
    contentStyle = "",
    overlayClassName = "",
    overlayStyle = "",
    showCloseButton = false,
    closeLabel = "Close dialog",
    width = "md",
    bare = false,
    size = null,
    closeButtonSize = null,
    sizeRole = "control",
    density = null,
    initialFocus = "auto",
    onOpenChange = undefined,
    onRequestClose = undefined,
    kind = undefined,
    children,
    header,
    footer,
    actions,
  }: Props = $props();

  const uiPresentation = getUiPresentation();

  // The backdrop action runs before surface children can focus themselves.
  function portalParent(node: HTMLElement) {
    return portal(node.parentElement!);
  }

  let surfaceElement = $state<HTMLDivElement | null>(null);
  let uncontrolledOpen = $state(false);
  let seededDefaultOpen = $state(false);
  // Not reactive: nothing renders from it, and `onDestroy` reads it.
  let lastFocusedElement: HTMLElement | null = null;
  let focusLayer: FocusLayer | null = null;
  let cancelPendingRestore: (() => void) | null = null;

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
  let previousOpen = $state(false);

  $effect(() => {
    if (!isOpen) {
      return;
    }
    return lockBodyScroll();
  });

  $effect.pre(() => {
    if (!seededDefaultOpen && open === undefined) {
      uncontrolledOpen = defaultOpen;
      seededDefaultOpen = true;
    }
  });

  const effectiveRole = $derived(kind ?? role);
  // A titled dialog takes its accessible name from the rendered title via
  // aria-labelledby; ariaLabel is the fallback only when there is no rendered
  // title. A custom `header` snippet or `bare` mode omits the built-in title
  // element, so there is nothing to point at — fall back to ariaLabel there too.
  const titleId = `poodle-dialog-title-${nextDialogId++}`;
  const labelledBy = $derived(!bare && !header && title ? titleId : undefined);
  const resolvedSize = $derived(size ?? resolveSemanticControlSize($uiPresentation.sizeScale, sizeRole));
  const resolvedCloseButtonSize = $derived(closeButtonSize ?? resolvedSize);
  const resolvedDensity = $derived(density ?? $uiPresentation.density);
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
      focusLayer = untrack(() => openFocusLayer(() => surfaceElement, () => true, () => isOpen, openingFocus));
      lastFocusedElement = focusLayer.returnTarget;
      tick().then(() => {
        // Already-focused guard (b1a4a5e7): never steal focus when something
        // inside the surface is already focused (e.g. TextInput `autofocus` or
        // a consumer effect). Runs before any initialFocus resolution.
        if (!surfaceElement || surfaceElement.contains(document.activeElement)) {
          return;
        }
        focusInitialElement();
      });
    }

    if (!isOpen && previousOpen) {
      restoreFocus();
    }

    previousOpen = isOpen;
  });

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
          // Write back through the binding before notifying, so a host that
          // vetoes inside `onOpenChange` sets the final value last and no
          // intermediate state is ever rendered.
          open = effect.open;
        }

        onOpenChange?.(effect.open);
      }
      // Focus save/restore and body scroll lock intents are executed by the
      // isOpen edge $effect above, which sees the actual open flip.
    }
  }

  function requestClose(): void {
    send({ type: "REQUEST_CLOSE" });
  }

  function trapFocus(event: KeyboardEvent): void {
    trapFocusKeydown(surfaceElement, event);
  }

  /**
   * Resolve where focus lands on the open edge, per the `initialFocus` prop.
   * The already-focused guard has already run (see the open-edge $effect), so
   * the active element is outside the surface here.
   *
   * - "none": focus nothing; the surface still traps focus.
   * - a CSS selector string: resolved within the surface; an unmatched
   *   selector falls back to "auto" behaviour rather than throwing.
   * - "auto" (default): first focusable in the content region
   *   (`.poodle-dialog__body`), skipping header chrome such as the close
   *   button; the surface itself when the body has no focusable element (and
   *   always in `bare` mode, where no body region exists).
   */
  function focusInitialElement(): void {
    const surface = surfaceElement;
    if (!surface || initialFocus === "none") {
      return;
    }

    if (initialFocus !== "auto") {
      const target = surface.querySelector<HTMLElement>(initialFocus);
      if (target) {
        target.focus();
        return;
      }
    }

    const autofocus = getFocusableElements(surface).find((element) => element.hasAttribute("autofocus"));
    if (autofocus) {
      autofocus.focus();
      return;
    }

    if (bare) {
      surface.focus();
      return;
    }

    const body = surface.querySelector<HTMLElement>(".poodle-dialog__body");
    const target = body ? (getFocusableElements(body)[0] ?? surface) : surface;
    target.focus();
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
  <div class="poodle-dialog" data-size={resolvedSize} data-density={resolvedDensity} data-width={width}>
    <button
      use:portalParent
      type="button"
      class={`poodle-dialog__backdrop ${overlayClassName}`}
      style={overlayStyle}
      aria-label="Dismiss dialog backdrop"
      onclick={() => send({ type: "BACKDROP_CLICK" })}
    ></button>
    <div
      bind:this={surfaceElement}
      class={`poodle-dialog__surface ${contentClassName}`}
      class:poodle-dialog__surface--bare={bare}
      style={contentStyle}
      role={effectiveRole}
      tabindex="-1"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : ariaLabel ?? undefined}
      aria-modal="true"
      onkeydown={trapFocus}
    >
      {#if bare}
        {#if showCloseButton}
          <div class="poodle-dialog__close poodle-dialog__close--overlay">
              <IconButton
                type="button"
                icon="x"
                ariaLabel={closeLabel}
                variant="ghost"
                sizeRole="chrome"
                size={resolvedCloseButtonSize}
                onClick={requestClose}
              />
            </div>
          {/if}
        {@render children?.()}
      {:else}
        {#if header || title || description || showCloseButton}
          <div class="poodle-dialog__header-row">
            {#if header}
              <div class="poodle-dialog__header">
                {@render header()}
              </div>
            {:else if title || description}
              <div class="poodle-dialog__header">
                {#if title}
                  <strong id={titleId} class="poodle-dialog__title">{title}</strong>
                {/if}

                {#if description}
                  <p>{description}</p>
                {/if}
              </div>
            {/if}

            {#if showCloseButton}
              <div class="poodle-dialog__close">
                <IconButton
                  type="button"
                  icon="x"
                  ariaLabel={closeLabel}
                  variant="ghost"
                  sizeRole="chrome"
                  size={resolvedCloseButtonSize}
                  onClick={requestClose}
                />
              </div>
            {/if}
          </div>
        {/if}

        <div class="poodle-dialog__body">
          {@render children?.()}
        </div>

        {#if footer}
          <div class="poodle-dialog__footer">
            {@render footer()}
          </div>
        {:else if actions}
          <div class="poodle-dialog__actions">
            {@render actions()}
          </div>
        {/if}
      {/if}
    </div>
  </div>
{/if}
