import { afterAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { expectRejection } from "../fixtures/expect-rejection";
import {
  CERTIFICATION_WRITABLE_PATHS,
  CANDIDATE_WRITABLE_PATHS,
  G18_006_WRITABLE_PATHS,
  G16_054_CANDIDATE_SCOPE_MODE,
  G18_006_CANDIDATE_SCOPE_MODE,
  assertCertificationScope,
  assertInstalledScope,
  emitsCertificationReceipt,
  formatInstalledRunOutput,
  readInstalledScopeMode,
} from "./scope";
import { cleanScopePlants, commitAll, initPlant, writeFiles } from "./scope-test-fixture";

// Effigy's web-scope selector runs this file as the suite entry point.
import "./scope-candidate.cases";
import "./scope-candidate-repair.cases";
import "./scope-cargo.cases";
import "./scope-git.cases";
import "./scope-js.cases";
import "./scope-release.cases";
import "./scope-workflows.cases";

afterAll(cleanScopePlants);

test("literal allowlisted paths exist in the repository", () => {
  const root = join(import.meta.dir, "../..");
  const paths = [
    ...CERTIFICATION_WRITABLE_PATHS,
    ...CANDIDATE_WRITABLE_PATHS,
    ...G18_006_WRITABLE_PATHS,
  ];
  expect(paths.filter((path) => !path.includes("*") && !existsSync(join(root, path)))).toEqual([]);
});

describe("installed-package scope routing", () => {
  test("unset and ordinary resolve to ordinary; strict and candidate stay explicit", () => {
    expect(readInstalledScopeMode(undefined)).toBe("ordinary");
    expect(readInstalledScopeMode("ordinary")).toBe("ordinary");
    expect(readInstalledScopeMode("strict")).toBe("strict");
    expect(readInstalledScopeMode(G16_054_CANDIDATE_SCOPE_MODE)).toBe(G16_054_CANDIDATE_SCOPE_MODE);
    expect(readInstalledScopeMode(G18_006_CANDIDATE_SCOPE_MODE)).toBe(G18_006_CANDIDATE_SCOPE_MODE);
    expect(emitsCertificationReceipt("ordinary")).toBe(false);
    expect(emitsCertificationReceipt("strict")).toBe(true);
    expect(emitsCertificationReceipt(G16_054_CANDIDATE_SCOPE_MODE)).toBe(true);
    expect(emitsCertificationReceipt(G18_006_CANDIDATE_SCOPE_MODE)).toBe(true);
  });

  test("unknown mode rejects instead of becoming ordinary", () => {
    expect(() => readInstalledScopeMode("typo")).toThrow(
      /must be ordinary, strict, or g16\.054-candidate, g18\.006-candidate: typo/,
    );
    expect(() => readInstalledScopeMode("strict ")).toThrow(
      /must be ordinary, strict, or g16\.054-candidate, g18\.006-candidate/,
    );
  });

  test("ordinary output cannot print a certification receipt hash", () => {
    const ordinary = formatInstalledRunOutput({
      mode: "ordinary",
      sourceCommit: "a".repeat(40),
      bunVersion: "1.5.0",
      falsificationReceipts: [],
      receiptSha256: "should-not-leak",
      receipt: { kind: "poodle-installed-web-distribution" },
    });
    expect(ordinary).not.toContain("receiptSha256");
    expect(ordinary).not.toContain("poodle-installed-web-distribution");
    expect(ordinary).toContain('"mode": "ordinary"');
    expect(ordinary).toContain('"bunVersion": "1.5.0"');
    const strict = formatInstalledRunOutput({
      mode: "strict",
      sourceCommit: "a".repeat(40),
      bunVersion: "1.5.0",
      falsificationReceipts: [],
      receiptSha256: "abc123",
      receipt: { kind: "poodle-installed-web-distribution" },
    });
    expect(strict).toContain("receiptSha256");
    expect(strict).toContain("abc123");
    expect(strict).toContain('"bunVersion": "1.5.0"');
  });

  test("ordinary empty range passes and is not certification", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const commit = await commitAll(root, "empty range base");
    const proof = await assertInstalledScope(root, commit, commit, "ordinary");
    expect(proof.mode).toBe("ordinary");
    expect(proof.changedPaths).toEqual([]);
    expect(emitsCertificationReceipt(proof.mode)).toBe(false);
  });

  test("ordinary feature source path passes", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "feature base");
    await writeFiles(root, {
      "packages/svelte/components/src/Tabs.svelte": "<div>tabs</div>\n",
    });
    const head = await commitAll(root, "ordinary feature");
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.changedPaths).toEqual(["packages/svelte/components/src/Tabs.svelte"]);
    expect(emitsCertificationReceipt(proof.mode)).toBe(false);
  });

  test("ordinary allowlist-shaped paths still do not become certification", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "allowlist base");
    await writeFiles(root, { "tasks/effigy.tasks.toml": "task\n" });
    const head = await commitAll(root, "allowlist-shaped ordinary");
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.mode).toBe("ordinary");
    expect(proof.changedPaths).toEqual(["tasks/effigy.tasks.toml"]);
    expect(emitsCertificationReceipt(proof.mode)).toBe(false);
  });

  test("ordinary workflow, release, version, and registry paths reject before build", async () => {
    const cases = [
      [".github/workflows/release.yml", "workflow"],
      ["CHANGELOG.md", "release"],
      ["packages/core/package.json", "version"],
      [".npmrc", "registry"],
      ["scripts/publish/release.ts", "release"],
    ] as const;
    for (const [path, surface] of cases) {
      const root = await initPlant();
      await writeFiles(root, { "README.md": "base\n" });
      const base = await commitAll(root, "forbidden base");
      await writeFiles(root, { [path]: "planted\n" });
      const head = await commitAll(root, "forbidden mutation");
      const message =
        surface === "workflow"
          ? `certification scope rejected ${path}: workflow surfaces require an approved lane`
          : `certification scope rejected forbidden ${surface} surface: ${path}`;
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        new RegExp(message),
      );
    }
  });

  test("strict empty range still fails", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const commit = await commitAll(root, "strict empty");
    await expectRejection(
      assertCertificationScope(root, commit, commit, "strict"),
      "certification scope found no changed paths",
    );
  });

  test("strict keeps the g16.059 allowlist", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "strict base");
    await writeFiles(root, {
      "packages/svelte/components/src/Tabs.svelte": "<div>tabs</div>\n",
    });
    const head = await commitAll(root, "strict feature");
    await expectRejection(
      assertCertificationScope(root, base, head, "strict"),
      "certification scope rejected paths outside writable allowlist: packages/svelte/components/src/Tabs.svelte",
    );
  });

  test("strict accepts a g16.059 writable path", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "strict writable base");
    await writeFiles(root, { "tasks/effigy.tasks.toml": "task\n" });
    const head = await commitAll(root, "strict writable");
    const proof = await assertCertificationScope(root, base, head, "strict");
    expect(proof.mode).toBe("strict");
    expect(proof.changedPaths).toEqual(["tasks/effigy.tasks.toml"]);
  });
});
