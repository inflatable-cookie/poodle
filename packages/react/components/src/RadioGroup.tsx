import { useId, useState, type CSSProperties } from "react";
import { singleSelectTransition } from "@inflatable-cookie/poodle-core";
import { hexToRgb, isValidHex } from "@inflatable-cookie/poodle-core/internal";

import "@inflatable-cookie/poodle-core/styles/radio-group.css";

import { resolveSemanticControlSize, useUiPresentation } from "./presentation";
import type { ControlDensity, ControlSize, RadioGroupOption, SemanticControlSizeRole } from "./types";
import type { Orientation } from "./Separator";

export interface RadioGroupProps {
  value?: string | null;
  defaultValue?: string | null;
  options?: RadioGroupOption[];
  orientation?: Orientation;
  disabled?: boolean;
  ariaLabel?: string | null;
  describedBy?: string | null;
  name?: string;
  selectedColor?: string | null;
  size?: ControlSize | null;
  sizeRole?: SemanticControlSizeRole;
  density?: ControlDensity | null;
  onValueChange?: (value: string) => void;
}

export function RadioGroup({
  value,
  defaultValue = null,
  options = [],
  orientation = "vertical",
  disabled = false,
  ariaLabel = null,
  describedBy = null,
  name,
  selectedColor = null,
  size = null,
  sizeRole = "control",
  density = null,
  onValueChange,
}: RadioGroupProps) {
  const generatedName = useId();
  const uiPresentation = useUiPresentation();
  const [uncontrolledValue, setUncontrolledValue] = useState<string | null>(defaultValue);

  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : uncontrolledValue;
  const resolvedSize = size ?? resolveSemanticControlSize(uiPresentation.sizeScale, sizeRole);
  const resolvedDensity = density ?? uiPresentation.density;
  function readableDotFor(color: string): string {
    if (!isValidHex(color)) return "var(--poodle-color-accent-on)";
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

  const groupStyles = selectedColor
    ? ({
        "--poodle-radio-selected-color": selectedColor,
        "--poodle-radio-dot-fill": readableDotFor(selectedColor),
      } as CSSProperties)
    : undefined;

  function handleChange(nextValue: string): void {
    const result = singleSelectTransition(
      {
        value: currentValue ?? null,
        options: options.map((option) => ({ value: option.value, disabled: disabled || option.disabled === true })),
        disabled,
      },
      { type: "SELECT", value: nextValue },
    );
    for (const effect of result.effects) {
      if (effect.type === "emitValueChange") {
        if (!isControlled) setUncontrolledValue(effect.value);
        onValueChange?.(effect.value);
      }
    }
  }

  return (
    <div
      className="poodle-radio-group"
      data-orientation={orientation}
      data-disabled={disabled}
      data-size={resolvedSize}
      data-density={resolvedDensity}
      role="radiogroup"
      aria-label={ariaLabel ?? undefined}
      aria-describedby={describedBy ?? undefined}
      style={groupStyles}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className="poodle-radio-group__option"
          data-disabled={disabled || option.disabled === true}
        >
          <input
            className="poodle-radio-group__control"
            type="radio"
            name={name ?? generatedName}
            value={option.value}
            checked={currentValue === option.value}
            disabled={disabled || option.disabled === true}
            onChange={() => handleChange(option.value)}
          />
          <span className="poodle-radio-group__indicator" aria-hidden="true">
            <span className="poodle-radio-group__dot" />
          </span>
          <span className="poodle-radio-group__label">{option.label}</span>
        </label>
      ))}
    </div>
  );
}
