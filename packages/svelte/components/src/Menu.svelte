<script lang="ts">
  import "@inflatable-cookie/poodle-core/styles/menu.css";
  import {
    layerContains,
    registerDismissLayer,
  } from "@inflatable-cookie/poodle-core";
  import {
    isFocusVacuum,
    menuTransition,
    resolveTriggerControl,
    setFocusSuccessor,
    type MenuEvent as MenuMachineEvent,
    type MenuTriggerState,
    type OverlaySurfaceGeometryChangeHandler,
  } from "@inflatable-cookie/poodle-core/internal";
  import { onDestroy, tick, untrack, type Snippet } from "svelte";

  import { getUiPresentation, resolveSemanticControlSize } from "./presentation";
  import MenuSurface from "./MenuSurface.svelte";

  import type {
    ControlDensity,
    ControlSize,
    MenuItem,
    OverlayPlacement,
    SemanticControlSizeRole,
  } from "./types";

  interface CommonProps {
    items?: MenuItem[];
    open?: boolean | null;
    defaultOpen?: boolean;
    placement?: OverlayPlacement;
    ariaLabel?: string | null;
    triggerAriaLabel?: string | null;
    sizeRole?: SemanticControlSizeRole;
    size?: ControlSize | null;
    density?: ControlDensity | null;
    dismissOnOutsideInteract?: boolean;
    onOpenChange?: ((open: boolean) => void) | undefined;
    onAction?: ((value: string) => void) | undefined;
    onSurfaceGeometryChange?: OverlaySurfaceGeometryChangeHandler | undefined;
  }

  /**
   * `triggerIsInteractive` discriminates the two trigger shapes (contract §3,
   * "Trigger Modes"). By default the wrapper is the button; in interactive mode
   * the caller applies `MenuTriggerState` to the real control inside it.
   */
  type Props = CommonProps &
    (
      | {
          triggerIsInteractive?: false;
          trigger?: Snippet<[]>;
        }
      | {
          triggerIsInteractive: true;
          trigger: Snippet<[MenuTriggerState]>;
        }
    );

  let {
    items = [],
    open = $bindable<boolean | null>(null),
    defaultOpen = false,
    placement = "bottom-start",
    ariaLabel = null,
    triggerAriaLabel = null,
    sizeRole = "chrome",
    size = null,
    density = null,
    dismissOnOutsideInteract = true,
    triggerIsInteractive = false,
    onOpenChange = undefined,
    onAction = undefined,
    onSurfaceGeometryChange = undefined,
    trigger,
  }: Props = $props();

  // Destructuring loses the union's link between the mode and the snippet
  // arity, so each render branch casts back to the shape its mode guarantees.
  const triggerDefault = $derived(trigger as Snippet<[]> | undefined);
  const triggerWithState = $derived(trigger as Snippet<[MenuTriggerState]> | undefined);

  const uiPresentation = getUiPresentation();

  let rootElement = $state<HTMLDivElement | null>(null);
  let triggerElement = $state<HTMLDivElement | null>(null);
  let overlayElement = $state<HTMLDivElement | null>(null);
  let surface = $state<{ focusFirstItem: () => void } | null>(null);
  let uncontrolledOpen = $state(false);
  let seededDefaultOpen = $state(false);

  $effect.pre(() => {
    if (!seededDefaultOpen) {
      uncontrolledOpen = defaultOpen;
      seededDefaultOpen = true;
    }
  });

  const resolvedSize = $derived(size ?? resolveSemanticControlSize($uiPresentation.sizeScale, sizeRole));
  const resolvedDensity = $derived(density ?? $uiPresentation.density);
  const isControlled = $derived(open !== null);
  const isOpen = $derived(isControlled ? open === true : uncontrolledOpen);

  $effect(() => {
    if (!isOpen) {
      return;
    }

    tick().then(() => {
      surface?.focusFirstItem();
    });
  });

  // An interactive trigger is already a button, so the wrapper must not be one.
  const triggerAttributes = $derived(
    triggerIsInteractive
      ? {}
      : {
          role: "button",
          tabindex: 0,
          "aria-expanded": isOpen,
          "aria-label": triggerAriaLabel ?? undefined,
        },
  );

  let wasOpen = false;
  let pendingOutsideRestore: ReturnType<typeof setTimeout> | null = null;

  // Runs before the closing surface leaves the DOM and before any Dialog opened
  // by the same action records `document.activeElement`, so that Dialog
  // remembers the trigger rather than a menu item that is about to be removed.
  // Keying on the open edge also covers programmatic closes, and leaves focus
  // in the menu when a controlled host refuses to close.
  $effect.pre(() => {
    const nowOpen = isOpen;

    untrack(() => {
      if (nowOpen) {
        cancelOutsideRestore();
      } else if (wasOpen && pendingOutsideRestore === null) {
        restoreTriggerFocus();
      }

      wasOpen = nowOpen;
    });
  });

  // The edge above cannot help a Dialog that has already recorded a menu item
  // when a controlled host closes the menu in a later update.
  $effect(() => {
    if (overlayElement) {
      setFocusSuccessor(overlayElement, () =>
        resolveTriggerControl(triggerElement, triggerIsInteractive),
      );
    }
  });

  function restoreTriggerFocus(options?: FocusOptions): void {
    if (isFocusVacuum(overlayElement)) {
      resolveTriggerControl(triggerElement, triggerIsInteractive)?.focus(options);
    }
  }

  // An outside press closes on mousedown, before the browser has moved focus to
  // whatever was pressed. Wait for that so the pressed control keeps focus, and
  // do not scroll: the page must not move between mousedown and mouseup.
  function restoreAfterOutsidePress(): void {
    cancelOutsideRestore();
    pendingOutsideRestore = setTimeout(() => {
      pendingOutsideRestore = null;
      if (!isOpen) {
        restoreTriggerFocus({ preventScroll: true });
      }
    }, 0);
  }

  function cancelOutsideRestore(): void {
    if (pendingOutsideRestore !== null) {
      clearTimeout(pendingOutsideRestore);
      pendingOutsideRestore = null;
    }
  }

  onDestroy(cancelOutsideRestore);

  function send(event: MenuMachineEvent): void {
    const result = menuTransition(isOpen ? "open" : "closed", {}, event);

    for (const effect of result.effects) {
      if (effect.type === "emitOpenChange") {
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
      } else if (effect.type === "emitAction") {
        onAction?.(effect.value);
      }
      // focusFirstItem intent runs in the isOpen $effect above, after the
      // surface has rendered and been positioned.
    }
  }

  function handleTriggerClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    send({ type: "TOGGLE" });
  }

  function handleTriggerKeydown(event: KeyboardEvent): void {
    const isActivationKey = event.key === "Enter" || event.key === " ";

    // The press that activated an item may still be held once focus is back on
    // the trigger. Its repeats must not reopen the menu.
    if (isActivationKey && event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    // An interactive trigger turns Enter and Space into a native click.
    if (event.key === "ArrowDown" || (isActivationKey && !triggerIsInteractive)) {
      event.preventDefault();
      event.stopPropagation();
      send({ type: "OPEN" });
    }
  }

  $effect(() => {
    if (!isOpen) {
      return;
    }

    return registerDismissLayer({
      // The surface is portalled out of the root, so both are "inside".
      contains: (target) => layerContains(target, rootElement, overlayElement),
      dismissOnOutsideInteract,
      onDismiss: (reason) => {
        if (reason === "escape") {
          send({ type: "ESCAPE" });
          return;
        }

        restoreAfterOutsidePress();
        send({ type: "OUTSIDE_INTERACT" });
      },
    });
  });

</script>

<div class="poodle-menu" bind:this={rootElement} data-size={resolvedSize} data-density={resolvedDensity}>
  <div
    bind:this={triggerElement}
    class="poodle-menu__trigger"
    {...triggerAttributes}
    onclick={handleTriggerClick}
    onkeydown={handleTriggerKeydown}
  >
    {#if triggerIsInteractive}
      {@render triggerWithState?.({ expanded: isOpen, hasPopup: "menu" })}
    {:else}
      {@render triggerDefault?.()}
    {/if}
  </div>

  {#if isOpen}
    <MenuSurface
      bind:this={surface}
      bind:overlayElement
      items={items}
      ariaLabel={ariaLabel}
      size={resolvedSize}
      density={resolvedDensity}
      anchor={triggerElement}
      placement={placement}
      {onSurfaceGeometryChange}
      onAction={(value) => send({ type: "ACTION", value })}
    />
  {/if}
</div>
