import { isDomInstance } from "../native-types";

export function eventPath(event: Event): Array<EventTarget> {
  const path: Array<EventTarget> = [];
  if (typeof event.composedPath === "function") {
    for (const node of event.composedPath()) {
      if (node !== undefined) {
        path.push(node);
      }
    }
    if (path.length > 0) {
      return path;
    }
  }

  let target = event.target;
  while (target) {
    path.push(target);
    target = isDomInstance(target, Node) ? target.parentNode : null;
  }
  return path;
}

export function isDisabled(element: Element): boolean {
  return element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true";
}

export function isFocusableHost(element: Element): element is HTMLElement | SVGElement {
  return isDomInstance(element, HTMLElement) || isDomInstance(element, SVGElement);
}

export function focusHost(element: Element): void {
  if (isFocusableHost(element)) {
    element.focus();
  }
}

const NO_DRAG_ATTR = "data-poodle-no-drag";

const INTERACTIVE_SELECTOR = `button, input, textarea, select, a[href], [role='button'], [role='slider'], [contenteditable]:not([contenteditable='false']), [${NO_DRAG_ATTR}]`;

export function resolveHandle(element: Element, handle: Element | string | undefined): Element {
  if (handle === undefined) {
    return element;
  }
  if (typeof handle === "string") {
    return element.querySelector(handle) ?? element;
  }
  return handle;
}

export function interactiveHost(target: EventTarget | null): Element | null {
  if (!isDomInstance(target, Element)) {
    return null;
  }
  return target.closest(INTERACTIVE_SELECTOR);
}
