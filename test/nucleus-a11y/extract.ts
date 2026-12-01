// g16.111 — Svelte DOM accessibility extractor.
//
// Reads the mounted document through the accessible-name algorithm and
// computed roles (dom-accessibility-api) and the ARIA attributes the
// contract names. Nothing is read from component source. Actions replay
// through DOM events; the browser default of focusing a control on pointer
// down is applied explicitly because happy-dom does not run it.

import { createRequire } from "node:module";
import { setTimeout } from "node:timers/promises";
import { fireEvent } from "@testing-library/svelte";
import { tick } from "svelte";

import type { A1Action, A1Scenario, A1Target, SnapshotNode } from "./contract";

interface AccessibilityApi {
  computeAccessibleName(this: void, element: Element): string;
  getRole(this: void, element: Element): string | null;
  isInaccessible(this: void, element: Element): boolean;
}

function isAccessibilityApi(value: unknown): value is AccessibilityApi {
  return (
    typeof value === "object" &&
    value !== null &&
    "computeAccessibleName" in value &&
    typeof value.computeAccessibleName === "function" &&
    "getRole" in value &&
    typeof value.getRole === "function" &&
    "isInaccessible" in value &&
    typeof value.isInaccessible === "function"
  );
}

// Use the algorithm already installed by Testing Library, including with
// Bun's isolated linker where its dependencies are private to the package.
const testingLibrary = createRequire(import.meta.url).resolve("@testing-library/dom/package.json");
const accessibilityApi: unknown = createRequire(testingLibrary)("dom-accessibility-api");
if (!isAccessibilityApi(accessibilityApi)) {
  throw new Error("Testing Library's dom-accessibility-api is missing the snapshot helpers");
}
const { computeAccessibleName, getRole, isInaccessible } = accessibilityApi;

const SKIPPED_ROLES = new Set(["generic", "presentation", "none"]);
const NATIVELY_FOCUSABLE = new Set(["BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY"]);

const DOM_KEYS = new Map([
  ["right", "ArrowRight"],
  ["left", "ArrowLeft"],
  ["up", "ArrowUp"],
  ["down", "ArrowDown"],
  ["enter", "Enter"],
  ["space", " "],
  ["escape", "Escape"],
  ["home", "Home"],
  ["end", "End"],
  ["tab", "Tab"],
]);

function accessibleElements(): Map<HTMLElement, string> {
  const roles = new Map<HTMLElement, string>();
  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    if (isInaccessible(element)) {
      continue;
    }
    const role = getRole(element);
    if (role === null || SKIPPED_ROLES.has(role)) {
      continue;
    }
    roles.set(element, role);
  }
  return roles;
}

function trimmedName(element: HTMLElement): string | null {
  const name = computeAccessibleName(element).trim();
  return name.length > 0 ? name : null;
}

function isDisabled(element: HTMLElement): boolean {
  return (
    ("disabled" in element && element.disabled === true) ||
    element.getAttribute("aria-disabled") === "true"
  );
}

function isHtmlElement<Tag extends keyof HTMLElementTagNameMap>(
  element: Element,
  tag: Tag,
): element is HTMLElementTagNameMap[Tag] {
  return element.namespaceURI === "http://www.w3.org/1999/xhtml" && element.localName === tag;
}

function tristate(value: string | null): boolean | "mixed" | null {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  if (value === "mixed") {
    return "mixed";
  }
  return null;
}

function declaredState(element: HTMLElement, state: string): boolean | "mixed" | null {
  switch (state) {
    case "checked": {
      const aria = element.getAttribute("aria-checked");
      if (aria !== null) {
        return tristate(aria);
      }
      if (
        isHtmlElement(element, "input") &&
        (element.type === "checkbox" || element.type === "radio")
      ) {
        return element.indeterminate ? "mixed" : element.checked;
      }
      return null;
    }
    case "expanded":
      return tristate(element.getAttribute("aria-expanded"));
    case "selected": {
      const aria = element.getAttribute("aria-selected");
      if (aria !== null) {
        return tristate(aria);
      }
      const checked = element.getAttribute("aria-checked");
      if (checked !== null) {
        return tristate(checked);
      }
      if (isHtmlElement(element, "option")) {
        return element.selected;
      }
      return null;
    }
    case "disabled":
      return isDisabled(element);
    case "invalid":
      return tristate(element.getAttribute("aria-invalid"));
    case "busy":
      return tristate(element.getAttribute("aria-busy"));
    default:
      throw new Error(`A1 scenario declares an unknown state ${state}`);
  }
}

function isSequentialTabStop(element: HTMLElement): boolean {
  if (isDisabled(element)) {
    return false;
  }

  // Browsers expose a named native radio group as one sequential stop: Tab
  // enters on the checked radio, or the first enabled radio when none is
  // checked. happy-dom reports each radio's native focusability instead, so
  // the extractor must apply the browser's group law rather than over-count
  // the implementation detail.
  if (isHtmlElement(element, "input") && element.type === "radio") {
    const name = element.getAttribute("name");
    if (name !== null) {
      const radios = Array.from(
        document.querySelectorAll<HTMLInputElement>('input[type="radio"][name]'),
      ).filter(
        (candidate) =>
          candidate.getAttribute("name") === name &&
          candidate.form === element.form &&
          !isInaccessible(candidate),
      );
      const entry =
        radios.find((candidate) => !isDisabled(candidate) && candidate.checked) ??
        radios.find((candidate) => !isDisabled(candidate));
      return entry === element;
    }
  }

  const tabindex = element.getAttribute("tabindex");
  if (tabindex !== null) {
    return Number(tabindex) >= 0;
  }
  if (isHtmlElement(element, "input") && element.type === "hidden") {
    return false;
  }
  if (isHtmlElement(element, "a")) {
    return element.hasAttribute("href");
  }
  return NATIVELY_FOCUSABLE.has(element.tagName);
}

function collapsedText(text: string): string | null {
  const collapsed = text.split(/\s+/).filter(Boolean).join(" ");
  return collapsed.length > 0 ? collapsed : null;
}

function valueText(element: HTMLElement, role: string): string | null {
  const declared = element.getAttribute("aria-valuetext");
  if (declared !== null) {
    return collapsedText(declared);
  }
  if (role === "combobox" || role === "textbox") {
    if (isHtmlElement(element, "select")) {
      return collapsedText(element.selectedOptions[0]?.label ?? "");
    }
    if (isHtmlElement(element, "input") || isHtmlElement(element, "textarea")) {
      return collapsedText(element.value);
    }
    return collapsedText(element.textContent ?? "");
  }
  return null;
}

function resolveTargets(
  element: HTMLElement,
  attribute: string,
  elements: Array<HTMLElement>,
): Array<number> {
  const reference = element.getAttribute(attribute);
  if (reference === null) {
    return [];
  }
  return reference
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => {
      const target = document.getElementById(id);
      return target === null ? -1 : elements.indexOf(target);
    });
}

function numberOrNull(value: string | null): number | null {
  if (value === null) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function extractSnapshotNodes(scenario: A1Scenario): Array<SnapshotNode> {
  const roles = accessibleElements();
  const elements = [...roles.keys()];
  let focusOrder = 0;
  return [...roles].map(([element, role]) => {
    const states: SnapshotNode["states"] = {};
    for (const state of scenario.declared_states) {
      states[state] = declaredState(element, state);
    }
    const tabStop = isSequentialTabStop(element);
    const order = tabStop ? focusOrder++ : null;
    return {
      role,
      name: trimmedName(element),
      value: numberOrNull(element.getAttribute("aria-valuenow")),
      value_text: valueText(element, role),
      states,
      relationships: {
        controls: resolveTargets(element, "aria-controls", elements),
        labelled_by: resolveTargets(element, "aria-labelledby", elements),
        described_by: resolveTargets(element, "aria-describedby", elements),
      },
      level: numberOrNull(element.getAttribute("aria-level") ?? element.getAttribute("data-level")),
      orientation: element.getAttribute("aria-orientation"),
      focus_order: order,
      focused: document.activeElement === element,
    };
  });
}

function resolveTarget(target: A1Target): HTMLElement {
  for (const [element, role] of accessibleElements()) {
    if (
      (target.role === undefined || role === target.role) &&
      (target.name === undefined || trimmedName(element) === target.name)
    ) {
      return element;
    }
  }
  throw new Error(`no mounted element matches A1 target ${JSON.stringify(target)}`);
}

/// Let Svelte flush and the requestAnimationFrame shim (a macrotask in the
/// shared vitest setup) run twice.
export async function settle(): Promise<void> {
  await tick();
  await setTimeout(0);
  await tick();
  await setTimeout(0);
}

export async function replayActions(
  actions: Array<A1Action>,
  onProgrammaticAppend?: (
    action: Extract<A1Action, { type: "programmatic_append" }>,
  ) => void | Promise<void>,
): Promise<void> {
  for (const action of actions) {
    if (action.type === "programmatic_append") {
      if (onProgrammaticAppend === undefined) {
        throw new Error("A1 scenario uses programmatic_append without a host update handler");
      }
      await onProgrammaticAppend(action);
    } else {
      const element = resolveTarget(action.target);
      if (action.type === "pointer_activate") {
        await fireEvent.pointerDown(element, { button: 0, pointerId: 1 });
        await fireEvent.mouseDown(element, { button: 0 });
        if (!isDisabled(element)) {
          element.focus();
        }
        await fireEvent.pointerUp(element, { button: 0, pointerId: 1 });
        await fireEvent.mouseUp(element, { button: 0 });
        element.click();
      } else {
        const key = DOM_KEYS.get(action.key);
        if (key === undefined) {
          throw new Error(`A1 scenario uses an unmapped key ${action.key}`);
        }
        element.focus();
        await fireEvent.keyDown(element, { key });
        await fireEvent.keyUp(element, { key });
      }
    }
    await settle();
  }
}
