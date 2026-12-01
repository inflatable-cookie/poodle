import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, test } from "bun:test";

import {
  createIconSet,
  defaultLucideIconSet,
  resolveIconNodes,
  search,
  x,
} from "../src/icons";
import { renderIconSetModule, selectIconSet } from "../src/icons/build.mjs";

describe("icon catalogue boundary", () => {
  test("the default Lucide set carries required generic affordances and excludes non-component icons", () => {
    for (const required of ["undo", "redo", "pin", "rotate-ccw-clock", "search", "x"] as const) {
      expect(required in defaultLucideIconSet).toBe(true);
      expect(defaultLucideIconSet[required]!.length).toBeGreaterThan(0);
    }
    expect(resolveIconNodes("history")).toBe(defaultLucideIconSet["rotate-ccw-clock"] ?? []);
    expect(defaultLucideIconSet.search).toBe(search);
    expect(defaultLucideIconSet.x).toBe(x);
    expect("biohazard" in defaultLucideIconSet).toBe(false);
  });

  test("createIconSet types selected named imports without copying them", () => {
    const icons = { search, x };
    expect(createIconSet(icons)).toBe(icons);
  });

  test("resolves every legacy alias through an operator icon set", () => {
    const expectedAliases = {
      "alert-circle": "circle-alert",
      "alert-triangle": "triangle-alert",
      "check-square": "square-check",
      "check-circle": "circle-check",
      "circle-help": "circle-question-mark",
      edit: "pencil",
      "file-question": "file-question-mark",
      filter: "list-filter",
      "more-horizontal": "ellipsis",
      "more-vertical": "ellipsis-vertical",
      "help-circle": "circle-question-mark",
      history: "rotate-ccw-clock",
      "pause-circle": "circle-pause",
      spinner: "loader-circle",
      "trash-2": "trash",
      unlock: "lock-open",
      "x-circle": "circle-x",
    };

    for (const [legacyName, canonicalName] of Object.entries(expectedAliases)) {
      const nodes = [["path", { d: canonicalName }]] as never;
      expect(resolveIconNodes(legacyName, { [canonicalName]: nodes })).toBe(nodes);
      expect(resolveIconNodes(legacyName)).toBe(
        defaultLucideIconSet[canonicalName] ?? [],
      );
    }
  });

  test("keeps direct nodes and operator icons ahead of scoped defaults", () => {
    const direct = [["path", { d: "direct" }]] as never;
    const override = [["path", { d: "override" }]] as never;

    expect(resolveIconNodes(direct)).toBe(direct);
    expect(resolveIconNodes("search", { search: override })).toBe(override);
    expect(resolveIconNodes("search")).toBe(search);
    expect(resolveIconNodes(null)).toEqual([]);
  });

  test("the build helper extracts and serializes only requested catalogue names", async () => {
    const selected = selectIconSet(
      { search, x, biohazard: [["path", { d: "unused" }]] },
      ["x", "search", "search"],
    );
    expect(Object.keys(selected)).toEqual(["search", "x"]);
    const generated = renderIconSetModule(selected);
    expect(generated).not.toContain("biohazard");
    expect(generated).not.toContain("@inflatable-cookie/poodle-core");

    const dir = mkdtempSync(join(tmpdir(), "poodle-icons-test-"));
    try {
      const modulePath = join(dir, "icons.generated.ts");
      writeFileSync(modulePath, generated);
      const imported = (await import(pathToFileURL(modulePath).href)) as Record<string, unknown>;
      expect(imported.icons).toEqual(selected);
      expect(imported.search).toEqual(search);
      expect(imported.x).toEqual(x);
      expect("biohazard" in imported).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the build helper rejects unknown names", () => {
    expect(() => selectIconSet({ search }, ["missing"])).toThrow("missing");
  });
});
