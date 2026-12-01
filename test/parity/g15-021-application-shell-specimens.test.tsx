import { requireValue } from "../fixtures/require-value";
import {
  cleanup as cleanupReact,
  fireEvent as fireEventReact,
  render as renderReact,
} from "@testing-library/react";
import {
  cleanup as cleanupSvelte,
  fireEvent as fireEventSvelte,
  render as renderSvelte,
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
 * `g15.021` curates the application-shell family to the outline's section
 * budget, wires decorative controls, and maps HistoryCenter fixture IDs to
 * reader language. Caption order and Svelte/React equality are pinned exactly;
 * behavior assertions cover the stories the captions claim.
 */

/** Captions a reader can actually see on the Examples tab, in DOM order. */
function captions(): Array<string> {
  return [...document.querySelectorAll<HTMLElement>(".poodle-specimen-group")].map((group) =>
    (group.querySelector("[class*=eyebrow]")?.textContent ?? "").trim(),
  );
}

interface Page {
  slug: string;
  gpui: string;
  expected: Array<string>;
}

const PAGES: Array<Page> = [
  {
    slug: "action-discovery-panel",
    gpui: "action_discovery_panel",
    expected: [
      "Grouped actions",
      "Descriptions, badges, and shortcuts",
      "Loading and empty states",
    ],
  },
  {
    slug: "detail-section",
    gpui: "detail_section_specimen",
    expected: ["Project details", "Section actions", "Described detail rows", "Two-column details"],
  },
  {
    slug: "detail-section-group",
    gpui: "detail_section_group_specimen",
    expected: ["Grid layout", "Stack layout", "Column cap"],
  },
  {
    slug: "detail-shell",
    gpui: "detail_shell",
    expected: [
      "Layout structure",
      "Multi-section layout with header",
      "Loading state",
      "Error state",
    ],
  },
  {
    slug: "dock-region",
    gpui: "dock_region",
    expected: [
      "Expanded side dock",
      "Collapse and edge placement",
      "Tab strip presentation",
      "Move panels between docks",
      "Static panel stacks",
    ],
  },
  {
    slug: "history-center",
    gpui: "history_center_specimen",
    expected: [
      "Linear history",
      "Choosing between continuations",
      "Nested continuation runs",
      "Single continuation and run boundaries",
      "Rename and manage a continuation",
      "Failure and incomplete metadata",
    ],
  },
  {
    slug: "page-header",
    gpui: "page_header_specimen",
    expected: [
      "Page title and summary",
      "Navigation and actions",
      "Hierarchy and count",
      "Contextual status",
      "Operational metadata",
    ],
  },
];

function gpuiCaptions(page: Page): Array<string> {
  const source = readNativeSpecimenSource(page);
  const examplesMatch = source.match(/\n\s*specimen_layout\(/);
  const examples = examplesMatch ? source.slice(0, examplesMatch.index) : source;
  const labels: Array<string> = [];
  for (const match of examples.matchAll(/\bgroup(?:_block)?\(\s*"([^"]+)"/g)) {
    labels.push(match[1]!);
  }
  if (labels.length > 0) {
    return labels;
  }

  return [...examples.matchAll(/\bsection\(\s*"([^"]+)"/g)].map((match) => match[1]!);
}

function renderReactSpecimen(Specimen: ComponentType) {
  return renderReact(createElement(IconProvider, { icons: parityIcons }, createElement(Specimen)));
}

function groupByCaption(caption: string): HTMLElement {
  const group = [...document.querySelectorAll<HTMLElement>(".poodle-specimen-group")].find(
    (candidate) =>
      (candidate.querySelector("[class*=eyebrow]")?.textContent ?? "").trim() === caption,
  );
  expect(group, `no specimen group captioned "${caption}"`).toBeTruthy();
  return requireValue(group, `specimen group ${caption}`);
}

describe("g15.021 application-shell specimens", () => {
  for (const page of PAGES) {
    describe(page.slug, () => {
      it("teaches the same ordered sections in GPUI", () => {
        expect(gpuiCaptions(page)).toEqual(page.expected);
      });
    });
  }

  it("proves ActionDiscoveryPanel selection updates visible host feedback", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["action-discovery-panel"], "Svelte specimen registration"),
      },
    });
    const group = groupByCaption("Grouped actions");
    const save = group.querySelector<HTMLElement>(".poodle-list-card");
    if (!save) {
      throw new Error("Missing fixture element: save");
    }
    expect(save?.textContent).toContain("Save");
    await fireEventSvelte.click(save);
    expect(group.textContent).toContain("Selected action: Save");
    cleanupSvelte();

    renderReactSpecimen(
      requireValue(reactMap["action-discovery-panel"], "React specimen registration"),
    );
    const reactGroup = groupByCaption("Grouped actions");
    const reactSave = reactGroup.querySelector<HTMLElement>(".poodle-list-card");
    if (!reactSave) {
      throw new Error("Missing fixture element: reactSave");
    }
    fireEventReact.click(reactSave);
    expect(reactGroup.textContent).toContain("Selected action: Save");
    cleanupReact();
  });

  it("proves DetailSection, DetailShell, and PageHeader actions update visible feedback", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["detail-section"], "Svelte specimen registration"),
      },
    });
    const billing = groupByCaption("Section actions");
    const edit = billing.querySelector<HTMLButtonElement>(".poodle-button");
    if (!edit) {
      throw new Error("Missing fixture element: edit");
    }
    await fireEventSvelte.click(edit);
    expect(billing.textContent).toContain("Last action: Edit billing");
    cleanupSvelte();

    renderReactSpecimen(requireValue(reactMap["detail-shell"], "React specimen registration"));
    const shell = groupByCaption("Multi-section layout with header");
    const editShell = [...shell.querySelectorAll<HTMLButtonElement>(".poodle-button")].find(
      (button) => button.textContent?.trim() === "Edit",
    );
    if (!editShell) {
      throw new Error("Missing fixture element: editShell");
    }
    fireEventReact.click(editShell);
    expect(shell.textContent).toContain("Last action: Edit project");
    expect(shell.textContent).toContain("Light");
    cleanupReact();

    renderReactSpecimen(requireValue(reactMap["page-header"], "React specimen registration"));
    const nav = groupByCaption("Navigation and actions");
    const upload = nav.querySelector<HTMLButtonElement>('[aria-label="Upload"]');
    if (!upload) {
      throw new Error("Missing fixture element: upload");
    }
    fireEventReact.click(upload);
    expect(nav.textContent).toContain("Last action: Upload");
    cleanupReact();
  });

  it("maps HistoryCenter's nine fixture stories into six reader questions", () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["history-center"], "Svelte specimen registration"),
      },
    });
    const labels = captions();
    expect(labels).toEqual([
      "Linear history",
      "Choosing between continuations",
      "Nested continuation runs",
      "Single continuation and run boundaries",
      "Rename and manage a continuation",
      "Failure and incomplete metadata",
    ]);
    expect(document.querySelectorAll("[data-part='trigger']").length).toBeGreaterThanOrEqual(9);
    const gpui = readNativeSpecimenSource({
      slug: "history-center",
      gpui: "history_center_specimen",
    });
    expect(gpui).toContain("with_delete_handlers");
    expect(gpui).toContain('value: format!("delete {entry_id}")');
    cleanupSvelte();
  });

  it("wires HistoryCenter undo and navigate to visible host feedback", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["history-center"], "Svelte specimen registration"),
      },
    });
    const linear = groupByCaption("Linear history");
    const undo = linear.querySelector<HTMLButtonElement>(
      'button[aria-label="Undo"], button[name="Undo"]',
    );
    expect(undo, "linear undo control").toBeTruthy();
    await fireEventSvelte.click(undo!);
    expect(document.body.textContent).toContain("Last host command: Undo");

    const history = [...linear.querySelectorAll("button")].find(
      (button) =>
        button.textContent?.trim() === "History" || button.getAttribute("aria-label") === "History",
    );
    expect(history, "linear History trigger").toBeTruthy();
    await fireEventSvelte.click(history!);
    const entry = [...document.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Committed mix 1",
    );
    expect(entry, "linear spine entry").toBeTruthy();
    await fireEventSvelte.click(entry!);
    expect(document.body.textContent).toMatch(/Last host command: Navigate e1/);
    cleanupSvelte();
  });

  it("wires HistoryCenter delete on the manage story", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["history-center"], "Svelte specimen registration"),
      },
    });
    const manage = groupByCaption("Rename and manage a continuation");
    const history = [...manage.querySelectorAll("button")].find(
      (button) =>
        button.textContent?.trim() === "History" || button.getAttribute("aria-label") === "History",
    );
    expect(history, "manage History trigger").toBeTruthy();
    await fireEventSvelte.click(history!);

    const disclose = document.querySelector<HTMLButtonElement>('[data-part="fork-disclosure"]');
    expect(disclose, "manage fork disclosure").toBeTruthy();
    await fireEventSvelte.click(disclose!);

    const actions = [...document.querySelectorAll("button")].find((button) =>
      /^(Fork actions|Actions for )/.test(button.getAttribute("aria-label") ?? ""),
    );
    expect(actions, "fork actions menu").toBeTruthy();
    await fireEventSvelte.click(actions!);
    const deleteItem = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === "Delete",
    );
    expect(deleteItem, "Delete menu item").toBeTruthy();
    await fireEventSvelte.click(deleteItem!);
    const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]');
    expect(dialog, "delete confirmation dialog").toBeTruthy();
    const confirm = [...dialog!.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Delete",
    );
    expect(confirm, "Delete confirmation").toBeTruthy();
    await fireEventSvelte.click(confirm!);
    expect(document.body.textContent).toMatch(/Last command: Delete /);
    cleanupSvelte();
  });

  it("keeps DockRegion's iconless, pass-through, collapse, transfer, and static groups", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["dock-region"], "Svelte specimen registration") },
    });
    const expanded = groupByCaption("Expanded side dock");
    expect(expanded.textContent).toMatch(/icon-less|Inspector/i);
    expect(expanded.textContent).toMatch(/closable and reorderable/i);
    const tabs = groupByCaption("Tab strip presentation");
    expect(tabs.textContent).toMatch(/tabActiveEdge|tabReorderable|tabVariant/i);
    const collapse = groupByCaption("Collapse and edge placement");
    expect(collapse.querySelectorAll(".poodle-dock-region").length).toBeGreaterThanOrEqual(3);
    const interactive = [...collapse.querySelectorAll<HTMLElement>(".poodle-dock-region")].find(
      (region) => region.querySelector('button[aria-label*="Collapse"]'),
    );
    expect(interactive, "interactive collapsible dock").toBeTruthy();
    expect(interactive!.hasAttribute("data-collapsed")).toBe(false);
    const toggle = interactive!.querySelector<HTMLButtonElement>('button[aria-label*="Collapse"]');
    if (!toggle) {
      throw new Error("Missing fixture element: toggle");
    }
    expect(toggle, "interactive collapse control").toBeTruthy();
    await fireEventSvelte.click(toggle);
    expect(interactive!.hasAttribute("data-collapsed")).toBe(true);

    const transfer = groupByCaption("Move panels between docks");
    expect(transfer.querySelectorAll(".poodle-dock-region").length).toBe(2);
    expect(
      transfer.querySelectorAll(
        'button[aria-label*="Close" i], button[aria-label*="close" i], [data-part="close"]',
      ).length,
    ).toBe(0);
    expect(transfer.textContent).toMatch(/Left dock — 3 panels/);
    expect(transfer.textContent).toMatch(/Right dock — 1 panels/);

    const left = transfer.querySelector<HTMLElement>('[aria-label="Left dock"]');
    if (!left) {
      throw new Error("Missing fixture element: left");
    }
    const right = transfer.querySelector<HTMLElement>('[aria-label="Right dock"]');
    if (!right) {
      throw new Error("Missing fixture element: right");
    }
    const tab = left.querySelector<HTMLElement>('[role="tab"]');
    if (!tab) {
      throw new Error("Missing fixture element: tab");
    }
    expect(tab, "transfer source tab").toBeTruthy();

    // Both docks sit under one provider, so the tab's `poodle.dock-panel`
    // subject is eligible for the other region's target. The tab's own
    // reorder targets refuse a subject they do not own, which is what lets the
    // receiving region win arbitration.
    await dragBetween(tab, left, right);
    expect(transfer.textContent).toMatch(/Left dock — 2 panels/);
    expect(transfer.textContent).toMatch(/Right dock — 2 panels/);

    const staticStacks = groupByCaption("Static panel stacks");
    expect(staticStacks.textContent).toMatch(/Meter Strip|Toolbar/i);
    cleanupSvelte();
  });

  it("wires DockRegion close and reorder on the expanded side dock", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["dock-region"], "Svelte specimen registration") },
    });
    const expanded = groupByCaption("Expanded side dock");
    const dock = expanded.querySelector<HTMLElement>(".poodle-dock-region");
    if (!dock) {
      throw new Error("Missing fixture element: dock");
    }
    const tabLabels = () =>
      [...dock.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim() ?? "");
    const before = tabLabels();
    expect(before.length).toBeGreaterThanOrEqual(2);

    // Reorder runs on the shared substrate now, so the keyboard route is the
    // one that needs no synthetic geometry.
    const [firstTab] = [...dock.querySelectorAll<HTMLElement>('[role="tab"]')];
    if (!firstTab) {
      throw new Error("Missing first tab in the settings specimen");
    }
    firstTab.focus();
    await fireEventSvelte.keyDown(firstTab, { key: "ArrowRight", altKey: true });
    expect(tabLabels()).not.toEqual(before);

    const close = expanded.querySelector<HTMLButtonElement>(
      'button[aria-label*="Close" i], button[aria-label*="close" i], [data-part="close"]',
    );
    expect(close, "closable tab close control").toBeTruthy();
    const countBeforeClose = tabLabels().length;
    await fireEventSvelte.click(close!);
    expect(tabLabels().length).toBeLessThan(countBeforeClose);
    cleanupSvelte();
  });

  it("uses Icon chevrons between PageHeader breadcrumb segments", () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["page-header"], "Svelte specimen registration") },
    });
    const nav = groupByCaption("Navigation and actions");
    expect(nav.textContent).not.toContain("›");
    expect(
      nav.querySelectorAll('.poodle-breadcrumbs [class*="icon"], .poodle-icon, svg').length,
    ).toBeGreaterThanOrEqual(2);
    cleanupSvelte();
  });
});

/**
 * Drag one element into another through the shared substrate.
 *
 * happy-dom measures everything as an empty box at the origin, so the two
 * regions are given real places first; otherwise every target contains every
 * point and "dropped on the right dock" would mean nothing.
 */
const pointerAt = (type: string, x: number) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    isPrimary: true,
    clientX: x,
    clientY: 40,
  });

async function dragBetween(source: HTMLElement, from: HTMLElement, to: HTMLElement): Promise<void> {
  place(from, 0);
  place(to, 600);
  // The controller coalesces movement onto a frame; run frames inline so a
  // move and its hit test are one step.
  const realRaf = window.requestAnimationFrame;
  window.requestAnimationFrame = (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  };

  try {
    await fireEventSvelte(source, pointerAt("pointerdown", 40));
    await fireEventSvelte(document, pointerAt("pointermove", 80));
    await fireEventSvelte(document, pointerAt("pointermove", 700));
    await fireEventSvelte(document, pointerAt("pointerup", 700));
  } finally {
    window.requestAnimationFrame = realRaf;
  }
}

function place(region: HTMLElement, originX: number): void {
  rect(region, originX, 0, 500, 200);
  region
    .querySelectorAll<HTMLElement>('[role="tab"], .poodle-tabs__item')
    .forEach((node, index) => {
      rect(node, originX + index * 60, 20, 60, 30);
    });
}

function rect(element: HTMLElement, x: number, y: number, width: number, height: number): void {
  const value = {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON() {
      return this;
    },
  } as DOMRect;
  element.getBoundingClientRect = () => value;
  element.setPointerCapture = () => {};
  element.releasePointerCapture = () => {};
  element.hasPointerCapture = () => false;
}
