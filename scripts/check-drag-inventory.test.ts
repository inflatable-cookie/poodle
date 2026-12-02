import { expect, test } from "bun:test";
import { scanDragSource } from "./check-drag-inventory";

test("detects a planted HTML drag lifecycle while allowing comments", () => {
  expect(scanDragSource("row.tsx", "// removed draggable\nconst row = <div />;")).toEqual([]);
  const failures = scanDragSource("row.tsx", "const row = <div draggable ondrop={drop} />;");
  expect(failures).toHaveLength(2);
  expect(failures[0]).toContain("row.tsx:1");
});
