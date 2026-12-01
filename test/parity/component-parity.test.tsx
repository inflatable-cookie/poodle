import { cleanup as cleanupReact, render as renderReact } from "@testing-library/react";
import { cleanup as cleanupSvelte, render as renderSvelte } from "@testing-library/svelte";
import { createElement } from "react";
import type { ComponentType } from "react";
import type { SvelteFixture } from "../fixtures/render-types";
import { requireValue } from "../fixtures/require-value";
import { basename } from "node:path";
import { describe, expect, it } from "vitest";

import { COMPONENT_PROPS, PARITY_EXCLUDE } from "../fixtures/component-props";
import {
  selectPublicSvelteEntries,
  sveltePublicComponentSources,
} from "../fixtures/svelte-public-components";

// Svelte <-> React anatomy parity across public components present in both
// packages. Each side renders with the SAME props and no children (symmetric by
// construction), then the emitted poodle-* class sets are diffed.
//
// The globs load modules; Svelte membership comes from the package barrels
// through the shared selection step, keyed by implementation file so an export
// alias still covers its module.

const svelteModules = import.meta.glob<{ default: SvelteFixture }>(
  "../../packages/svelte/components/src/*.svelte",
  {
    eager: true,
  },
);

const reactModules = import.meta.glob<Record<string, ComponentType<object>>>(
  "../../packages/react/components/src/*.tsx",
  {
    eager: true,
  },
);

// A plain function component, but also `forwardRef`/`memo`, which return
// objects. Filtering on `typeof === "function"` silently dropped every
// forwardRef component out of this sweep — TextInput among them, a g13 pilot
// component — and the suite still exited 0 because fewer tests ran.
function isReactComponent(comp: unknown): boolean {
  if (typeof comp === "function") {
    return true;
  }
  return typeof comp === "object" && comp !== null && "$$typeof" in comp;
}

const svelteByName = new Map(
  selectPublicSvelteEntries(svelteModules, sveltePublicComponentSources()),
);
const reactByName = new Map(
  Object.entries(reactModules)
    .map(([f, m]) => {
      const name = basename(f, ".tsx");
      return [name, m[name]] as const;
    })
    .filter(([name, comp]) => /^[A-Z]/.test(name) && isReactComponent(comp)),
);

// Only components implemented in BOTH packages are parity-gated.
const shared = [...svelteByName.keys()]
  .filter((name) => reactByName.has(name))
  .filter((name) => !(name in PARITY_EXCLUDE))
  .sort();

// Classes that differ by framework idiom, not component anatomy: Svelte context
// providers render a wrapper element; React context emits no DOM node.
const IGNORE = new Set(["poodle-ui-presentation-provider"]);

// Genuine anatomy divergences, held as an explicit baseline so the gate stays
// green while the debt stays visible. Closing one means deleting its entry.
// Currently EMPTY — every shared component matches. Keep it that way: a new
// entry is debt, not a fix.
const KNOWN_DIVERGENCE: Record<string, Array<string>> = {};

function anatomy(root: ParentNode): Array<string> {
  const set = new Set<string>();
  for (const el of root.querySelectorAll("*")) {
    for (const c of el.classList) {
      if (c.startsWith("poodle-") && !IGNORE.has(c)) {
        set.add(c);
      }
    }
  }
  return [...set].sort();
}

describe("svelte <-> react anatomy parity", () => {
  it("gates the public export surface, not every top-level .svelte file", () => {
    const sveltePublicSources = sveltePublicComponentSources();
    expect(sveltePublicSources.has("Button")).toBe(true);
    expect(sveltePublicSources.has("MenuSurface")).toBe(false);
    expect(svelteByName.has("Button")).toBe(true);
    expect(svelteByName.has("MenuSurface")).toBe(false);
    expect(shared).toContain("Button");
    expect(shared).not.toContain("MenuSurface");
    for (const name of svelteByName.keys()) {
      expect(sveltePublicSources.has(name)).toBe(true);
    }
    expect(shared.length).toBeGreaterThan(100);
  });

  for (const name of shared) {
    it(`${name} emits matching poodle- anatomy classes`, () => {
      const props = COMPONENT_PROPS[name] ?? {};

      const svContainer = renderSvelte(
        requireValue(svelteByName.get(name), `Svelte fixture ${name}`).default,
        { props },
      ).container;
      const svClasses = anatomy(svContainer.parentNode ?? svContainer);
      cleanupSvelte();

      const reContainer = renderReact(
        createElement(requireValue(reactByName.get(name), `React fixture ${name}`), props),
      ).container;
      const reClasses = anatomy(reContainer.parentNode ?? reContainer);
      cleanupReact();

      const allowed = new Set(KNOWN_DIVERGENCE[name] ?? []);
      const svelteOnly = svClasses.filter((x) => !reClasses.includes(x) && !allowed.has(x));
      const reactOnly = reClasses.filter((x) => !svClasses.includes(x) && !allowed.has(x));
      expect({ svelteOnly, reactOnly }).toEqual({ svelteOnly: [], reactOnly: [] });
    });
  }
});
