import { describe, expect, test } from "bun:test";

import {
  flattenVisibleTreeRows,
  treeCanAcceptDrop,
  treeDropEligibility,
  treeLocate,
  treeKeydownIntent,
  treeRangeSelection,
  treeSubtreeContains,
  treeMovingValuesAreValid,
  treeLatchReorderSubject,
  treeAuthorityDropEligibility,
  type TreeNodeLike,
  type TreeReorderAuthority,
} from "../src/tree.ts";

const nodes: TreeNodeLike[] = [
  {
    value: "src",
    children: [
      { value: "src/a.ts" },
      { value: "src/b.ts", isDisabled: true },
      { value: "src/lib", children: [{ value: "src/lib/c.ts" }] },
    ],
  },
  { value: "docs", isBranch: true },
  { value: "README.md" },
];

describe("treeRangeSelection", () => {
  const rows = flattenVisibleTreeRows(nodes, ["src"]);

  test("reversed anchors normalize; unknown values return null", () => {
    expect(treeRangeSelection(rows, "src/lib", "src")).toEqual(["src", "src/a.ts", "src/lib"]);
    expect(treeRangeSelection(rows, "zz", "src")).toBeNull();
  });
});

describe("treeKeydownIntent", () => {
  const expanded = ["src"];
  const rows = flattenVisibleTreeRows(nodes, expanded);
  const opts = { reorderable: false, expandedValues: expanded };

  test("alt+arrow reorders when reorderable; disabled guards Enter/Space", () => {
    expect(
      treeKeydownIntent(rows, "src", "ArrowDown", { altKey: true, shiftKey: false }, { ...opts, reorderable: true }),
    ).toEqual({ type: "moveSibling", direction: 1 });
    expect(treeKeydownIntent(rows, "src/b.ts", "Enter", { altKey: false, shiftKey: false }, opts)).toBeNull();
    expect(treeKeydownIntent(rows, "src/a.ts", " ", { altKey: false, shiftKey: false }, opts)).toEqual({
      type: "toggleSelection",
    });
  });
});

describe("treeCanAcceptDrop", () => {
  test("rejects self, missing, and own-subtree targets", () => {
    expect(treeCanAcceptDrop(nodes, "src", "docs")).toBe(true);
    expect(treeCanAcceptDrop(nodes, "src", "src")).toBe(false);
    expect(treeCanAcceptDrop(nodes, "src", "src/a.ts")).toBe(false);
    expect(treeSubtreeContains(nodes, "src", "src/lib/c.ts")).toBe(true);
    expect(treeCanAcceptDrop(nodes, "missing", "docs")).toBe(false);
  });

  test("eligibility uses the commit destination, not the hovered row", () => {
    const hoveredSelf = treeDropEligibility(nodes, "src", {
      targetId: "src",
      position: "inside",
      operation: "move",
      destination: { targetId: "src/a.ts", position: "before" },
    });
    expect(hoveredSelf).toEqual({ accepted: false, reason: "subtree" });

    const hoveredChildCommitsSibling = treeDropEligibility(nodes, "src", {
      targetId: "src/a.ts",
      position: "before",
      operation: "move",
      destination: { targetId: "docs", position: "after" },
    });
    expect(hoveredChildCommitsSibling).toEqual({
      accepted: true,
      intent: {
        targetId: "src/a.ts",
        position: "before",
        operation: "move",
        destination: { targetId: "docs", position: "after" },
      },
    });
  });

  test("eligibility refuses a remapped disabled destination", () => {
    const outline: TreeNodeLike[] = [
      {
        value: "docs",
        children: [
          { value: "intro" },
          { value: "guide", isDisabled: true },
        ],
      },
      { value: "notes" },
    ];
    const remappedDisabled = treeDropEligibility(outline, "notes", {
      targetId: "notes",
      position: "before",
      operation: "move",
      destination: { targetId: "guide", position: "after" },
    });
    expect(remappedDisabled).toEqual({ accepted: false, reason: "disabled" });

    const remappedLive = treeDropEligibility(outline, "notes", {
      targetId: "notes",
      position: "before",
      operation: "move",
      destination: { targetId: "intro", position: "after" },
    });
    expect(remappedLive.accepted).toBe(true);
  });
});

describe("treeLocate", () => {
  test("finds parent, siblings, and index", () => {
    expect(treeLocate(nodes, "src")).toMatchObject({ parent: null, index: 0 });
    expect(treeLocate(nodes, "src/a.ts")).toMatchObject({ parent: "src", index: 0 });
    expect(treeLocate(nodes, "src/lib/c.ts")).toMatchObject({ parent: "src/lib", index: 0 });
    expect(treeLocate(nodes, "missing")).toBeNull();
  });
});

describe("tree reorder authority helpers", () => {
  test("refuses empty, duplicate, source-omitting, and missing projections", () => {
    expect(treeMovingValuesAreValid(nodes, "src/a.ts", [])).toBe(false);
    expect(treeMovingValuesAreValid(nodes, "src/a.ts", ["src/a.ts", "src/a.ts"])).toBe(false);
    expect(treeMovingValuesAreValid(nodes, "src/a.ts", ["src/lib"])).toBe(false);
    expect(treeMovingValuesAreValid(nodes, "src/a.ts", ["src/a.ts", "ghost"])).toBe(false);
    expect(treeMovingValuesAreValid(nodes, "src/a.ts", ["src/a.ts", "src/lib"])).toBe(true);
    expect(treeLatchReorderSubject(nodes, "src/a.ts", [])).toBeNull();
    const latched = treeLatchReorderSubject(nodes, "src/a.ts", ["src/a.ts", "src/lib"]);
    expect(latched).toEqual({
      sourceValue: "src/a.ts",
      movingValues: ["src/a.ts", "src/lib"],
    });
    expect(Object.isFrozen(latched)).toBe(true);
    expect(Object.isFrozen(latched?.movingValues)).toBe(true);
  });

  test("does not normalize an invalid projection to the source row", () => {
    expect(treeLatchReorderSubject(nodes, "src/a.ts", ["docs"])).toBeNull();
  });

  test("generic safety plus host refusal paints no accepted intent", () => {
    const subject = treeLatchReorderSubject(nodes, "src/a.ts", ["src/a.ts", "README.md"])!;
    const authority: TreeReorderAuthority = {
      projectMovingValues: () => subject.movingValues,
      canDrop: () => ({ accepted: false, reason: "host" }),
      onDrop: () => ({ status: "committed" }),
    };
    expect(
      treeAuthorityDropEligibility(nodes, subject, authority, {
        targetId: "docs",
        position: "before",
        operation: "move",
      }),
    ).toEqual({ accepted: false, reason: "host" });
  });

  test("a host rewrite keeps hover fields and validates the new destination", () => {
    const subject = treeLatchReorderSubject(nodes, "README.md", ["README.md"])!;
    const authority: TreeReorderAuthority = {
      projectMovingValues: () => subject.movingValues,
      canDrop: (candidate) => ({
        accepted: true,
        intent: {
          ...candidate.intent,
          destination: { targetId: "src/a.ts", position: "after" },
        },
      }),
      onDrop: () => ({ status: "committed" }),
    };
    const hovered = {
      targetId: "docs",
      position: "before" as const,
      operation: "move" as const,
      destination: { targetId: "docs", position: "after" as const },
    };
    expect(treeAuthorityDropEligibility(nodes, subject, authority, hovered)).toEqual({
      accepted: true,
      intent: {
        targetId: "docs",
        position: "before",
        operation: "move",
        destination: { targetId: "src/a.ts", position: "after" },
      },
    });
  });

  test("a rewritten destination into a moving subtree is refused", () => {
    const subject = treeLatchReorderSubject(nodes, "src", ["src"])!;
    const authority: TreeReorderAuthority = {
      projectMovingValues: () => subject.movingValues,
      canDrop: (candidate) => ({
        accepted: true,
        intent: {
          ...candidate.intent,
          destination: { targetId: "src/a.ts", position: "before" },
        },
      }),
      onDrop: () => ({ status: "committed" }),
    };
    expect(
      treeAuthorityDropEligibility(nodes, subject, authority, {
        targetId: "docs",
        position: "before",
        operation: "move",
      }),
    ).toEqual({ accepted: false, reason: "subtree" });
  });

  test("a hostile canDrop cannot replace latched movingValues to skip dest validation", () => {
    const subject = treeLatchReorderSubject(nodes, "src", ["src"])!;
    const result = treeAuthorityDropEligibility(
      nodes,
      subject,
      {
        projectMovingValues: () => subject.movingValues,
        canDrop: (candidate) => {
          const hostile = candidate.subject as unknown as {
            sourceValue: string;
            movingValues: string[];
          };
          hostile.sourceValue = "README.md";
          hostile.movingValues = ["README.md"];
          return {
            accepted: true,
            intent: {
              ...candidate.intent,
              destination: { targetId: "src/a.ts", position: "before" },
            },
          };
        },
        onDrop: () => ({ status: "committed" }),
      },
      { targetId: "docs", position: "before", operation: "move" },
    );
    expect(result).toEqual({ accepted: false, reason: "subtree" });
    expect(subject).toEqual({ sourceValue: "src", movingValues: ["src"] });
    expect(() => {
      (subject as unknown as { sourceValue: string }).sourceValue = "README.md";
    }).toThrow();
  });

  test("refuses an accepted policy that mutates hover target, position, or operation", () => {
    const subject = treeLatchReorderSubject(nodes, "README.md", ["README.md"])!;
    const hovered: {
      targetId: string;
      position: "before" | "after" | "inside";
      operation: "move" | "copy";
    } = {
      targetId: "docs",
      position: "before",
      operation: "move",
    };
    const host = (intent: typeof hovered & { destination?: { targetId: string; position: "before" | "after" | "inside" } }): TreeReorderAuthority => ({
      projectMovingValues: () => subject.movingValues,
      canDrop: () => ({ accepted: true, intent }),
      onDrop: () => ({ status: "committed" }),
    });
    expect(
      treeAuthorityDropEligibility(nodes, subject, host({ ...hovered, targetId: "src/a.ts" }), hovered),
    ).toEqual({ accepted: false, reason: "unavailable" });
    expect(
      treeAuthorityDropEligibility(nodes, subject, host({ ...hovered, position: "after" }), hovered),
    ).toEqual({ accepted: false, reason: "unavailable" });
    expect(
      treeAuthorityDropEligibility(nodes, subject, host({ ...hovered, operation: "copy" }), hovered),
    ).toEqual({ accepted: false, reason: "unavailable" });
  });

  test("refuses in-place mutation of hover target, position, or operation", () => {
    const subject = treeLatchReorderSubject(nodes, "README.md", ["README.md"])!;
    const mutations: Array<(intent: { targetId: string; position: string; operation: string }) => void> = [
      (intent) => {
        intent.targetId = "src/a.ts";
      },
      (intent) => {
        intent.position = "after";
      },
      (intent) => {
        intent.operation = "copy";
      },
    ];
    for (const mutate of mutations) {
      const hovered = {
        targetId: "docs",
        position: "before" as const,
        operation: "move" as const,
      };
      const authority: TreeReorderAuthority = {
        projectMovingValues: () => subject.movingValues,
        canDrop: (candidate) => {
          mutate(candidate.intent);
          return { accepted: true, intent: candidate.intent };
        },
        onDrop: () => ({ status: "committed" }),
      };
      expect(treeAuthorityDropEligibility(nodes, subject, authority, hovered)).toEqual({
        accepted: false,
        reason: "unavailable",
      });
      expect(hovered).toEqual({ targetId: "docs", position: "before", operation: "move" });
    }
  });

  test("a missing authority or subject is unavailable, not a convenience fallback", () => {
    const subject = treeLatchReorderSubject(nodes, "README.md", ["README.md"])!;
    const intent = { targetId: "docs", position: "before" as const, operation: "move" as const };
    expect(treeAuthorityDropEligibility(nodes, subject, null, intent)).toEqual({
      accepted: false,
      reason: "unavailable",
    });
    expect(treeAuthorityDropEligibility(nodes, null, {
      projectMovingValues: () => ["README.md"],
      canDrop: () => ({ accepted: true, intent }),
      onDrop: () => ({ status: "committed" }),
    }, intent)).toEqual({ accepted: false, reason: "unavailable" });
  });
});
