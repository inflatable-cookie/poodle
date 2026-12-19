import { useRef, useState, type ReactNode } from "react";

import { AlertDialog } from "./AlertDialog";
import { Button } from "./Button";
import { resolveSemanticControlSize, useUiPresentation } from "./presentation";
import type { AlertDialogTone, ControlDensity, ControlSize, SemanticControlSizeRole } from "./types";

export interface ConfirmActionProps {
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
  trigger?: ReactNode;
  children?: ReactNode;
}

export function ConfirmAction({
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
}: ConfirmActionProps) {
  const uiPresentation = useUiPresentation();

  const [open, setOpen] = useState(false);
  const keyboardFallbackTarget = useRef<HTMLElement | null>(null);
  const keyboardFallbackKey = useRef<"Enter" | " " | null>(null);

  const resolvedSize = size ?? resolveSemanticControlSize(uiPresentation.sizeScale, sizeRole);
  const resolvedDensity = density ?? uiPresentation.density;
  const triggerTone = tone === "danger" ? ("danger" as const) : ("default" as const);

  async function handleConfirm(): Promise<void> {
    await onConfirm?.();
    setOpen(false);
  }

  function handleCancel(): void {
    onCancel?.();
    setOpen(false);
  }

  function handleTriggerKeydown(event: React.KeyboardEvent<HTMLSpanElement>): void {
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
    if (control && event.currentTarget.contains(control)) {
      if (control.matches(":disabled")) return;
      // Buttons and links already have keyboard activation. Space is not a
      // native link activation, so that case falls through to the fallback.
      if (!control.matches("a[href]") || event.key === "Enter") return;
    }

    event.preventDefault();
    keyboardFallbackTarget.current = target instanceof HTMLElement ? target : event.currentTarget;
    keyboardFallbackKey.current = event.key;
  }

  function handleTriggerKeyup(event: React.KeyboardEvent<HTMLSpanElement>): void {
    if (event.key !== keyboardFallbackKey.current) return;
    const target = keyboardFallbackTarget.current;
    keyboardFallbackTarget.current = null;
    keyboardFallbackKey.current = null;
    if (!target || !target.isConnected) return;

    // Dispatch the same click a native control would produce, after the key
    // is released. Opening on keyup keeps this key from activating dialog UI.
    target.click();
  }

  function handleTriggerBlur(event: React.FocusEvent<HTMLSpanElement>): void {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
    keyboardFallbackTarget.current = null;
    keyboardFallbackKey.current = null;
  }

  return (
    <>
      {trigger ? (
        <span
          className="poodle-confirm-action__trigger"
          data-size={resolvedSize}
          data-density={resolvedDensity}
          role="presentation"
          onClick={() => setOpen(true)}
          onKeyDown={handleTriggerKeydown}
          onKeyUp={handleTriggerKeyup}
          onBlur={handleTriggerBlur}
        >
          {trigger}
        </span>
      ) : (
        <Button
          variant="secondary"
          tone={triggerTone}
          size={resolvedSize}
          density={resolvedDensity}
          onClick={() => setOpen(true)}
        >
          {triggerLabel}
        </Button>
      )}

      <AlertDialog
        open={open}
        title={title}
        description={description}
        tone={tone}
        confirmLabel={confirmLabel}
        cancelLabel={cancelLabel}
        size={resolvedSize}
        density={resolvedDensity}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        onOpenChange={setOpen}
      >
        {children}
      </AlertDialog>
    </>
  );
}
