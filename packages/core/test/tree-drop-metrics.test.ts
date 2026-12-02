import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";

import { readTreeDropMetrics } from "../src/dom/tree-drop-metrics.ts";

// readTreeDropMetrics reads the ambient `document` and `getComputedStyle`, so
// point those globals at a happy-dom window for each test and restore them.
type Globals = { document?: unknown; getComputedStyle?: unknown };
const globals = globalThis as unknown as Globals;

let win: Window;
let saved: Globals;

beforeEach(() => {
  win = new Window();
  saved = { document: globals.document, getComputedStyle: globals.getComputedStyle };
  globals.document = win.document;
  globals.getComputedStyle = (element: unknown) =>
    win.getComputedStyle(element as Parameters<Window["getComputedStyle"]>[0]);
});

afterEach(() => {
  globals.document = saved.document;
  globals.getComputedStyle = saved.getComputedStyle;
  win.close();
});

function buildTree(treeStyle: Record<string, string> = {}) {
  const doc = win.document as unknown as Document;
  const tree = doc.createElement("div");
  tree.className = "poodle-tree";
  for (const [name, value] of Object.entries(treeStyle)) {
    tree.style.setProperty(name, value);
  }
  const row = doc.createElement("div");
  row.className = "poodle-tree__row";
  const indent = doc.createElement("span");
  indent.className = "poodle-tree__indent";
  const twisty = doc.createElement("span");
  twisty.className = "poodle-tree__twisty";
  row.append(indent, twisty);
  tree.append(row);
  doc.body.append(tree);
  return { tree, row, indent, twisty };
}

function measure(element: Element, width: number): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    value: () => ({ width }),
    configurable: true,
  });
}

describe("readTreeDropMetrics", () => {
  test("measured indent and twisty widths win over the tree's CSS variables", () => {
    const { row, indent, twisty } = buildTree({ "--poodle-tree-indent": "24px" });
    row.style.paddingLeft = "6px";
    measure(indent, 12);
    measure(twisty, 14);

    expect(readTreeDropMetrics(row as unknown as HTMLElement)).toEqual({
      indentPx: 12,
      gutterPx: 20,
    });
  });

  test("with nothing measured, the tree's CSS variables and row padding are used", () => {
    const { row } = buildTree({
      "--poodle-tree-indent": "24px",
      "--poodle-tree-twisty-size": "18px",
    });
    row.style.paddingLeft = "10px";

    expect(readTreeDropMetrics(row as unknown as HTMLElement)).toEqual({
      indentPx: 24,
      gutterPx: 28,
    });
  });

  test("missing properties fall back to the documented defaults", () => {
    const { row } = buildTree();

    expect(readTreeDropMetrics(row as unknown as HTMLElement)).toEqual({
      indentPx: 16,
      gutterPx: 26,
    });
  });

  test("unparseable variables fall back to the defaults", () => {
    const { row } = buildTree({ "--poodle-tree-indent": "auto" });

    expect(readTreeDropMetrics(row as unknown as HTMLElement).indentPx).toBe(16);
  });

  test("rem variables scale by the root font size", () => {
    const { row } = buildTree({ "--poodle-tree-indent": "1.5rem" });
    (win.document.documentElement as unknown as HTMLElement).style.fontSize = "20px";

    expect(readTreeDropMetrics(row as unknown as HTMLElement).indentPx).toBe(30);
  });

  test("a row outside a tree reads variables from itself", () => {
    const doc = win.document as unknown as Document;
    const row = doc.createElement("div");
    row.style.setProperty("--poodle-tree-indent", "8px");
    doc.body.append(row);

    expect(readTreeDropMetrics(row as unknown as HTMLElement).indentPx).toBe(8);
  });
});
