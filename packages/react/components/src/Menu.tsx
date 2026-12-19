import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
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

import "@inflatable-cookie/poodle-core/styles/menu.css";

import { MenuSurface, type MenuSurfaceHandle } from "./MenuSurface";
import { resolveSemanticControlSize, useUiPresentation } from "./presentation";
import type { ControlDensity, ControlSize, MenuItem, OverlayPlacement, SemanticControlSizeRole } from "./types";

interface MenuCommonProps {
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
  onOpenChange?: (open: boolean) => void;
  onAction?: (value: string) => void;
  onSurfaceGeometryChange?: OverlaySurfaceGeometryChangeHandler;
}

/**
 * `triggerIsInteractive` discriminates the two trigger shapes (contract §3,
 * "Trigger Modes"). By default the wrapper is the button; in interactive mode
 * the caller applies `MenuTriggerState` to the real control inside it.
 */
type MenuTriggerProps =
  | { triggerIsInteractive?: false; trigger?: ReactNode }
  | { triggerIsInteractive: true; trigger: (state: MenuTriggerState) => ReactNode };

export type MenuProps = MenuCommonProps & MenuTriggerProps;

export function Menu({
  items = [],
  open = null,
  defaultOpen = false,
  placement = "bottom-start",
  ariaLabel = null,
  triggerAriaLabel = null,
  sizeRole = "chrome",
  size = null,
  density = null,
  dismissOnOutsideInteract = true,
  triggerIsInteractive = false,
  onOpenChange,
  onAction,
  onSurfaceGeometryChange,
  trigger,
}: MenuProps) {
  const uiPresentation = useUiPresentation();

  const rootRef = useRef<HTMLDivElement | null>(null);
  // The trigger is state, not a ref: the portalled surface has to re-render
  // once it exists so it can be positioned against it.
  const [triggerElement, setTriggerElement] = useState<HTMLDivElement | null>(null);
  const surfaceRef = useRef<MenuSurfaceHandle | null>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);

  const resolvedSize = size ?? resolveSemanticControlSize(uiPresentation.sizeScale, sizeRole);
  const resolvedDensity = density ?? uiPresentation.density;
  const isControlled = open !== null;
  const isOpen = isControlled ? open === true : uncontrolledOpen;
  // The surface waits for its anchor. Rendered sooner, it would mount in place
  // and then remount through the portal, dropping the focus it had been given.
  const hasSurface = isOpen && triggerElement !== null;

  const sendRef = useRef<(event: MenuMachineEvent) => void>(() => {});
  sendRef.current = (event: MenuMachineEvent) => {
    const result = menuTransition(isOpen ? "open" : "closed", {}, event);
    for (const effect of result.effects) {
      if (effect.type === "emitOpenChange") {
        if (!isControlled) setUncontrolledOpen(effect.open);
        onOpenChange?.(effect.open);
      } else if (effect.type === "emitAction") {
        onAction?.(effect.value);
      }
      // focusFirstItem intent runs after positioning, in the isOpen effect.
    }
  };

  const isOpenRef = useRef(isOpen);
  const wasOpen = useRef(false);
  const pendingOutsideRestore = useRef<ReturnType<typeof setTimeout> | null>(null);

  const restoreTriggerFocusRef = useRef<(options?: FocusOptions) => void>(() => {});
  restoreTriggerFocusRef.current = (options) => {
    if (isFocusVacuum(surfaceRef.current?.element)) {
      resolveTriggerControl(triggerElement, triggerIsInteractive)?.focus(options);
    }
  };

  const cancelOutsideRestore = useCallback(() => {
    if (pendingOutsideRestore.current !== null) {
      clearTimeout(pendingOutsideRestore.current);
      pendingOutsideRestore.current = null;
    }
  }, []);

  useEffect(() => cancelOutsideRestore, [cancelOutsideRestore]);

  // The restore is a layout effect so it runs before any Dialog opened by the
  // same action records `document.activeElement` in its passive effect: that
  // Dialog then remembers the trigger rather than the removed menu item. Keying
  // on the open edge also covers programmatic closes, and leaves focus in the
  // menu when a controlled host refuses to close.
  useLayoutEffect(() => {
    isOpenRef.current = isOpen;

    if (isOpen) {
      wasOpen.current = true;
      cancelOutsideRestore();
      surfaceRef.current?.focusFirstItem();
      return;
    }

    if (wasOpen.current && pendingOutsideRestore.current === null) {
      restoreTriggerFocusRef.current();
    }
    wasOpen.current = false;
  }, [isOpen, hasSurface, cancelOutsideRestore]);

  // The edge above cannot help a Dialog that has already recorded a menu item
  // when a controlled host closes the menu in a later update. Runs on every
  // commit so it follows whichever surface element is current.
  useLayoutEffect(() => {
    const surface = surfaceRef.current?.element;
    if (surface) {
      setFocusSuccessor(surface, () => resolveTriggerControl(triggerElement, triggerIsInteractive));
    }
  });

  // An outside press closes on mousedown, before the browser has moved focus to
  // whatever was pressed. Wait for that so the pressed control keeps focus, and
  // do not scroll: the page must not move between mousedown and mouseup.
  const restoreAfterOutsidePress = useCallback(() => {
    cancelOutsideRestore();
    pendingOutsideRestore.current = setTimeout(() => {
      pendingOutsideRestore.current = null;
      if (!isOpenRef.current) restoreTriggerFocusRef.current({ preventScroll: true });
    }, 0);
  }, [cancelOutsideRestore]);

  useEffect(() => {
    if (!isOpen) return;
    return registerDismissLayer({
      // The surface is portalled out of the root, so both are "inside".
      contains: (target) =>
        layerContains(target as Node, rootRef.current, surfaceRef.current?.element),
      dismissOnOutsideInteract,
      onDismiss: (reason) => {
        if (reason === "escape") {
          sendRef.current({ type: "ESCAPE" });
          return;
        }

        restoreAfterOutsidePress();
        sendRef.current({ type: "OUTSIDE_INTERACT" });
      },
    });
  }, [isOpen, dismissOnOutsideInteract, restoreAfterOutsidePress]);

  function handleTriggerClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    sendRef.current({ type: "TOGGLE" });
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
      sendRef.current({ type: "OPEN" });
    }
  }

  return (
    <div className="poodle-menu" ref={rootRef} data-size={resolvedSize} data-density={resolvedDensity}>
      <div
        ref={setTriggerElement}
        className="poodle-menu__trigger"
        role={triggerIsInteractive ? undefined : "button"}
        tabIndex={triggerIsInteractive ? undefined : 0}
        aria-expanded={triggerIsInteractive ? undefined : isOpen}
        aria-label={triggerIsInteractive ? undefined : (triggerAriaLabel ?? undefined)}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeydown}
      >
        {typeof trigger === "function" ? trigger({ expanded: isOpen, hasPopup: "menu" }) : trigger}
      </div>

      {hasSurface ? (
        <MenuSurface
          ref={surfaceRef}
          items={items}
          ariaLabel={ariaLabel}
          size={resolvedSize}
          density={resolvedDensity}
          anchor={triggerElement}
          placement={placement}
          onSurfaceGeometryChange={onSurfaceGeometryChange}
          onAction={(value) => sendRef.current({ type: "ACTION", value })}
        />
      ) : null}
    </div>
  );
}
