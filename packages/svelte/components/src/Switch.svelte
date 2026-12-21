<script lang="ts">
  import "@inflatable-cookie/poodle-core/styles/switch.css";
  import { hexToRgb, isValidHex, switchTransition } from "@inflatable-cookie/poodle-core/internal";

  import { getUiPresentation, resolveSemanticControlSize } from "./presentation";
  import type {
    ControlDensity,
    ControlSize,
    SemanticControlSizeRole,
    SwitchTone,
  } from "./types";

  interface Props {
    id?: string | undefined;
    checked?: boolean | undefined;
    defaultChecked?: boolean;
    disabled?: boolean;
    readOnly?: boolean;
    label?: string | null;
    leftLabel?: string | null;
    rightLabel?: string | null;
    ariaLabel?: string | null;
    describedBy?: string | null;
    name?: string | undefined;
    offColor?: string | null;
    onColor?: string | null;
    leftTone?: SwitchTone;
    rightTone?: SwitchTone;
    size?: ControlSize | null;
    sizeRole?: SemanticControlSizeRole;
    density?: ControlDensity | null;
    onCheckedChange?: ((checked: boolean) => void) | undefined;
  }

  const uiPresentation = getUiPresentation();

  let {
    id = undefined,
    checked = $bindable<boolean | undefined>(undefined),
    defaultChecked = false,
    disabled = false,
    readOnly = false,
    label = null,
    leftLabel = null,
    rightLabel = null,
    ariaLabel = null,
    describedBy = null,
    name = undefined,
    offColor = null,
    onColor = null,
    leftTone = "default",
    rightTone = "primary",
    size = null,
    sizeRole = "control",
    density = null,
    onCheckedChange = undefined,
  }: Props = $props();

  let seededDefaultChecked = $state(false);
  let uncontrolledChecked = $state(false);

  const isControlled = $derived(checked !== undefined);
  const currentChecked = $derived(isControlled ? checked === true : uncontrolledChecked);
  const resolvedSize = $derived(size ?? resolveSemanticControlSize($uiPresentation.sizeScale, sizeRole));
  const resolvedDensity = $derived(density ?? $uiPresentation.density);
  const resolvedOffColor = $derived(offColor ?? toneToColor(leftTone, "off"));
  const resolvedOnColor = $derived(onColor ?? toneToColor(rightTone, "on"));
  const fallbackAriaLabel = $derived(
    [leftLabel, rightLabel]
      .filter((value): value is string => Boolean(value && value.trim()))
      .join(" / ")
  );
  const computedAriaLabel = $derived(label ?? ariaLabel ?? (fallbackAriaLabel || null));
  /**
   * Pick a contrasting thumb for a custom colour track. Hex colours are
   * measured with relative luminance and paired with the primitive ink that
   * reads on them; CSS-variable tone colours keep the theme's accent-on ink,
   * which already pairs with the scheme's light or dark status tracks.
   */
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

  const switchStyles = $derived([
    resolvedOffColor ? `--poodle-switch-off-color: ${resolvedOffColor}` : "",
    resolvedOffColor ? `--poodle-switch-off-track: ${resolvedOffColor}` : "",
    resolvedOffColor
      ? `--poodle-switch-off-thumb: ${readableThumbFor(resolvedOffColor) ?? "var(--poodle-color-accent-on)"}`
      : "",
    resolvedOnColor ? `--poodle-switch-on-color: ${resolvedOnColor}` : "",
    resolvedOnColor && readableThumbFor(resolvedOnColor)
      ? `--poodle-switch-on-thumb: ${readableThumbFor(resolvedOnColor)}`
      : "",
  ].filter(Boolean).join("; ") || undefined);

  $effect(() => {
    if (!seededDefaultChecked && checked === undefined) {
      uncontrolledChecked = defaultChecked;
      seededDefaultChecked = true;
    }
  });

  function toneToColor(tone: SwitchTone, side: "off" | "on"): string | null {
    switch (tone) {
      case "primary":
        // Stylesheet default for the on side is already the accent token via
        // the recipe chain; returning null keeps the inline prop channel
        // quiet so app-scope --poodle-recipe-switch-* overrides can reach
        // the component. The off side's default is text.primary, so an
        // explicit leftTone="primary" maps to the accent token. Explicit
        // onColor/offColor props still win.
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

  function handleChange(event: Event): void {
    const control = event.currentTarget as HTMLInputElement;
    const result = switchTransition(
      { checked: currentChecked, disabled, readOnly },
      { type: "TOGGLE", nextChecked: control.checked },
    );

    for (const effect of result.effects) {
      if (effect.type === "revertNativeChecked") {
        control.checked = currentChecked;
      } else if (effect.type === "emitCheckedChange") {
        if (!isControlled) {
          uncontrolledChecked = effect.checked;
        } else {
          checked = effect.checked;
        }

        onCheckedChange?.(effect.checked);
      }
    }
  }
</script>

<label
  class="poodle-switch"
  data-disabled={disabled}
  data-read-only={readOnly}
  data-size={resolvedSize}
  data-density={resolvedDensity}
  data-dual-label={leftLabel || rightLabel ? "true" : undefined}
  style={switchStyles}
>
  <input
    {id}
    {name}
    class="poodle-switch__control"
    type="checkbox"
    role="switch"
    checked={currentChecked}
    disabled={disabled}
    aria-label={computedAriaLabel ?? undefined}
    aria-describedby={describedBy ?? undefined}
    aria-readonly={readOnly ? "true" : undefined}
    onchange={handleChange}
  />
  {#if leftLabel}
    <span class="poodle-switch__label poodle-switch__label--left">{leftLabel}</span>
  {/if}
  <span class="poodle-switch__track" aria-hidden="true">
    <span class="poodle-switch__thumb"></span>
  </span>
  {#if rightLabel}
    <span class="poodle-switch__label poodle-switch__label--right">{rightLabel}</span>
  {:else if label}
    <span class="poodle-switch__label">{label}</span>
  {/if}
</label>

