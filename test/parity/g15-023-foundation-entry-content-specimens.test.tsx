import { requireValue } from "../fixtures/require-value";
import {
  cleanup as cleanupReact,
  fireEvent as fireEventReact,
  render as renderReact,
  waitFor as waitForReact,
} from "@testing-library/react";
import {
  cleanup as cleanupSvelte,
  fireEvent as fireEventSvelte,
  render as renderSvelte,
  waitFor as waitForSvelte,
} from "@testing-library/svelte";
import { parityIcons } from "../fixtures/parity-icons";
import { createElement } from "react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";

import { IconProvider } from "../../packages/react/components/src";
import { specimenMap as reactMap } from "../../packages/react/preview/src/gallery/specimen-map";
import { specimenMap as svelteMap } from "../../packages/svelte/preview/src/specimens/registry";
import PilotSpecimenHarness from "../../packages/svelte/preview/test/PilotSpecimenHarness.svelte";
import { readNativeSpecimenSource } from "./native-specimen-source";

/**
 * `g15.023` curates the foundation entry, content, and status family.
 * GPUI teaches the same ordered intent from deterministic source evidence
 * until `g15.026` owns mounted native page probing.
 */

interface Page {
  slug: string;
  gpui?: string;
  expected: Array<string>;
  /** GPUI may shorten a no-op caption; omit when it matches `expected`. */
  gpuiExpected?: Array<string>;
}

const PAGES: Array<Page> = [
  {
    slug: "card",
    gpui: "card_specimen",
    expected: ["Default variant", "Outlined variant", "Elevated variant", "Interactive"],
  },
  {
    slug: "detail-item",
    gpui: "detail_item_specimen",
    expected: [
      "Inline layout (default)",
      "With description",
      "With action slot",
      "With value slot",
      "Stacked layout",
      "Surface presentation",
    ],
  },
  {
    slug: "drag-number-field",
    expected: [
      "Default",
      "Integer step",
      "Formatted dB",
      "Coarse / fine drag (Shift)",
      "Direct entry (click)",
      "Keyboard bounds (Home / End)",
      "Negative range",
      "Disabled",
    ],
    gpuiExpected: [
      "Default",
      "Integer step",
      "Formatted dB",
      "Coarse / fine drag",
      "Direct entry",
      "Keyboard bounds",
      "Negative range",
      "Disabled",
    ],
  },
  {
    slug: "empty-state",
    gpui: "empty_state",
    expected: ["Neutral", "Search", "First run", "Compact custom visual"],
    gpuiExpected: ["Neutral", "Search", "First run", "Compact"],
  },
  {
    slug: "eyebrow",
    gpui: "eyebrow",
    expected: [
      "Above a page title",
      "Primitive category",
      "Composite category",
      "Semantic heading",
    ],
  },
  {
    slug: "meter",
    gpui: "meter",
    expected: [
      "Default usage",
      "Threshold states",
      "Custom range",
      "Ring shape and readout",
      "Ring tones",
    ],
  },
  {
    slug: "ref-select",
    gpui: "ref_select_specimen",
    expected: [
      "Branch and tag selection",
      "Search and no matches",
      "Loading and short-list search",
      "Trigger presentation",
      "Selection states",
    ],
  },
  {
    slug: "skeleton",
    gpui: "skeleton",
    expected: [
      "Basic shapes",
      "Preset: avatar-line",
      "Preset: list-item (×3)",
      "Preset: table-row (×3)",
      "Preset: card",
      "Preset: detail-section",
      "Static (no animation)",
    ],
  },
  {
    slug: "split-button",
    gpui: "split_button",
    expected: [
      "Save split action",
      "Secondary export",
      "Intent tones",
      "Loading and disabled states",
    ],
  },
  {
    slug: "text-input",
    gpui: "text_input",
    expected: [
      "Default field",
      "Validation and async availability",
      "Search input",
      "Prefix and suffix",
      "Multiline",
      "Disabled",
    ],
  },
];

function collect(source: string, pattern: RegExp): Array<string> {
  return [...source.matchAll(pattern)].map((match) => match[1]!);
}

function gpuiCaptions(page: Page): Array<string> {
  const source = readNativeSpecimenSource(page);
  if (page.slug === "drag-number-field") {
    const block = source.match(/fn drag_number_field_examples[\s\S]*?fn envelope/)?.[0];
    expect(block, "drag_number_field_examples not found").toBeTruthy();
    return collect(block!, /\(\s*"([^"]+)",\s*vec!\[/g);
  }

  const examplesMatch = source.match(/\n\s*specimen_layout\(/);
  const examples = examplesMatch ? source.slice(0, examplesMatch.index) : source;

  const grouped = collect(
    examples,
    /\bgroup(?:_block)?\(\s*(?:(?:&?theme|state)[^,]*,\s*)?"([^"]+)"/g,
  );
  if (grouped.length > 0) {
    return grouped;
  }

  const sections = collect(examples, /\bsection\(\s*"([^"]+)"/g);
  if (sections.length > 0) {
    return sections;
  }

  return collect(examples, /EyebrowSpec::new\(\)\s*\.with_content\("([^"]+)"\)/g);
}

function renderReactSpecimen(
  Specimen: ComponentType<{ slug?: string }>,
  props?: { slug?: string },
) {
  return renderReact(
    createElement(IconProvider, { icons: parityIcons }, createElement(Specimen, props)),
  );
}

function groupByCaption(caption: string): HTMLElement {
  const group = [...document.querySelectorAll<HTMLElement>(".poodle-specimen-group")].find(
    (candidate) =>
      (candidate.querySelector("[class*=eyebrow]")?.textContent ?? "").trim() === caption,
  );
  expect(group, `no specimen group captioned "${caption}"`).toBeTruthy();
  return requireValue(group, `specimen group ${caption}`);
}

async function assertSlugAvailability(runtime: "svelte" | "react"): Promise<void> {
  const validation = groupByCaption("Validation and async availability");
  expect(validation.textContent).toContain("Please enter a valid email address.");
  const email = validation.querySelector<HTMLInputElement>("#email-field");
  if (!email) {
    throw new Error("Missing fixture element: email");
  }
  expect(email, `${runtime} email field`).toBeTruthy();
  if (runtime === "svelte") {
    await fireEventSvelte.input(email, { target: { value: "you@example.com" } });
  } else {
    fireEventReact.change(email, { target: { value: "you@example.com" } });
  }
  expect(validation.textContent).not.toContain("Please enter a valid email address.");

  const slug = validation.querySelector<HTMLInputElement>("#slug-field");
  if (!slug) {
    throw new Error("Missing fixture element: slug");
  }
  expect(slug, `${runtime} async slug field`).toBeTruthy();
  const slugRoot = slug.closest<HTMLElement>(".poodle-text-input");
  if (!slugRoot) {
    throw new Error("Missing fixture element: slugRoot");
  }
  expect(slugRoot, `${runtime} slug root`).toBeTruthy();
  expect(slugRoot.querySelector(".poodle-text-input__affix--prefix")).toBeNull();

  if (runtime === "svelte") {
    await fireEventSvelte.input(slug, { target: { value: "northstar" } });
  } else {
    fireEventReact.change(slug, { target: { value: "northstar" } });
  }
  expect(slugRoot.getAttribute("data-validation-state")).toBe("pending");

  const waitFor = runtime === "svelte" ? waitForSvelte : waitForReact;
  await waitFor(() => {
    expect(slugRoot.getAttribute("data-validation-state")).toBe("invalid");
  });
  expect(validation.textContent).toMatch(/already in use|not available/i);
}

describe("g15.023 foundation entry, content, and status specimens", () => {
  for (const page of PAGES) {
    describe(page.slug, () => {
      it("teaches the same ordered sections in GPUI", () => {
        expect(gpuiCaptions(page)).toEqual(page.gpuiExpected ?? page.expected);
      });
    });
  }

  it("teaches Eyebrow's four semantic uses", () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap.eyebrow, "Svelte specimen registration") },
    });
    const composite = groupByCaption("Composite category");
    expect(composite.textContent).toContain("Composite");
    expect(composite.textContent).toContain("DataTable");
    const heading = groupByCaption("Semantic heading").querySelector("h3, h2, h4");
    expect(heading, "semantic heading element").toBeTruthy();
    expect(heading!.textContent).toContain("Semantic section heading");
    cleanupSvelte();
  });

  it("pairs Meter thresholds, keeps ring teaching, and uses a ring Sizes pane", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap.meter, "Svelte specimen registration") },
    });
    const thresholds = groupByCaption("Threshold states");
    expect(thresholds.querySelectorAll(".poodle-meter").length).toBe(2);
    expect(thresholds.textContent).toMatch(/above high/);
    expect(thresholds.textContent).toMatch(/within normal/);

    const rings = groupByCaption("Ring shape and readout").querySelectorAll(
      '.poodle-meter[data-shape="ring"]',
    );
    expect(rings.length).toBe(3);
    expect([...rings].some((meter) => meter.getAttribute("data-level") === "high")).toBe(true);
    expect(
      [...rings].some(
        (meter) => meter.querySelector(".poodle-meter__value") || meter.textContent?.includes("64"),
      ),
    ).toBe(true);

    const tones = groupByCaption("Ring tones").querySelectorAll('.poodle-meter[data-shape="ring"]');
    expect(tones.length).toBe(5);

    const sizesTab = [...document.querySelectorAll<HTMLButtonElement>("button, [role='tab']")].find(
      (tab) => /sizes/i.test(tab.textContent ?? ""),
    );
    expect(sizesTab, "Meter Sizes tab").toBeTruthy();
    await fireEventSvelte.click(sizesTab!);
    const sizeRings = document.querySelectorAll('.poodle-meter[data-shape="ring"]');
    expect(sizeRings.length).toBeGreaterThanOrEqual(5);
    cleanupSvelte();

    const gpui = readNativeSpecimenSource({ slug: "meter" });
    expect(gpui).toMatch(/MeterShape::Ring/);
    expect(gpui).toMatch(/with_show_value\(true\)/);
    expect(gpui).toMatch(/MeterTone::Warning/);
    expect(gpui).toMatch(/\.with_shape\(MeterShape::Ring\)[\s\S]*\.with_size\(size\)/);
  });

  it("keeps RefSelect host-driven search and selection states live", () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["ref-select"], "Svelte specimen registration") },
    });
    const search = groupByCaption("Search and no matches");
    expect(search.textContent).toMatch(/Query:/);
    expect(search.textContent).toMatch(/no matches/i);
    const branch = groupByCaption("Branch and tag selection");
    expect(branch.textContent).toMatch(/Selected:/);
    const selection = groupByCaption("Selection states");
    expect(selection.querySelectorAll("[aria-disabled='true'], [disabled]").length).toBeGreaterThan(
      0,
    );
    cleanupSvelte();
  });

  it("keeps Select's retained modes live", () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap.select, "Svelte specimen registration") },
    });
    const native = groupByCaption("Native select");
    const trigger = native.querySelector<HTMLElement>("select, button, [role='combobox']");
    if (!trigger) {
      throw new Error("Missing fixture element: trigger");
    }
    expect(trigger, "native select trigger").toBeTruthy();
    const search = groupByCaption("Search and freeform entry");
    expect(
      search.querySelectorAll("button, [role='combobox'], input").length,
    ).toBeGreaterThanOrEqual(2);
    const rich = groupByCaption("Rich and grouped options");
    expect(rich.textContent).toMatch(/Choose a food|Custom country/);
    cleanupSvelte();
  });

  it("updates SplitButton last-action feedback in both web runtimes", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["split-button"], "Svelte specimen registration") },
    });
    const save = groupByCaption("Save split action").querySelector<HTMLButtonElement>(
      ".poodle-split-button__primary, .poodle-button",
    );
    if (!save) {
      throw new Error("Missing fixture element: save");
    }
    expect(save, "save primary").toBeTruthy();
    await fireEventSvelte.click(save);
    expect(document.body.textContent).toContain("Last action: Save");
    cleanupSvelte();

    renderReactSpecimen(requireValue(reactMap["split-button"], "React specimen registration"));
    const reactSave = groupByCaption("Save split action").querySelector<HTMLButtonElement>(
      ".poodle-split-button__primary, .poodle-button",
    );
    if (!reactSave) {
      throw new Error("Missing fixture element: reactSave");
    }
    fireEventReact.click(reactSave);
    expect(document.body.textContent).toContain("Last action: Save");
    cleanupReact();
  });

  it("keeps TextInput invalid, valid, pending, search, affix, multiline, and disabled evidence", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["text-input"], "Svelte specimen registration") },
    });
    await assertSlugAvailability("svelte");
    expect(groupByCaption("Search input").querySelector('input[type="search"]')).toBeTruthy();
    const affix = groupByCaption("Prefix and suffix");
    expect(affix.textContent).toMatch(/\$/);
    expect(affix.textContent).toMatch(/USD/);
    expect(groupByCaption("Multiline").querySelector("textarea")).toBeTruthy();
    expect(
      groupByCaption("Disabled").querySelector("input[disabled], textarea[disabled]"),
    ).toBeTruthy();
    cleanupSvelte();

    renderReactSpecimen(requireValue(reactMap["text-input"], "React specimen registration"));
    await assertSlugAvailability("react");
    cleanupReact();
  });
});
