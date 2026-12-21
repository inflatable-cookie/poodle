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

function changelogWithLinks(links: Array<string>): string {
  return [
    "# Changelog",
    "",
    "## [Unreleased]",
    "",
    "## [0.9.0] - 2026-01-02",
    "",
    "### Fixed",
    "",
    "- Fixture entry.",
    "",
    "[Unreleased]: https://example.com/commits/main",
    ...links,
    "",
  ].join("\n");
}

test("fails when a released changelog section has no link, naming the missing link", () => {
  withDocs({}, (root) => {
    writeFileSync(join(root, "CHANGELOG.md"), changelogWithLinks([]));
    expect(docsLinkErrors(root)).toEqual([
      "CHANGELOG.md release 0.9.0 has no changelog link: [0.9.0]: docs/release-notes/0.9.0.md",
    ]);
  });
});

test("fails when a released changelog link points elsewhere, naming the expected link", () => {
  withDocs({}, (root) => {
    writeFileSync(
      join(root, "CHANGELOG.md"),
      changelogWithLinks(["[0.9.0]: docs/release-notes/0.8.0.md"]),
    );
    expect(docsLinkErrors(root)).toEqual([
      "CHANGELOG.md release 0.9.0 changelog link must be [0.9.0]: docs/release-notes/0.9.0.md, " +
        "found [0.9.0]: docs/release-notes/0.8.0.md",
    ]);
  });
});

test("accepts a released changelog section with its release-notes link", () => {
  withDocs({}, (root) => {
    writeFileSync(
      join(root, "CHANGELOG.md"),
      changelogWithLinks(["[0.9.0]: docs/release-notes/0.9.0.md"]),
    );
    expect(docsLinkErrors(root)).toEqual([]);
  });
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
