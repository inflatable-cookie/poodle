// The web axis census (g15.017): for every catalogue route, in both web
// runtimes, the `Sizes` tab appears exactly when the component takes a `size`
// prop and the `Densities` tab exactly when it takes `density`, every visible
// axis tab renders content, and the Svelte and React tab sets agree. Axis
// eligibility is derived from each component's own source props — never from
// habit — so a page advertising a tab the component does not take fails here.
import { findOwn, requireValue } from "../fixtures/require-value";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  act,
  cleanup as cleanupReact,
  fireEvent,
  render as renderReact,
  waitFor as waitForReact,
} from "@testing-library/react";
import {
  cleanup as cleanupSvelte,
  render as renderSvelte,
  waitFor as waitForSvelte,
} from "@testing-library/svelte";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { parityIcons } from "../fixtures/parity-icons";

import { IconProvider } from "../../packages/react/components/src";
import { specimenMap as reactMap } from "../../packages/react/preview/src/gallery/specimen-map";
import { SceneSpecimen as ReactSceneSpecimen } from "../../packages/react/preview/src/gallery/SceneSpecimen";
import { specimenMap as svelteMap } from "../../packages/svelte/preview/src/specimens/registry";
import PilotSpecimenHarness from "../../packages/svelte/preview/test/PilotSpecimenHarness.svelte";
import AxisSceneFixture from "../../packages/svelte/preview/test/AxisSceneFixture.svelte";
import AxisSceneSwitch from "../../packages/svelte/preview/test/AxisSceneSwitch.svelte";
import AxisHelperNoRenderers from "../../packages/svelte/preview/test/AxisHelperNoRenderers.svelte";
import AxisHelperSizesOnly from "../../packages/svelte/preview/test/AxisHelperSizesOnly.svelte";
import AxisHelperDensitiesOnly from "../../packages/svelte/preview/test/AxisHelperDensitiesOnly.svelte";
import AxisHelperHiddenRenderers from "../../packages/svelte/preview/test/AxisHelperHiddenRenderers.svelte";
import AxisHelperPartialSizes from "../../packages/svelte/preview/test/AxisHelperPartialSizes.svelte";
import catalogue from "../../packages/codegen/fixtures/preview-catalogue.json";
import {
  ROSTER_NATIVE_DEFERRED_ROUTE_SLUGS,
  ROSTER_WEB_ONLY_ROUTE_SLUGS,
} from "../../scripts/component-denominator";
import { SpecimenLayout } from "../../packages/react/preview/src/gallery/SpecimenLayout";
import { specimenScenes } from "../../packages/react/preview/src/generated/specimens/specimen-scenes";

// Web Animations stub comes from the shared test/vitest.setup.ts.

const COMPONENT_SRC = join(import.meta.dirname, "../../packages/svelte/components/src");
const { components: catalogueComponents } = catalogue as {
  components: Array<{ slug: string; displayName: string }>;
};

/** The web route denominator: the generated portable catalogue entries plus
 *  declared web-only and native-deferred roster routes. */
const ROUTES = [
  ...catalogueComponents.map((entry) => entry.slug),
  ...ROSTER_WEB_ONLY_ROUTE_SLUGS,
  ...ROSTER_NATIVE_DEFERRED_ROUTE_SLUGS,
];

/** The five fixture scenes, all generated from specimens-model.json. These
 *  render through SceneSpecimen, which needs the slug (the fixture data), not
 *  the specimen component. */
const scenesBySlug = new Map<string, (typeof specimenScenes)[keyof typeof specimenScenes]>(
  Object.entries(specimenScenes),
);
const SCENE_SLUGS = new Set(["avatar", "callout", "empty-state", "pill", "spinner"]);

/** The two routes whose specimens log by design: ToolbarSpecimen uses icon
 *  names absent from the fixture icon set, and ErrorBoundarySpecimen
 *  demonstrates a caught throw. Both are pre-existing and out of g15.017
 *  scope; they get tolerant tests below instead of running under the suite's
 *  console.error guard. */
const NOISY_SLUGS = new Set(["toolbar", "error-boundary"]);
const CENSUS_ROUTES = ROUTES.filter((route) => !NOISY_SLUGS.has(route));

/** A component takes an axis prop when its own source declares it. Mirrors the
 *  audit's static pass (axis eligibility read from each component's props).
 *  Keyed case-insensitively: `XYPad.svelte` matches the `xy-pad` route on
 *  case-sensitive filesystems. */
function axisEligibility() {
  const result: Record<string, { size: boolean; density: boolean }> = {};
  for (const file of readdirSync(COMPONENT_SRC)) {
    if (!file.endsWith(".svelte")) {
      continue;
    }
    const source = readFileSync(join(COMPONENT_SRC, file), "utf8");
    const name = file.replace(/\.svelte$/, "").toLowerCase();
    result[name] = {
      size: /\bsize\?\s*:/.test(source),
      density: /\bdensity\?\s*:/.test(source),
    };
  }
  return result;
}

const ELIGIBILITY = axisEligibility();

const DEFAULT_CONTROL_SIZES = ["xs", "sm", "md", "lg", "xl"] as const;
const DEFAULT_CONTROL_DENSITIES = ["compact", "default", "comfortable"] as const;

type SizeAxes = Partial<Record<string, ReadonlyArray<string>>>;
const SUBSET_SIZE_AXIS = {
  text: ["xs", "sm", "md"],
  eyebrow: ["xs", "sm", "md"],
} satisfies SizeAxes;

function expectedSizeAxis(slug: string): ReadonlyArray<string> | null {
  const eligibility = ELIGIBILITY[slug.replaceAll("-", "")];
  if (!eligibility?.size) {
    return null;
  }
  const scene = scenesBySlug.get(slug);
  if (scene && scene.sizeAxis.length > 0) {
    return scene.sizeAxis;
  }
  return findOwn(SUBSET_SIZE_AXIS, slug) ?? DEFAULT_CONTROL_SIZES;
}

function expectedDensityAxis(slug: string): ReadonlyArray<string> | null {
  const eligibility = ELIGIBILITY[slug.replaceAll("-", "")];
  if (!eligibility?.density) {
    return null;
  }
  const scene = scenesBySlug.get(slug);
  if (scene && scene.densityAxis.length > 0) {
    return scene.densityAxis;
  }
  return DEFAULT_CONTROL_DENSITIES;
}

function variantRowHasEvidence(row: HTMLElement): boolean {
  if (
    row.querySelector(
      "input, button, select, textarea, svg, img, [data-size], [data-density], [class*='poodle-']",
    )
  ) {
    return true;
  }
  if (row.childElementCount === 0) {
    return false;
  }
  for (const child of row.children) {
    if (
      child.tagName === "SPAN" &&
      child.childElementCount === 0 &&
      (child.textContent ?? "").trim() === ""
    ) {
      continue;
    }
    if ((child.textContent ?? "").trim() !== "" || child.childElementCount > 0) {
      return true;
    }
  }
  return false;
}

function assertOrderedAxisRows(
  attr: "data-axis-size" | "data-axis-density",
  expected: ReadonlyArray<string>,
  context = "",
): void {
  const variants = document.querySelector(".poodle-specimen-layout__variants");
  expect(variants, `${context} axis variants container missing`).toBeTruthy();
  const rows = [
    ...variants!.querySelectorAll<HTMLElement>(`.poodle-specimen-layout__variant[${attr}]`),
  ];
  expect(
    rows.map((row) => row.getAttribute(attr)),
    `${context} axis row order`,
  ).toEqual([...expected]);
  for (const row of rows) {
    expect(
      variantRowHasEvidence(row),
      `${context} missing render evidence for ${row.getAttribute(attr)}`,
    ).toBe(true);
  }
}

function orderedComponentAxisValues(attr: "data-size" | "data-density"): Array<string> {
  const axisAttr = attr === "data-size" ? "data-axis-size" : "data-axis-density";
  const variants = document.querySelector(".poodle-specimen-layout__variants");
  if (!variants) {
    return [];
  }
  const rows = [
    ...variants.querySelectorAll<HTMLElement>(`.poodle-specimen-layout__variant[${axisAttr}]`),
  ];
  return rows.flatMap((row) => {
    const axisValue = row.getAttribute(axisAttr);
    if (!axisValue) {
      return [];
    }
    const sized = row.querySelector<HTMLElement>(`[${attr}="${axisValue}"]`);
    const value = sized?.getAttribute(attr);
    return value ? [value] : [];
  });
}

type OverlaySelectors = Partial<Record<string, string>>;
const PORTALED_AXIS_SELECTORS = {
  "alert-dialog": ".poodle-dialog",
  "command-palette": ".poodle-command-palette",
  dialog: ".poodle-dialog",
  drawer: ".poodle-drawer",
  "form-dialog": ".poodle-dialog",
  "media-picker": ".poodle-media-picker",
} satisfies OverlaySelectors;

async function assertComponentAxisValues(
  runtime: "Svelte" | "React",
  slug: string,
  attr: "data-size" | "data-density",
  expected: ReadonlyArray<string>,
  context = "",
): Promise<void> {
  const inlineValues = orderedComponentAxisValues(attr);
  if (JSON.stringify(inlineValues) === JSON.stringify(expected)) {
    return;
  }

  const selector = findOwn(PORTALED_AXIS_SELECTORS, slug);
  if (!selector) {
    expect(inlineValues, `${context} rendered component axis values`).toEqual([...expected]);
    return;
  }

  const axisAttr = attr === "data-size" ? "data-axis-size" : "data-axis-density";
  const variants = document.querySelector(".poodle-specimen-layout__variants");
  expect(variants, `${context} axis variants container missing`).toBeTruthy();
  const rows = [
    ...variants!.querySelectorAll<HTMLElement>(`.poodle-specimen-layout__variant[${axisAttr}]`),
  ];
  const waitFor = runtime === "Svelte" ? waitForSvelte : waitForReact;
  const portaledValues: Array<string> = [];

  for (const row of rows) {
    const axisValue = row.getAttribute(axisAttr);
    const trigger = row.querySelector<HTMLElement>("button");
    expect(axisValue, `${context} axis row missing value`).toBeTruthy();
    expect(trigger, `${context} ${axisValue} trigger missing`).toBeTruthy();

    if (runtime === "React") {
      await act(async () => fireEvent.click(trigger!));
    } else {
      fireEvent.click(trigger!);
    }
    await waitFor(() => {
      const overlay = document.querySelector<HTMLElement>(selector);
      expect(overlay, `${context} ${axisValue} overlay missing`).toBeTruthy();
      expect(overlay!.getAttribute(attr), `${context} ${axisValue} overlay value`).toBe(axisValue);
    });
    portaledValues.push(axisValue!);

    const dismiss = document.querySelector<HTMLElement>(
      'button[aria-label^="Dismiss "], .poodle-command-palette__overlay, [aria-label="Close command palette"]',
    );
    expect(dismiss, `${context} ${axisValue} dismiss control missing`).toBeTruthy();
    if (runtime === "React") {
      await act(async () => fireEvent.click(dismiss!));
    } else {
      fireEvent.click(dismiss!);
    }
    await waitFor(() => expect(document.querySelectorAll(selector).length).toBe(0));
  }

  expect(portaledValues, `${context} rendered portaled component axis values`).toEqual([
    ...expected,
  ]);
}

/** Existing examples-only routes that intentionally render without
 *  SpecimenLayout. Every other census route is required to wrap its Examples
 *  in SpecimenLayout; if any route below adopts SpecimenLayout, remove it here
 *  so the exception list only shrinks. */
const LAYOUT_FREE_ROUTES = new Set([
  "box",
  "debug-dialog",
  "detail-shell",
  "embed-preview",
  "field-set",
  "form-layout",
  "grid",
  "hover-card",
  "icon-provider",
  "inline-list-section",
  "list-card-counter",
  "list-container",
  "list-grid",
  "listbox",
  "media-thumbnail",
  "meta-bar",
  "meta-item",
  "page-loading",
  "pagination-summary",
  "popover",
  "region",
  "remediation-banner",
  "resize-handle",
  "scroll-shell",
  "separator",
  "settings-shell",
  "skeleton",
  "spacer",
  "stack",
  "state-tile",
  "surface",
  "text-link",
  "time-ago",
  "validation-summary",
]);

/** The SpecimenLayout's own tab buttons — scoped to the layout's tab strip so
 *  Tabs nested inside specimen content (e.g. the `tabs` route's own examples)
 *  can't pollute the census. */
function tabButtons(root: ParentNode): Array<HTMLElement> {
  const layout = root.querySelector(".poodle-specimen-layout");
  const strip = layout?.querySelector(".poodle-tabs") ?? root;
  return [...strip.querySelectorAll<HTMLElement>("button.poodle-tabs__tab")];
}

function tabLabels(root: ParentNode): Array<string> {
  return tabButtons(root)
    .map((button) => button.querySelector(".poodle-tabs__label")?.textContent?.trim() ?? "")
    .filter(Boolean);
}

async function clickTab(
  root: ParentNode,
  label: string,
  runtime: "Svelte" | "React",
): Promise<boolean> {
  const button = tabButtons(root).find(
    (candidate) => candidate.querySelector(".poodle-tabs__label")?.textContent?.trim() === label,
  );
  if (!button) {
    return false;
  }
  if (runtime === "React") {
    // The tabs machine flushes its transition in a microtask; the async act
    // drains it so the pane re-renders inside act, not after the test exits.
    await act(async () => {
      fireEvent.click(button);
    });
    await waitForReact(() => expect(button.getAttribute("aria-selected")).toBe("true"), {
      timeout: 10_000,
      interval: 50,
    });
  } else {
    fireEvent.click(button);
    await waitForSvelte(() => expect(button.getAttribute("aria-selected")).toBe("true"));
  }
  return true;
}

/** The active axis pane has rendered evidence. React wraps each renderer
 *  output in a `<span>` (an empty span means a null render); Svelte emits
 *  nothing for null renders, so any element there is evidence. Overlays
 *  (Dialog/Drawer/AlertDialog) portal outside the layout. */
function axisPaneHasEvidence(): boolean {
  const variants = [
    ...document.querySelectorAll<HTMLElement>(".poodle-specimen-layout__variants > *"),
  ];
  const inPane = variants.some((child) => {
    if (
      child.tagName === "SPAN" &&
      child.childElementCount === 0 &&
      (child.textContent ?? "").trim() === ""
    ) {
      return false;
    }
    return true;
  });
  if (inPane) {
    return true;
  }
  const portaled = [...document.querySelectorAll<HTMLElement>("body .poodle-dialog")];
  return portaled.some(
    (node) => node.childElementCount > 0 || (node.textContent ?? "").trim() !== "",
  );
}

async function awaitPaneEvidence(runtime: "Svelte" | "React"): Promise<void> {
  const waitFor = runtime === "Svelte" ? waitForSvelte : waitForReact;
  // The heavy icon matrices can take longer than waitFor's 1s default when the
  // full suite shares the worker; give the pane time to flush.
  await waitFor(() => expect(axisPaneHasEvidence()).toBe(true), { timeout: 10_000, interval: 50 });
}

function renderSvelteSpecimen(slug: string) {
  return SCENE_SLUGS.has(slug)
    ? renderSvelte(AxisSceneFixture, { props: { slug } })
    : renderSvelte(PilotSpecimenHarness, {
        props: { specimen: requireValue(svelteMap[slug], "Svelte specimen registration") },
      });
}

function renderReactSpecimen(slug: string) {
  const element = SCENE_SLUGS.has(slug)
    ? createElement(ReactSceneSpecimen, { slug })
    : createElement(requireValue(reactMap[slug], "React specimen registration"));
  return renderReact(createElement(IconProvider, { icons: parityIcons }, element));
}

/** Assert the full tab contract for one route in one runtime and return the
 *  observed tab set plus whether the page uses SpecimenLayout (demo pages
 *  like error-boundary render no layout and therefore no tabs). */
async function assertRoute(
  runtime: "Svelte" | "React",
  slug: string,
): Promise<{ tabs: Array<string>; hasLayout: boolean } | null> {
  if (runtime === "Svelte") {
    renderSvelteSpecimen(slug);
  } else {
    renderReactSpecimen(slug);
  }

  const layout = document.querySelector(".poodle-specimen-layout");
  const tabs = tabLabels(document);
  if (!layout) {
    // A demo page (e.g. error-boundary) renders no SpecimenLayout at all.
    return tabs.length === 0 ? { tabs, hasLayout: false } : null;
  }

  const eligibility = requireValue(
    ELIGIBILITY[slug.replaceAll("-", "")],
    `axis eligibility for ${slug}`,
  );
  const expected = ["Examples"];
  if (eligibility.size) {
    expected.push("Sizes");
  }
  if (eligibility.density) {
    expected.push("Densities");
  }

  const sizeAxis = expectedSizeAxis(slug);
  const densityAxis = expectedDensityAxis(slug);

  for (const label of expected.slice(1)) {
    const clicked = await clickTab(document, label, runtime);
    if (!clicked) {
      return null;
    }
    if (label === "Sizes" && sizeAxis) {
      assertOrderedAxisRows("data-axis-size", sizeAxis, `${slug} (${runtime})`);
      await assertComponentAxisValues(runtime, slug, "data-size", sizeAxis, `${slug} (${runtime})`);
    } else if (label === "Densities" && densityAxis) {
      assertOrderedAxisRows("data-axis-density", densityAxis, `${slug} (${runtime})`);
      await assertComponentAxisValues(
        runtime,
        slug,
        "data-density",
        densityAxis,
        `${slug} (${runtime})`,
      );
    } else {
      await awaitPaneEvidence(runtime);
    }
    await clickTab(document, "Examples", runtime);
  }
  return { tabs, hasLayout: true };
}

describe("SpecimenLayout axis-tab hardening", () => {
  it("shows only Examples when no axis renderer is supplied (Svelte)", () => {
    renderSvelte(AxisHelperNoRenderers);
    expect(tabLabels(document)).toEqual(["Examples"]);
    cleanupSvelte();
  });

  it("shows only Examples when no axis renderer is supplied (React)", () => {
    renderReact(
      <SpecimenLayout>
        <p>examples content</p>
      </SpecimenLayout>,
    );
    expect(tabLabels(document)).toEqual(["Examples"]);
    cleanupReact();
  });

  it("exposes only the matching tab for a supplied sizes renderer (Svelte)", async () => {
    renderSvelte(AxisHelperSizesOnly);
    expect(tabLabels(document)).toEqual(["Examples", "Sizes"]);
    await clickTab(document, "Sizes", "Svelte");
    assertOrderedAxisRows("data-axis-size", [...DEFAULT_CONTROL_SIZES]);
    cleanupSvelte();
  });

  it("exposes only the matching tab for a supplied sizes renderer (React)", async () => {
    renderReact(
      <SpecimenLayout sizes={(size) => <p data-size={size}>size {size}</p>}>
        <p>examples content</p>
      </SpecimenLayout>,
    );
    expect(tabLabels(document)).toEqual(["Examples", "Sizes"]);
    await clickTab(document, "Sizes", "React");
    assertOrderedAxisRows("data-axis-size", [...DEFAULT_CONTROL_SIZES]);
    cleanupReact();
  });

  it("exposes only the matching tab for a supplied densities renderer (Svelte)", async () => {
    renderSvelte(AxisHelperDensitiesOnly);
    expect(tabLabels(document)).toEqual(["Examples", "Densities"]);
    await clickTab(document, "Densities", "Svelte");
    assertOrderedAxisRows("data-axis-density", [...DEFAULT_CONTROL_DENSITIES]);
    cleanupSvelte();
  });

  it("exposes only the matching tab for a supplied densities renderer (React)", async () => {
    renderReact(
      <SpecimenLayout densities={(density) => <p data-density={density}>density {density}</p>}>
        <p>examples content</p>
      </SpecimenLayout>,
    );
    expect(tabLabels(document)).toEqual(["Examples", "Densities"]);
    await clickTab(document, "Densities", "React");
    assertOrderedAxisRows("data-axis-density", [...DEFAULT_CONTROL_DENSITIES]);
    cleanupReact();
  });

  it("lets showSizes/showDensities hide a supplied renderer (Svelte)", () => {
    renderSvelte(AxisHelperHiddenRenderers);
    expect(tabLabels(document)).toEqual(["Examples"]);
    cleanupSvelte();
  });

  it("lets showSizes/showDensities hide a supplied renderer (React)", () => {
    renderReact(
      <SpecimenLayout
        showSizes={false}
        showDensities={false}
        sizes={(size) => <p>{size}</p>}
        densities={(d) => <p>{d}</p>}
      >
        <p>examples content</p>
      </SpecimenLayout>,
    );
    expect(tabLabels(document)).toEqual(["Examples"]);
    cleanupReact();
  });

  it("fails when a sizes snippet skips advertised axis steps", async () => {
    renderSvelte(AxisHelperPartialSizes);
    await clickTab(document, "Sizes", "Svelte");
    const variants = document.querySelector(".poodle-specimen-layout__variants");
    const rows = [
      ...variants!.querySelectorAll<HTMLElement>(
        ".poodle-specimen-layout__variant[data-axis-size]",
      ),
    ];
    expect(rows.map((row) => row.getAttribute("data-axis-size"))).toEqual([
      ...DEFAULT_CONTROL_SIZES,
    ]);
    expect(rows.some((row) => !variantRowHasEvidence(row))).toBe(true);
    cleanupSvelte();
  });

  it("rejects non-empty rows that collapse every component to one size", async () => {
    renderReact(
      <SpecimenLayout sizes={() => <p data-size="xs">collapsed size</p>}>
        <p>examples content</p>
      </SpecimenLayout>,
    );
    await clickTab(document, "Sizes", "React");
    assertOrderedAxisRows("data-axis-size", [...DEFAULT_CONTROL_SIZES]);
    await expect(
      assertComponentAxisValues(
        "React",
        "collapsed-fixture",
        "data-size",
        [...DEFAULT_CONTROL_SIZES],
        "collapsed fixture",
      ),
    ).rejects.toThrowError();
    cleanupReact();
  });
});

describe("authored-scene tab projection", () => {
  it("renders Avatar size-only across xs..xl in both runtimes", async () => {
    document.body.innerHTML = "";
    renderSvelte(AxisSceneFixture, { props: { slug: "avatar" } });
    expect(tabLabels(document)).toEqual(["Examples", "Sizes"]);
    await clickTab(document, "Sizes", "Svelte");
    assertOrderedAxisRows("data-axis-size", [...DEFAULT_CONTROL_SIZES]);
    expect(orderedComponentAxisValues("data-size")).toEqual([...DEFAULT_CONTROL_SIZES]);
    cleanupSvelte();

    renderReact(createElement(ReactSceneSpecimen, { slug: "avatar" }));
    expect(tabLabels(document)).toEqual(["Examples", "Sizes"]);
    await clickTab(document, "Sizes", "React");
    assertOrderedAxisRows("data-axis-size", [...DEFAULT_CONTROL_SIZES]);
    expect(orderedComponentAxisValues("data-size")).toEqual([...DEFAULT_CONTROL_SIZES]);
    cleanupReact();
  });

  it("renders only the declared tabs for Avatar through SceneSpecimen in both runtimes", async () => {
    renderSvelte(AxisSceneFixture, { props: { slug: "avatar" } });
    expect(tabLabels(document)).toEqual(["Examples", "Sizes"]);
    cleanupSvelte();

    renderReact(createElement(ReactSceneSpecimen, { slug: "avatar" }));
    expect(tabLabels(document)).toEqual(["Examples", "Sizes"]);
    cleanupReact();
  });

  it("keeps the full tab set for scenes that still declare both axes", () => {
    renderSvelte(AxisSceneFixture, { props: { slug: "callout" } });
    expect(tabLabels(document)).toEqual(["Examples", "Sizes", "Densities"]);
    cleanupSvelte();

    renderReact(createElement(ReactSceneSpecimen, { slug: "callout" }));
    expect(tabLabels(document)).toEqual(["Examples", "Sizes", "Densities"]);
    cleanupReact();
  });

  it("renders every declared EmptyState size value in both runtimes", async () => {
    document.body.innerHTML = "";
    renderSvelte(AxisSceneFixture, { props: { slug: "empty-state" } });
    await clickTab(document, "Sizes", "Svelte");
    assertOrderedAxisRows("data-axis-size", ["default", "compact"]);
    expect(orderedComponentAxisValues("data-size")).toEqual(["default", "compact"]);
    cleanupSvelte();

    renderReact(createElement(ReactSceneSpecimen, { slug: "empty-state" }));
    await clickTab(document, "Sizes", "React");
    assertOrderedAxisRows("data-axis-size", ["default", "compact"]);
    expect(orderedComponentAxisValues("data-size")).toEqual(["default", "compact"]);
    cleanupReact();
  });

  it("normalizes a retained tab when the next scene drops it (Callout Densities → Avatar)", async () => {
    // The preview reuses one SceneSpecimen instance across slugs; navigate it
    // while a tab the next scene no longer provides is active.
    renderSvelte(AxisSceneSwitch);
    await clickTab(document, "Densities", "Svelte");
    await awaitPaneEvidence("Svelte");
    const svelteSwitch = [...document.querySelectorAll<HTMLElement>("button")].find(
      (button) => button.textContent?.trim() === "navigate to avatar",
    );
    expect(svelteSwitch).toBeTruthy();
    fireEvent.click(svelteSwitch!);
    await waitForSvelte(() => expect(tabLabels(document)).toEqual(["Examples", "Sizes"]));
    const svelteExamples = [
      ...document.querySelectorAll<HTMLElement>("button.poodle-tabs__tab"),
    ].find(
      (button) => button.querySelector(".poodle-tabs__label")?.textContent?.trim() === "Examples",
    );
    expect(svelteExamples?.getAttribute("aria-selected")).toBe("true");
    expect(
      (document.querySelector(".poodle-specimen-layout__content")?.textContent ?? "").trim(),
    ).not.toBe("");
    cleanupSvelte();

    const reactView = renderReact(createElement(ReactSceneSpecimen, { slug: "callout" }));
    await clickTab(document, "Densities", "React");
    await awaitPaneEvidence("React");
    reactView.rerender(createElement(ReactSceneSpecimen, { slug: "avatar" }));
    expect(tabLabels(document)).toEqual(["Examples", "Sizes"]);
    const reactExamples = [
      ...document.querySelectorAll<HTMLElement>("button.poodle-tabs__tab"),
    ].find(
      (button) => button.querySelector(".poodle-tabs__label")?.textContent?.trim() === "Examples",
    );
    expect(reactExamples?.getAttribute("aria-selected")).toBe("true");
    expect(
      (document.querySelector(".poodle-specimen-layout__content")?.textContent ?? "").trim(),
    ).not.toBe("");
    cleanupReact();
  });
});

/** The four overlay routes must present their axes through one-at-a-time
 *  triggers: mounting the pane must not stack modals, opening a step must
 *  leave exactly one overlay, and returning to Examples or unmounting must
 *  restore body scroll. */
async function assertOverlayAxisLifecycle(
  runtime: "Svelte" | "React",
  slug: string,
  selector: string,
  triggerLabel: string,
  backdropLabel: string,
): Promise<void> {
  const waitFor = runtime === "Svelte" ? waitForSvelte : waitForReact;
  if (runtime === "Svelte") {
    renderSvelteSpecimen(slug);
  } else {
    renderReactSpecimen(slug);
  }

  await clickTab(document, "Sizes", runtime);
  assertOrderedAxisRows("data-axis-size", [...DEFAULT_CONTROL_SIZES]);

  // The pane renders triggers, not stacked open modals.
  await waitFor(() => expect(document.querySelectorAll(selector).length).toBe(0));

  const trigger = [...document.querySelectorAll<HTMLElement>("button")].find(
    (button) => (button.textContent ?? "").trim() === triggerLabel,
  );
  expect(trigger, `${slug} (${runtime}) axis trigger not found`).toBeTruthy();
  if (runtime === "React") {
    await act(async () => {
      fireEvent.click(trigger!);
    });
  } else {
    fireEvent.click(trigger!);
  }
  await waitFor(() => {
    const overlays = [...document.querySelectorAll<HTMLElement>(selector)];
    expect(overlays.length).toBe(1);
    expect((overlays[0]?.textContent ?? "").trim()).not.toBe("");
  });

  const backdrop = document.querySelector<HTMLElement>(`button[aria-label="${backdropLabel}"]`);
  expect(backdrop, `${slug} (${runtime}) backdrop not found`).toBeTruthy();
  if (runtime === "React") {
    await act(async () => {
      fireEvent.click(backdrop!);
    });
  } else {
    fireEvent.click(backdrop!);
  }
  await waitFor(() => expect(document.querySelectorAll(selector).length).toBe(0));

  await clickTab(document, "Examples", runtime);
  expect(
    document.body.style.overflow,
    `${slug} (${runtime}) scroll locked after tab exit`,
  ).not.toBe("hidden");

  if (runtime === "Svelte") {
    cleanupSvelte();
  } else {
    cleanupReact();
  }
  expect(document.body.style.overflow, `${slug} (${runtime}) scroll locked after unmount`).not.toBe(
    "hidden",
  );
}

describe("overlay axes open one at a time", () => {
  const OVERLAY_ROUTES = [
    ["dialog", ".poodle-dialog", "Open xs dialog", "Dismiss dialog backdrop"],
    ["alert-dialog", ".poodle-dialog", "Open xs dialog", "Dismiss dialog backdrop"],
    ["form-dialog", ".poodle-dialog", "Open xs dialog", "Dismiss dialog backdrop"],
    ["drawer", ".poodle-drawer", "Open xs drawer", "Dismiss drawer backdrop"],
  ] as const;

  for (const [slug, selector, triggerLabel, backdropLabel] of OVERLAY_ROUTES) {
    it(`${slug} mounts triggers only, opens one overlay, and restores scroll`, async () => {
      document.body.innerHTML = "";
      await assertOverlayAxisLifecycle("Svelte", slug, selector, triggerLabel, backdropLabel);
      await assertOverlayAxisLifecycle("React", slug, selector, triggerLabel, backdropLabel);
    });
  }
});

describe(`web axis census (${ROUTES.length} routes)`, () => {
  it("covers the full catalogue denominator across both specimen registries", () => {
    const svelteSlugs = new Set(Object.keys(svelteMap));
    const reactSlugs = new Set(Object.keys(reactMap));
    expect([...reactSlugs].sort()).toEqual([...svelteSlugs].sort());
    expect(new Set(ROUTES).size).toBe(ROUTES.length);
    for (const slug of ROUTES) {
      expect(svelteSlugs.has(slug), `${slug} missing from Svelte specimen registry`).toBe(true);
      expect(reactSlugs.has(slug), `${slug} missing from React specimen registry`).toBe(true);
    }
  });

  // At load averages of 44–113, `icon` took 39.6s; its 60s budget leaves 20.4s
  // headroom because its specimen renders the full icon grid.
  it.each(CENSUS_ROUTES)(
    "%s reports only eligible axis tabs in both runtimes",
    async (slug) => {
      const disagreements: Array<string> = [];

      try {
        document.body.innerHTML = "";
        const eligibility = requireValue(
          ELIGIBILITY[slug.replaceAll("-", "")],
          `axis eligibility for ${slug}`,
        );
        expect(eligibility, `${slug}: component source not found`).toBeTruthy();

        let svelteResult: Awaited<ReturnType<typeof assertRoute>>;
        try {
          svelteResult = await assertRoute("Svelte", slug);
        } finally {
          cleanupSvelte();
        }

        let reactResult: Awaited<ReturnType<typeof assertRoute>>;
        try {
          reactResult = await assertRoute("React", slug);
        } finally {
          cleanupReact();
        }

        if (!svelteResult || !reactResult) {
          disagreements.push(`${slug}: route could not be exercised`);
        } else {
          const { tabs: svelteTabs, hasLayout: svelteLayout } = svelteResult;
          const { tabs: reactTabs, hasLayout: reactLayout } = reactResult;

          const expectLayout = !LAYOUT_FREE_ROUTES.has(slug);

          if (svelteLayout !== reactLayout) {
            disagreements.push(`${slug} layout drift: Svelte=${svelteLayout} React=${reactLayout}`);
          }
          if (svelteLayout !== expectLayout || reactLayout !== expectLayout) {
            disagreements.push(
              `${slug} layout expectation mismatch: expected=${expectLayout} Svelte=${svelteLayout} React=${reactLayout}`,
            );
          }
          if (JSON.stringify(reactTabs) !== JSON.stringify(svelteTabs)) {
            disagreements.push(
              `${slug} runtime drift: ${JSON.stringify(svelteTabs)} vs ${JSON.stringify(reactTabs)}`,
            );
          }

          // Expectations are derived independently of the rendered page: every
          // census route outside LAYOUT_FREE_ROUTES requires SpecimenLayout (and
          // its Examples tab), and any route taking size/density requires those
          // axis tabs even if it omits SpecimenLayout.
          const expected: Array<string> = [];
          if (expectLayout) {
            expected.push("Examples");
          }
          if (eligibility.size) {
            expected.push("Sizes");
          }
          if (eligibility.density) {
            expected.push("Densities");
          }
          if (JSON.stringify(svelteTabs) !== JSON.stringify(expected)) {
            disagreements.push(
              `${slug} (Svelte): ${JSON.stringify(svelteTabs)} ≠ ${JSON.stringify(expected)}`,
            );
          }
          if (JSON.stringify(reactTabs) !== JSON.stringify(expected)) {
            disagreements.push(
              `${slug} (React): ${JSON.stringify(reactTabs)} ≠ ${JSON.stringify(expected)}`,
            );
          }
        }
      } finally {
        document.body.innerHTML = "";
      }

      expect(disagreements, disagreements.join("\n")).toEqual([]);
    },
    60_000,
  );

  it("keeps toolbar and error-boundary on contract despite their designed noise", async () => {
    // ToolbarSpecimen renders icons missing from the fixture set and
    // ErrorBoundarySpecimen demonstrates a caught throw; both log to
    // console.error by design. Detach the suite's error guard for this test
    // only — the tab contract below is still asserted.
    vi.restoreAllMocks();
    document.body.innerHTML = "";

    const toolbarTabs = await assertRoute("Svelte", "toolbar");
    expect(toolbarTabs).toEqual({ tabs: ["Examples", "Sizes", "Densities"], hasLayout: true });
    cleanupSvelte();

    const toolbarReactTabs = await assertRoute("React", "toolbar");
    expect(toolbarReactTabs).toEqual({ tabs: ["Examples", "Sizes", "Densities"], hasLayout: true });
    cleanupReact();

    const boundaryTabs = await assertRoute("Svelte", "error-boundary");
    expect(boundaryTabs).toEqual({ tabs: [], hasLayout: false });
    cleanupSvelte();

    const boundaryReactTabs = await assertRoute("React", "error-boundary");
    expect(boundaryReactTabs).toEqual({ tabs: [], hasLayout: false });
    cleanupReact();
  });
});
