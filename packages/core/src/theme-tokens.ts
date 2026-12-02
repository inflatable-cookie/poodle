import { alpha, fitAway, hex, over } from "./theme-color";
import type { ThemeColor } from "./theme-color";
import { resolveTheme } from "./theme-resolver";
import type { ThemeRole, ThemeRoles, ThemeScheme, ThemeSettings } from "./theme-resolver";
import { cssVars } from "./tokens/generated/ts/index";

export type ThemeTokenPath = Extract<keyof typeof cssVars, `color.${string}`>;

/**
 * The one token each resolver role feeds. Light schemes swap the two lowest
 * layers, so that `background.surface` stays the darker of the pair.
 */
export const themeRoleTokens = {
  "layer.canvas": "color.background.canvas",
  "layer.surface": "color.background.surface",
  "layer.raised": "color.background.panel",
  "layer.overlay": "color.background.elevated",
  scrim: "color.background.overlay",
  "text.primary": "color.text.primary",
  "text.secondary": "color.text.secondary",
  "text.disabled": "color.text.disabled",
  "fill.rest": "color.fill.rest",
  "fill.hover": "color.fill.hover",
  "fill.active": "color.fill.active",
  "select.neutral": "color.select.neutral",
  "select.accent": "color.select.accent",
  "border.subtle": "color.border.subtle",
  "border.strong": "color.border.strong",
  "accent.fill": "color.accent.base",
  "accent.fill-hover": "color.accent.hover",
  "accent.fill-active": "color.accent.active",
  "accent.on": "color.accent.on",
  "accent.text": "color.accent.text",
  "accent.line": "color.accent.line",
  "accent.edge": "color.accent.edge",
  "status.success.fg": "color.status.success",
  "status.success.bg": "color.status.successFill",
  "status.warning.fg": "color.status.warning",
  "status.warning.bg": "color.status.warningFill",
  "status.danger.fg": "color.status.danger",
  "status.danger.bg": "color.status.dangerFill",
  "status.info.fg": "color.status.info",
  "status.info.bg": "color.status.infoFill",
  "status.success.solid": "color.status.successSolid",
  "status.success.solid-hover": "color.status.successSolidHover",
  "status.success.solid-active": "color.status.successSolidActive",
  "status.success.on": "color.status.successOn",
  "status.warning.solid": "color.status.warningSolid",
  "status.warning.solid-hover": "color.status.warningSolidHover",
  "status.warning.solid-active": "color.status.warningSolidActive",
  "status.warning.on": "color.status.warningOn",
  "status.danger.solid": "color.status.dangerSolid",
  "status.danger.solid-hover": "color.status.dangerSolidHover",
  "status.danger.solid-active": "color.status.dangerSolidActive",
  "status.danger.on": "color.status.dangerOn",
  "status.danger.edge": "color.status.dangerEdge",
  "syntax.comment": "color.syntax.comment",
  "syntax.keyword": "color.syntax.keyword",
  "syntax.string": "color.syntax.string",
  "syntax.literal": "color.syntax.literal",
  "syntax.type": "color.syntax.type",
  "syntax.callable": "color.syntax.callable",
  "syntax.property": "color.syntax.property",
  "syntax.operator": "color.syntax.operator",
  "syntax.punctuation": "color.syntax.punctuation",
  "syntax.invalid": "color.syntax.invalid",
  shadow: "color.shadow.ambient",
} as const satisfies Record<ThemeRole, ThemeTokenPath>;

type DerivedTokenPath = Exclude<ThemeTokenPath, (typeof themeRoleTokens)[ThemeRole]>;

// CSS color-mix(in srgb, …) interpolates premultiplied channels.
function mix(front: ThemeColor, back: ThemeColor, weight: number): ThemeColor {
  const frontAlpha = front[3] * weight;
  const backAlpha = back[3] * (1 - weight);
  const opacity = frontAlpha + backAlpha;
  if (opacity === 0) {
    return [0, 0, 0, 0];
  }
  return [
    (front[0] * frontAlpha + back[0] * backAlpha) / opacity,
    (front[1] * frontAlpha + back[1] * backAlpha) / opacity,
    (front[2] * frontAlpha + back[2] * backAlpha) / opacity,
    opacity,
  ];
}

/**
 * Map resolved roles to Poodle's semantic colour tokens, as `#rrggbb` or
 * `#rrggbbaa`. `scheme` is the scheme the roles were resolved for.
 */
export function themeTokens(
  roles: ThemeRoles,
  scheme: ThemeScheme,
): Record<ThemeTokenPath, string> {
  const light = scheme === "light";
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Each role has a token path in the exhaustive role map.
  const fed = Object.fromEntries(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.entries widens the private map's known role keys to string.
    Object.entries(themeRoleTokens).map(([role, path]) => [path, roles[role as ThemeRole]]),
  ) as Record<(typeof themeRoleTokens)[ThemeRole], ThemeColor>;
  if (light) {
    fed["color.background.canvas"] = roles["layer.surface"];
    fed["color.background.surface"] = roles["layer.canvas"];
  }

  const surface = fed["color.background.surface"];
  const layers = [
    roles["layer.canvas"],
    roles["layer.surface"],
    roles["layer.raised"],
    roles["layer.overlay"],
  ];
  const selection = roles["select.accent"];
  const selectionOpacity = selection[3] / 255;
  const subtleSelection = alpha(selection, (selectionOpacity * 14) / 18);
  const border = roles["border.subtle"];

  const derived: Record<DerivedTokenPath, ThemeColor> = {
    "color.surface.hover": roles["fill.hover"],
    "color.text.tertiary": fitAway(roles["text.disabled"], layers, 4.5, light ? -1 : 1),
    // Inverse text is a surface colour: the layer furthest from the ink.
    "color.text.inverse": roles[light ? "layer.overlay" : "layer.canvas"],
    "color.border.default": border,
    "color.accent.focusRing": roles["accent.line"],
    "color.icon.primary": roles["text.primary"],
    "color.icon.muted": roles["text.secondary"],
    "color.select.accentSubtle": subtleSelection,
    "color.select.accentStrong": alpha(selection, (selectionOpacity * 22) / 18),
    "color.select.accentSurface": over(subtleSelection, surface),
    "color.select.accentSurfaceHover": over(selection, surface),
    "color.select.accentBorder": mix(roles["accent.text"], border, 0.32),
    "color.select.accentBorderStrong": mix(roles["accent.text"], border, 0.42),
  };

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The fed and derived maps together cover every theme token path.
  return Object.fromEntries(
    Object.entries({ ...fed, ...derived }).map(([path, color]) => [path, hex(color)]),
  ) as Record<ThemeTokenPath, string>;
}

/**
 * The semantic colour tokens for custom theme settings, keyed by their
 * `--poodle-color-*` custom property. Pure and SSR-safe.
 */
export function themeCssProperties(settings: ThemeSettings): Record<string, string> {
  const colors = themeTokens(resolveTheme(settings).roles, settings.scheme ?? "dark");
  return Object.fromEntries(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.entries widens the token keys to string; themeTokens returns every ThemeTokenPath.
    Object.entries(colors).map(([path, color]) => [cssVars[path as ThemeTokenPath], color]),
  );
}

const appliedCustomThemes = new WeakMap<HTMLElement, () => void>();

/**
 * Apply custom theme settings to an element as inline colour properties and
 * `color-scheme`. Returns a function that restores the element's prior values.
 * Applying again to the same element replaces the earlier theme, and an
 * earlier cleanup is then a no-op.
 */
export function applyCustomTheme(element: HTMLElement, settings: ThemeSettings): () => void {
  appliedCustomThemes.get(element)?.();

  const properties = {
    ...themeCssProperties(settings),
    "color-scheme": settings.scheme ?? "dark",
  };
  const style = element.style;
  const prior = Object.keys(properties).map(
    (name) => [name, style.getPropertyValue(name), style.getPropertyPriority(name)] as const,
  );
  for (const [name, value] of Object.entries(properties)) {
    style.setProperty(name, value);
  }

  const restore = (): void => {
    if (appliedCustomThemes.get(element) !== restore) {
      return;
    }
    appliedCustomThemes.delete(element);
    for (const [name, value, priority] of prior) {
      if (value) {
        style.setProperty(name, value, priority);
      } else {
        style.removeProperty(name);
      }
    }
  };
  appliedCustomThemes.set(element, restore);
  return restore;
}
