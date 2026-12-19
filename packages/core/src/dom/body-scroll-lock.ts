/**
 * Shared page scroll lock for modal overlays. The first holder saves the
 * original inline overflow values and priorities of the document element and
 * body; the last holder restores them. Each call returns an idempotent release
 * function, so a close edge followed by an unmount cannot double-release
 * someone else's hold.
 */
interface SavedOverflow {
  value: string;
  priority: string;
}

let holders = 0;
let savedDocumentOverflow: SavedOverflow = { value: "", priority: "" };
let savedBodyOverflow: SavedOverflow = { value: "", priority: "" };

function saveOverflow(element: HTMLElement): SavedOverflow {
  return {
    value: element.style.getPropertyValue("overflow"),
    priority: element.style.getPropertyPriority("overflow"),
  };
}

function restoreOverflow(element: HTMLElement, saved: SavedOverflow): void {
  element.style.setProperty("overflow", saved.value, saved.priority);
}

export function lockBodyScroll(): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }

  if (holders === 0) {
    savedDocumentOverflow = saveOverflow(document.documentElement);
    savedBodyOverflow = saveOverflow(document.body);
    document.documentElement.style.setProperty("overflow", "hidden", "important");
    document.body.style.setProperty("overflow", "hidden", "important");
  }
  holders += 1;

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    holders -= 1;
    if (holders === 0 && typeof document !== "undefined") {
      restoreOverflow(document.documentElement, savedDocumentOverflow);
      restoreOverflow(document.body, savedBodyOverflow);
    }
  };
}
