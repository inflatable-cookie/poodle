import { findOwn } from "../fixtures/require-value";
import type { SvelteFixture } from "../fixtures/render-types";
import { render } from "@testing-library/svelte";
import axe from "axe-core";
import { createRawSnippet } from "svelte";
import { describe, expect, it } from "vitest";

import { A11Y_BASELINE, A11Y_EXCLUDE, COMPONENT_PROPS } from "../fixtures/component-props";
import {
  selectPublicSvelteEntries,
  sveltePublicComponentSources,
} from "../fixtures/svelte-public-components";

// Runtime accessibility sweep over the public Svelte export surface (the
// parity authority). Contracts mandate roles, ARIA and keyboard behaviour, but
// the accessibility report only records self-declared audit *status* — nothing
// executed the rules. This runs axe-core against each rendered component.
//
// Page-level rules are disabled: a component renders as an isolated fragment, so
// landmark/document rules ("must be in a region", "needs an <h1>", "needs a
// <title>") are not meaningful here and would be pure noise.
const PAGE_LEVEL_RULES = [
  "region",
  "page-has-heading-one",
  "landmark-one-main",
  "landmark-unique",
  "landmark-complementary-is-top-level",
  "html-has-lang",
  "html-lang-valid",
  "document-title",
  "bypass",
];

// Svelte-only snippet fixtures. Components whose trigger content is supplied by
// the consumer have no accessible name when rendered bare — that is correct
// behaviour, not a defect, so give them content and assert the real thing
// instead of excluding them. (Verified: all four are axe-clean with content.)
const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));

type SnippetFixtures = Record<
  string,
  { trigger?: ReturnType<typeof text>; children?: ReturnType<typeof text> }
>;
const SNIPPET_PROPS = {
  Menu: { trigger: text("Open menu") },
  Popover: { trigger: text("Open popover") },
  HoverCard: { trigger: text("Show details") },
  ContextMenu: { children: text("Right click me") },
} satisfies SnippetFixtures;

const modules = import.meta.glob<{ default: SvelteFixture }>(
  "../../packages/svelte/components/src/*.svelte",
  {
    eager: true,
  },
);

const entries = selectPublicSvelteEntries(modules, sveltePublicComponentSources())
  .filter(([name]) => !(name in A11Y_EXCLUDE))
  .sort(([a], [b]) => a.localeCompare(b));

describe("component accessibility (axe)", () => {
  it("sweeps the public export surface, not every top-level .svelte file", () => {
    const publicSources = sveltePublicComponentSources();
    expect(publicSources.has("Button")).toBe(true);
    expect(publicSources.has("MenuSurface")).toBe(false);
    expect(entries.some(([name]) => name === "Button")).toBe(true);
    expect(entries.some(([name]) => name === "MenuSurface")).toBe(false);
    for (const [name] of entries) {
      expect(publicSources.has(name)).toBe(true);
    }
    expect(entries.length).toBeGreaterThan(120);
  });

  for (const [name, Comp] of entries) {
    it(`${name} has no axe violations`, async () => {
      const props = { ...(COMPONENT_PROPS[name] ?? {}), ...(findOwn(SNIPPET_PROPS, name) ?? {}) };
      const { container } = render(Comp.default, { props });
      // Overlays portal into document.body, so scan the document.
      const results = await axe.run(document.body, {
        resultTypes: ["violations"],
        rules: Object.fromEntries(PAGE_LEVEL_RULES.map((id) => [id, { enabled: false }])),
      });
      const allowed = new Set(A11Y_BASELINE[name] ?? []);
      const violations = results.violations
        .filter((v) => !allowed.has(v.id))
        .map((v) => `${v.id} (${v.nodes.length}x): ${v.help}`);
      // A11Y_REPORT=1 lists findings instead of failing — used to triage the
      // sweep without fighting the assertion output.
      if (process.env.A11Y_REPORT === "1") {
        if (violations.length > 0) {
          process.stdout.write(`AXE|${name}|${violations.join(" ;; ")}\n`);
        }
        return;
      }
      expect(violations, `${name} axe violations`).toEqual([]);
      void container;
    });
  }
});
