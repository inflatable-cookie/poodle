import { afterEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";

import { lockBodyScroll } from "../src/dom/body-scroll-lock.ts";

let activeWindow: Window | null = null;
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");

function installDocument(): Document {
  activeWindow = new Window();
  Object.defineProperty(globalThis, "document", {
    value: activeWindow.document,
    configurable: true,
    writable: true,
  });
  return activeWindow.document as unknown as Document;
}

afterEach(() => {
  activeWindow?.close();
  activeWindow = null;
  if (originalDocument) {
    Object.defineProperty(globalThis, "document", originalDocument);
  } else {
    delete (globalThis as { document?: unknown }).document;
  }
});

describe("lockBodyScroll", () => {
  test("locks on the first holder and restores the original overflow on the last", () => {
    const document = installDocument();
    document.body.style.overflow = "scroll";
    document.documentElement.style.overflow = "auto";

    const first = lockBodyScroll();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");

    const second = lockBodyScroll();
    first();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");

    second();
    expect(document.body.style.overflow).toBe("scroll");
    expect(document.documentElement.style.overflow).toBe("auto");
  });

  test("releasing a handle twice is harmless", () => {
    const document = installDocument();
    document.body.style.overflow = "auto";

    const release = lockBodyScroll();
    const other = lockBodyScroll();
    release();
    release();
    expect(document.body.style.overflow).toBe("hidden");

    other();
    expect(document.body.style.overflow).toBe("auto");
    expect(document.body.style.getPropertyPriority("overflow")).toBe("");

    const last = lockBodyScroll();
    last();
    last();
    expect(document.body.style.overflow).toBe("auto");
  });

  test("preserves the inline overflow declaration priority for html and body", () => {
    const document = installDocument();
    document.documentElement.style.setProperty("overflow", "auto", "important");
    document.body.style.setProperty("overflow", "scroll", "important");

    const release = lockBodyScroll();
    expect(document.documentElement.style.getPropertyValue("overflow")).toBe("hidden");
    expect(document.body.style.getPropertyValue("overflow")).toBe("hidden");
    expect(document.documentElement.style.getPropertyPriority("overflow")).toBe("important");
    expect(document.body.style.getPropertyPriority("overflow")).toBe("important");

    release();
    expect(document.documentElement.style.getPropertyValue("overflow")).toBe("auto");
    expect(document.documentElement.style.getPropertyPriority("overflow")).toBe("important");
    expect(document.body.style.getPropertyValue("overflow")).toBe("scroll");
    expect(document.body.style.getPropertyPriority("overflow")).toBe("important");
  });
});
