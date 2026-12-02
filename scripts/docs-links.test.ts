import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { docsLinkErrors } from "./docs-links.ts";

function withDocs(files: Record<string, string>, run: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), "poodle-docs-links-"));
  try {
    for (const [path, content] of Object.entries({
      "README.md": "[Knowledge](knowledge/README.md)",
      "contracts/README.md": "# Contracts",
      "guides/README.md": "# Guides",
      "knowledge/README.md": "[Specs](specs/README.md)",
      "knowledge/specs/README.md": "# Specs",
      ...files,
    })) {
      const file = join(root, "docs", path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("rejects a missing relative target and names its source", () => {
  withDocs(
    { "contracts/README.md": "[missing][spec]\n\n[spec]: ../knowledge/missing.md#rule" },
    (root) =>
      expect(docsLinkErrors(root)).toEqual([
        "docs/contracts/README.md links to missing local target ../knowledge/missing.md#rule",
      ]),
  );
});

test("requires active specs to be reachable through live knowledge links", () => {
  withDocs(
    {
      "knowledge/specs/README.md": "[Archive](archive/index.md)\n\n`001-active.md`",
      "knowledge/specs/001-active.md": "# Active",
      "knowledge/specs/archive/index.md": "[Old backlink](../001-active.md)",
    },
    (root) =>
      expect(docsLinkErrors(root)).toEqual([
        "docs/knowledge/specs/001-active.md is unreachable from docs/knowledge/README.md",
      ]),
  );
});

test("accepts reachable specs, relative directories and encoded paths", () => {
  withDocs(
    {
      "knowledge/README.md": "[Specs](specs/)",
      "knowledge/specs/README.md": [
        "[Active](001-active.md#contract)",
        "[Index](../README.md)",
        "[Notes](<design%20notes.md>)",
        "[External](https://example.com)",
        "`[Example](missing.md)`",
      ].join("\n"),
      "knowledge/specs/001-active.md": "# Contract",
      "knowledge/specs/design notes.md": "# Notes",
    },
    (root) => expect(docsLinkErrors(root)).toEqual([]),
  );
});
