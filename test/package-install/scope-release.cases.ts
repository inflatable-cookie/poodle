import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expectRejection } from "../fixtures/expect-rejection";
import { assertInstalledScope } from "./scope";
import { commitAll, initPlant, writeFiles } from "./scope-test-fixture";

// Exact retained normalization fixture, committed locally so tests do not
// depend on the retained PR, branch, or Git object at runtime.
const ordinaryChangelogBefore = readFileSync(
  join(import.meta.dir, "fixtures/changelog-maintenance-before.md"),
  "utf8",
);
const ordinaryChangelogAfter = readFileSync(
  join(import.meta.dir, "fixtures/changelog-maintenance-after.md"),
  "utf8",
);

async function plantOrdinaryChangelogRange(
  after: string,
  extraFiles: Record<string, string> = {},
): Promise<{ root: string; base: string; head: string }> {
  const root = await initPlant();
  await writeFiles(root, { "CHANGELOG.md": ordinaryChangelogBefore });
  const base = await commitAll(root, "ordinary changelog base");
  await writeFiles(root, { "CHANGELOG.md": after, ...extraFiles });
  const head = await commitAll(root, "ordinary changelog head");
  return { root, base, head };
}

describe("ordinary release surface scope", () => {
  test("ordinary admits a changelog-only normalization", async () => {
    const { root, base, head } = await plantOrdinaryChangelogRange(ordinaryChangelogAfter, {});
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.changedPaths).toEqual(["CHANGELOG.md"]);
  });

  test("ordinary changelog maintenance rejects semantic inventory mutations", async () => {
    const plants = {
      version: ordinaryChangelogAfter.replace("## [0.3.0]", "## [0.3.1]"),
      date: ordinaryChangelogAfter.replace("2026-09-05", "2026-09-06"),
      link: ordinaryChangelogAfter.replace(
        "docs/release-notes/0.3.0.md",
        "docs/release-notes/changed.md",
      ),
      entry: ordinaryChangelogAfter.replace("shared motion policy", "changed motion policy"),
      unreleased: ordinaryChangelogAfter.replace(
        "## [Unreleased]\n",
        "## [Unreleased]\n\n- A real unreleased entry.\n",
      ),
      removedRelease: ordinaryChangelogAfter.replace(
        /\n## \[0\.2\.2\][\s\S]*?(?=\n## \[0\.2\.0\])/,
        "",
      ),
    };
    for (const changelog of Object.values(plants)) {
      const { root, base, head } = await plantOrdinaryChangelogRange(changelog, {});
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        "certification scope rejected forbidden release surface: CHANGELOG.md",
      );
    }
  });

  test("ordinary changelog maintenance rejects mixed ranges and ambiguity", async () => {
    const cases: Array<{ after: string; extraFiles: Record<string, string> }> = [
      {
        after: ordinaryChangelogAfter,
        extraFiles: {
          "packages/core/src/release-stowaway.ts": "export {};\n",
        },
      },
      {
        after: ordinaryChangelogAfter.replace(
          "### Added\n",
          "#### Unsupported nested release heading\n",
        ),
        extraFiles: {},
      },
    ];
    for (const { after, extraFiles } of cases) {
      const { root, base, head } = await plantOrdinaryChangelogRange(after, extraFiles);
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        "certification scope rejected forbidden release surface: CHANGELOG.md",
      );
    }
  });

  test("ordinary CI refuses a lone release-note change instead of promoting it", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "lone release note base");
    await writeFiles(root, { "docs/release-notes/0.4.0.md": "# Poodle 0.4.0\n" });
    const head = await commitAll(root, "lone release note head");
    await expectRejection(
      assertInstalledScope(root, base, head, "ordinary"),
      "certification scope rejected forbidden release surface: docs/release-notes/0.4.0.md",
    );
  });
});
