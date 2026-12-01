import type { ThemeSettings } from "./theme-resolver";
import { themePresets as tokenPresets } from "./tokens/generated/ts/theme-presets";

export type ThemePreset = readonly [
  id: string,
  name: string,
  scheme: NonNullable<ThemeSettings["scheme"]>,
  base: string,
  baseBlend: number,
  accent: string,
  accentBlend: number,
  contrast: number,
  evenTintBase?: readonly [base: string, baseBlend: number],
];

/**
 * Preview preset settings, with a base override for the default even-tint mode.
 * Generated from `packages/tokens/schema/theme-presets.json`.
 */
export const themePresets = tokenPresets satisfies ReadonlyArray<ThemePreset>;
