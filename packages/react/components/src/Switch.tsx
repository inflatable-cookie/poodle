import { useState, type ChangeEvent, type CSSProperties } from "react";
import { hexToRgb, isValidHex, switchTransition } from "@inflatable-cookie/poodle-core/internal";

import "@inflatable-cookie/poodle-core/styles/switch.css";

import { resolveSemanticControlSize, useUiPresentation } from "./presentation";
import type { ControlDensity, ControlSize, SemanticControlSizeRole } from "./types";

export type SwitchTone = "default" | "primary" | "success" | "warning" | "danger";

export interface SwitchProps {
  id?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  label?: string | null;
  leftLabel?: string | null;
  rightLabel?: string | null;
  ariaLabel?: string | null;
  describedBy?: string | null;
  name?: string;
  offColor?: string | null;
  onColor?: string | null;
  leftTone?: SwitchTone;
  rightTone?: SwitchTone;
  size?: ControlSize | null;
  sizeRole?: SemanticControlSizeRole;
  density?: ControlDensity | null;
  onCheckedChange?: (checked: boolean) => void;
}

function toneToColor(tone: SwitchTone, side: "off" | "on"): string | null {
  switch (tone) {
    case "primary":
      // Stylesheet default for the on side is already the accent token via
      // the recipe chain; null keeps the inline prop channel quiet so
      // app-scope --poodle-recipe-switch-* overrides can reach the
      // component. The off side's default is text.primary, so an explicit
      // leftTone="primary" maps to the accent token. Explicit onColor/offColor
      // props still win.
      return side === "on" ? null : "var(--poodle-color-accent-base)";
    case "success":
      return "var(--poodle-color-status-success)";
    case "warning":
      return "var(--poodle-color-status-warning)";
    case "danger":
      return "var(--poodle-color-status-danger)";
    default:
      return null;
  }
}

export function Switch({
  id,
  checked,
  defaultChecked = false,
  disabled = false,
  readOnly = false,
  label = null,
  leftLabel = null,
  rightLabel = null,
  ariaLabel = null,
  describedBy = null,
  name,
  offColor = null,
  onColor = null,
  leftTone = "default",
  rightTone = "primary",
  size = null,
  sizeRole = "control",
  density = null,
  onCheckedChange,
}: SwitchProps) {
  const uiPresentation = useUiPresentation();
  const [uncontrolledChecked, setUncontrolledChecked] = useState(defaultChecked);

  const isControlled = checked !== undefined;
  const currentChecked = isControlled ? checked === true : uncontrolledChecked;
  const resolvedSize = size ?? resolveSemanticControlSize(uiPresentation.sizeScale, sizeRole);
  const resolvedDensity = density ?? uiPresentation.density;
  const resolvedOffColor = offColor ?? toneToColor(leftTone, "off");
  const resolvedOnColor = onColor ?? toneToColor(rightTone, "on");
  const fallbackAriaLabel = [leftLabel, rightLabel].filter((v): v is string => Boolean(v && v.trim())).join(" / ");
  const computedAriaLabel = label ?? ariaLabel ?? (fallbackAriaLabel || null);

  function readableThumbFor(color: string): string | null {
    if (!isValidHex(color)) return null;
    const { r, g, b } = hexToRgb(color);
    const linear = (channel: number) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    return luminance > 0.179
      ? "var(--poodle-color-neutral-900)"
      : "var(--poodle-color-neutral-25)";
  }

  const switchStyles: (CSSProperties & Record<string, string>) | undefined =
    resolvedOffColor || resolvedOnColor
      ? {
          ...(resolvedOffColor
            ? {
                "--poodle-switch-off-color": resolvedOffColor,
                "--poodle-switch-off-track": resolvedOffColor,
                "--poodle-switch-off-thumb":
                  readableThumbFor(resolvedOffColor) ?? "var(--poodle-color-accent-on)",
              }
            : null),
          ...(resolvedOnColor ? { "--poodle-switch-on-color": resolvedOnColor } : null),
          ...(resolvedOnColor && readableThumbFor(resolvedOnColor)
            ? { "--poodle-switch-on-thumb": readableThumbFor(resolvedOnColor)! }
            : null),
        }
      : undefined;

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    const control = event.currentTarget;
    const result = switchTransition(
      { checked: currentChecked, disabled, readOnly },
      { type: "TOGGLE", nextChecked: control.checked },
    );

    for (const effect of result.effects) {
      if (effect.type === "revertNativeChecked") {
        control.checked = currentChecked;
      } else if (effect.type === "emitCheckedChange") {
        if (!isControlled) setUncontrolledChecked(effect.checked);
        onCheckedChange?.(effect.checked);
      }
    }
  }

  return (
    <label
      className="poodle-switch"
      data-disabled={disabled}
      data-read-only={readOnly}
      data-size={resolvedSize}
      data-density={resolvedDensity}
      data-dual-label={leftLabel || rightLabel ? "true" : undefined}
      style={switchStyles}
    >
      <input
        id={id}
        name={name}
        className="poodle-switch__control"
        type="checkbox"
        role="switch"
        checked={currentChecked}
        disabled={disabled}
        aria-label={computedAriaLabel ?? undefined}
        aria-describedby={describedBy ?? undefined}
        aria-readonly={readOnly ? "true" : undefined}
        onChange={handleChange}
      />
      {leftLabel ? <span className="poodle-switch__label poodle-switch__label--left">{leftLabel}</span> : null}
      <span className="poodle-switch__track" aria-hidden="true">
        <span className="poodle-switch__thumb" />
      </span>
      {rightLabel ? (
        <span className="poodle-switch__label poodle-switch__label--right">{rightLabel}</span>
      ) : label ? (
        <span className="poodle-switch__label">{label}</span>
      ) : null}
    </label>
  );
}
