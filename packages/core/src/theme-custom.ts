import { resolveTheme } from "./theme-resolver";
import type { ThemeSettings } from "./theme-resolver";
import { themeTokens } from "./theme-tokens";
import type { ThemeTokenPath } from "./theme-tokens";
import { cssVars } from "./tokens/generated/ts/index";

/**
 * Browser-facing custom theme helpers. They live apart from `theme-tokens.ts`
 * so the token generator can load that module before generated output exists.
 */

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
