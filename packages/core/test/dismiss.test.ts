import { afterEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";

import {
  layerContains,
  registerDismissLayer,
  resolveDismiss,
  type DismissLayer,
} from "../src/dom/dismiss.ts";

function layer(overrides: Partial<DismissLayer> = {}): DismissLayer {
  return {
    contains: () => false,
    onDismiss: () => {},
    dismissOnOutsideInteract: true,
    ...overrides,
  };
}

const node = {} as Node;

describe("resolveDismiss", () => {
  test("empty stack resolves nothing", () => {
    expect(resolveDismiss([], "escape", null)).toEqual([]);
  });

  test("escape targets the innermost layer only", () => {
    const outer = layer();
    const inner = layer();

    expect(resolveDismiss([outer, inner], "escape", null)).toEqual([inner]);
  });

  test("outside interaction inside the top layer does not dismiss it", () => {
    const top = layer({ contains: () => true });

    expect(resolveDismiss([top], "outside", node)).toEqual([]);
  });

  test("dismissOnOutsideInteract=false blocks outside dismissal but not escape", () => {
    const pinned = layer({ dismissOnOutsideInteract: false });

    expect(resolveDismiss([pinned], "outside", node)).toEqual([]);
    expect(resolveDismiss([pinned], "escape", null)).toEqual([pinned]);
  });

  // The NavigationMenu specimen page put several peer overlays on screen at
  // once. Dismissing only the innermost made them queue: each click closed a
  // different overlay than the one aimed at, cascading up the page.
  test("outside interaction dismisses every peer it fell outside of", () => {
    const first = layer();
    const second = layer();
    const third = layer();

    expect(resolveDismiss([first, second, third], "outside", node)).toEqual([
      third,
      second,
      first,
    ]);
  });

  test("a layer containing the target is spared while its peers dismiss", () => {
    const peer = layer();
    const clicked = layer({ contains: () => true });
    const other = layer();

    expect(resolveDismiss([peer, clicked, other], "outside", node)).toEqual([other, peer]);
  });

  test("a pinned layer is spared while its peers dismiss", () => {
    const pinned = layer({ dismissOnOutsideInteract: false });
    const dismissable = layer();

    expect(resolveDismiss([pinned, dismissable], "outside", node)).toEqual([dismissable]);
  });

  test("a child layer's portalled surface spares the child and its ancestor, but not the ancestor's peer", () => {
    const peer = layer();
    const popover = layer();
    // Select portals its listbox to body; only the listbox contains the target.
    const select = layer({ contains: () => true, parent: popover });

    expect(resolveDismiss([peer, popover, select], "outside", node)).toEqual([peer]);
  });

  test("ancestry survives portalling — the parent is the layer on top at registration, not a DOM ancestor", () => {
    const popover = layer();
    // The select's portalled surface is not a DOM descendant of the popover,
    // so DOM-based ancestry could not spare the popover; registration can.
    const select = layer({ contains: () => true });

    const unregisterPopover = registerDismissLayer(popover);
    const unregisterSelect = registerDismissLayer(select);

    expect(select.parent).toBe(popover);
    expect(resolveDismiss([popover, select], "outside", node)).toEqual([]);

    unregisterSelect();
    unregisterPopover();
  });

  test("three levels deep: clicking the innermost spares all three", () => {
    const outer = layer();
    const middle = layer({ parent: outer });
    const inner = layer({ contains: () => true, parent: middle });

    expect(resolveDismiss([outer, middle, inner], "outside", node)).toEqual([]);
  });

  test("a true outside click still dismisses the whole chain in one interaction", () => {
    const outer = layer();
    const middle = layer({ parent: outer });
    const inner = layer({ parent: middle });

    expect(resolveDismiss([outer, middle, inner], "outside", node)).toEqual([
      inner,
      middle,
      outer,
    ]);
  });
});

describe("registerDismissLayer keydown guards (happy-dom)", () => {
  const originalDocument = globalThis.document;
  let win: Window | null = null;
  let unregister: (() => void) | null = null;

  afterEach(() => {
    unregister?.();
    unregister = null;
    win?.close();
    win = null;
    if (originalDocument === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      globalThis.document = originalDocument;
    }
  });

  function setupDom(): Window {
    win = new Window();
    globalThis.document = win.document as unknown as Document;
    return win;
  }

  test("ignores Escape during IME composition (isComposing and keyCode 229)", () => {
    const w = setupDom();
    let dismissed = 0;
    unregister = registerDismissLayer(layer({ onDismiss: () => { dismissed += 1; } }));

    const composingEvent = new w.KeyboardEvent("keydown", {
      key: "Escape",
      isComposing: true,
      cancelable: true,
    });
    w.document.dispatchEvent(composingEvent);
    expect(dismissed).toBe(0);
    expect(composingEvent.defaultPrevented).toBe(false);

    const legacyImeEvent = new w.KeyboardEvent("keydown", {
      key: "Escape",
      keyCode: 229,
      cancelable: true,
    });
    w.document.dispatchEvent(legacyImeEvent);
    expect(dismissed).toBe(0);
    expect(legacyImeEvent.defaultPrevented).toBe(false);
  });

  test("ignores Escape that is already defaultPrevented", () => {
    const w = setupDom();
    let dismissed = 0;
    unregister = registerDismissLayer(layer({ onDismiss: () => { dismissed += 1; } }));

    const preventedEvent = new w.KeyboardEvent("keydown", {
      key: "Escape",
      cancelable: true,
    });
    preventedEvent.preventDefault();
    w.document.dispatchEvent(preventedEvent);
    expect(dismissed).toBe(0);
  });

  test("dismisses the top layer on a normal Escape", () => {
    const w = setupDom();
    const calls: string[] = [];
    unregister = registerDismissLayer(layer({ onDismiss: (reason) => { calls.push(reason); } }));

    const event = new w.KeyboardEvent("keydown", {
      key: "Escape",
      cancelable: true,
    });
    w.document.dispatchEvent(event);
    expect(calls).toEqual(["escape"]);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("registerDismissLayer peer vs nested dismissal (happy-dom)", () => {
  const originalDocument = globalThis.document;
  const originalNode = globalThis.Node;
  let win: Window | null = null;
  let cleanups: Array<() => void> = [];

  afterEach(() => {
    for (const unregister of cleanups.reverse()) {
      unregister();
    }
    cleanups = [];
    win?.close();
    win = null;
    if (originalDocument === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      globalThis.document = originalDocument;
    }
    if (originalNode === undefined) {
      delete (globalThis as { Node?: typeof Node }).Node;
    } else {
      globalThis.Node = originalNode;
    }
  });

  function setupDom(): Window {
    win = new Window();
    globalThis.document = win.document as unknown as Document;
    globalThis.Node = win.Node as unknown as typeof Node;
    return win;
  }

  function makeAnchoredOverlay(
    w: Window,
    mountIn: Element,
    onDismiss: (reason: "escape" | "outside") => void,
  ): { root: Element; surface: Element; layer: DismissLayer } {
    const root = w.document.createElement("div") as unknown as Element;
    const surface = w.document.createElement("div") as unknown as Element;
    mountIn.append(root);
    // Portalled to body as a sibling of every other overlay surface.
    (w.document.body as unknown as Element).append(surface);
    const layerObj: DismissLayer = {
      contains: (target) => layerContains(target, root, surface),
      onDismiss,
      dismissOnOutsideInteract: true,
      hostElement: root,
    };
    return { root, surface, layer: layerObj };
  }

  test("host-aware peers get no parent; clicking inside one peer dismisses the other", () => {
    const w = setupDom();
    const stage = w.document.createElement("div") as unknown as Element;
    (w.document.body as unknown as Element).append(stage);
    const dismissed: Array<string> = [];

    const peerA = makeAnchoredOverlay(w, stage, (reason) => dismissed.push(`A:${reason}`));
    const peerB = makeAnchoredOverlay(w, stage, (reason) => dismissed.push(`B:${reason}`));

    cleanups.push(registerDismissLayer(peerA.layer));
    cleanups.push(registerDismissLayer(peerB.layer));

    expect(peerA.layer.parent).toBeNull();
    expect(peerB.layer.parent).toBeNull();

    // Clicking inside peer A's portalled surface spares A and dismisses peer B.
    peerA.surface.dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true }) as unknown as Event);
    expect(dismissed).toEqual(["B:outside"]);
  });

  test("nested portalled overlay spares its ancestor chain while dismissing unrelated peers", () => {
    const w = setupDom();
    const stage = w.document.createElement("div") as unknown as Element;
    (w.document.body as unknown as Element).append(stage);
    const dismissed: Array<string> = [];

    const peer = makeAnchoredOverlay(w, stage, (reason) => dismissed.push(`peer:${reason}`));
    const outer = makeAnchoredOverlay(w, stage, (reason) => dismissed.push(`outer:${reason}`));
    // Inner trigger mounts inside outer's portalled surface; inner's own
    // surface portals to body.
    const inner = makeAnchoredOverlay(w, outer.surface, (reason) =>
      dismissed.push(`inner:${reason}`),
    );

    cleanups.push(registerDismissLayer(peer.layer));
    cleanups.push(registerDismissLayer(outer.layer));
    cleanups.push(registerDismissLayer(inner.layer));

    expect(peer.layer.parent).toBeNull();
    expect(outer.layer.parent).toBeNull();
    expect(inner.layer.parent).toBe(outer.layer);

    // Clicking inside inner's portalled surface spares inner and outer, but dismisses peer.
    inner.surface.dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true }) as unknown as Event);
    expect(dismissed).toEqual(["peer:outside"]);

    // Clicking inside outer's surface outside inner spares outer and dismisses inner (and peer).
    dismissed.length = 0;
    outer.surface.dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true }) as unknown as Event);
    expect(dismissed).toEqual(["inner:outside", "peer:outside"]);

    // Escape targets only the innermost layer.
    dismissed.length = 0;
    w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(dismissed).toEqual(["inner:escape"]);
  });

  test("outer layer registering after its nested child inserts below it so innermost still closes first", () => {
    const w = setupDom();
    const stage = w.document.createElement("div") as unknown as Element;
    (w.document.body as unknown as Element).append(stage);
    const dismissed: Array<string> = [];

    const outer = makeAnchoredOverlay(w, stage, (reason) => dismissed.push(`outer:${reason}`));
    const inner = makeAnchoredOverlay(w, outer.surface, (reason) =>
      dismissed.push(`inner:${reason}`),
    );

    // Reverse registration order (e.g. child effect ran before parent effect).
    cleanups.push(registerDismissLayer(inner.layer));
    cleanups.push(registerDismissLayer(outer.layer));

    expect(outer.layer.parent).toBeNull();
    expect(inner.layer.parent).toBe(outer.layer);

    w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(dismissed).toEqual(["inner:escape"]);

    dismissed.length = 0;
    outer.surface.dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true }) as unknown as Event);
    expect(dismissed).toEqual(["inner:outside"]);
  });
});
