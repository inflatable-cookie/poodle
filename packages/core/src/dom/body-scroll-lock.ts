/**
 * Shared page scroll lock for modal overlays. The first holder saves the
 * original inline overflow of the document element and body; the last holder
 * restores them. Each call returns an idempotent release function, so a close
 * edge followed by an unmount cannot double-release someone else's hold.
 */
let holders = 0;
let savedDocumentOverflow = "";
let savedBodyOverflow = "";

export function lockBodyScroll(): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }

  if (holders === 0) {
    savedDocumentOverflow = document.documentElement.style.overflow;
    savedBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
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
      document.documentElement.style.overflow = savedDocumentOverflow;
      document.body.style.overflow = savedBodyOverflow;
    }
  };
}
