import { describe, expect, test } from "bun:test";

import { expectRejection } from "../fixtures/expect-rejection";
import {
  assertInstalledScope,
  isSetupActionVersionOnlyChange,
  isSetupBunVersionOnlyChange,
  isSetupEffigyVersionOnlyChange,
} from "./scope";
import { commitAll, initPlant, writeFiles } from "./scope-test-fixture";

describe("ordinary release workflow rejection", () => {
  test("ordinary CI rejects a release.yml edit, even a spec-071 wrapper-only repair", async () => {
    const root = await initPlant();
    const baseWorkflow = [
      "name: Release",
      "on:",
      "  workflow_dispatch:",
      "jobs:",
      "  npm:",
      "    runs-on: ubuntu-latest",
      "    timeout-minutes: 10",
      "    permissions:",
      "      id-token: write",
      "    steps:",
      "      - uses: inflatable-cookie/setup-effigy@987fd556617ea2c3e0ab5cef6b47b250817f50c8 # v1.0.0",
      "        with:",
      '          version: "0.11.0"',
      "      - run: effigy release:web-certificate",
      "      - run: gh run download",
      "      - run: bun scripts/verify-npm-candidate.ts",
      '      - run: npm publish "./$tarball" --access public',
      "",
    ].join("\n");
    const checker = [
      "export function collectReleaseWorkflowFailures() {}",
      "export function collectGenericCandidateFailures() {}",
      "export function readNpmPublicationAuthority() {}",
      '// "effigy release:web-certificate"',
      "",
    ].join("\n");
    await writeFiles(root, {
      ".github/workflows/release.yml": baseWorkflow,
      "scripts/check-release-automation.ts": checker,
      "docs/knowledge/contracts/release.md": "# Release\n",
    });
    const base = await commitAll(root, "release workflow base");
    await writeFiles(root, {
      ".github/workflows/release.yml": `${baseWorkflow}# wrapper repair\n`,
      "scripts/check-release-automation.ts": `${checker}// updated check\n`,
      "docs/knowledge/contracts/release.md": "# Release\n\nUpdated wrapper note.\n",
    });
    const head = await commitAll(root, "release workflow repair");
    await expectRejection(
      assertInstalledScope(root, base, head, "ordinary"),
      /\.github\/workflows\/release\.yml: workflow surfaces require an approved lane/,
    );
  });
});

const workflow = (versionLine: string, extra = "") =>
  [
    "name: ci-web",
    "jobs:",
    "  web:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0",
    "        with:",
    `          ${versionLine}`,
    `      - run: effigy ci:web${extra}`,
    "",
  ].join("\n");

async function plantWorkflowRange(after: string, extra: Record<string, string> = {}) {
  const root = await initPlant();
  await writeFiles(root, { ".github/workflows/ci-web.yml": workflow('bun-version: "1.3.14"') });
  const base = await commitAll(root, "workflow base");
  await writeFiles(root, { ".github/workflows/ci-web.yml": after, ...extra });
  const head = await commitAll(root, "workflow head");
  return { root, base, head };
}

const setupEffigyWorkflow = (
  version: string,
  bunVersion = "1.3.14",
  actionRef = "987fd556617ea2c3e0ab5cef6b47b250817f50c8",
) =>
  [
    "name: ci-web",
    "jobs:",
    "  web:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0",
    "        with:",
    `          bun-version: "${bunVersion}"`,
    `      - uses: inflatable-cookie/setup-effigy@${actionRef} # v1.0.0`,
    "        with:",
    `          version: "${version}"`,
    "      - uses: actions/setup-node@0123456789abcdef0123456789abcdef01234567",
    "        with:",
    '          version: "20.19.0"',
    "      - run: effigy ci:web",
    "",
  ].join("\n");

async function plantSetupEffigyWorkflow(after: string) {
  const root = await initPlant();
  await writeFiles(root, {
    ".github/workflows/ci-web.yml": setupEffigyWorkflow("0.16.0"),
  });
  const base = await commitAll(root, "workflow base");
  await writeFiles(root, { ".github/workflows/ci-web.yml": after });
  const head = await commitAll(root, "workflow head");
  return { root, base, head };
}

describe("setup-bun version-input admission", () => {
  test("only setup-bun version inputs may differ, line for line", () => {
    const pinned = workflow('bun-version: "1.3.14"');
    expect(isSetupBunVersionOnlyChange(pinned, workflow('bun-version-file: "package.json"'))).toBe(
      true,
    );
    expect(isSetupBunVersionOnlyChange(pinned, workflow('bun-version: "1.4.2"'))).toBe(true);
    expect(isSetupBunVersionOnlyChange(pinned, pinned)).toBe(false);
    expect(isSetupBunVersionOnlyChange(pinned, workflow('bun-version: "1.4.2"', " --fast"))).toBe(
      false,
    );
    expect(
      isSetupBunVersionOnlyChange(pinned, workflow('bun-version: "1.4.2"') + "extra: line\n"),
    ).toBe(false);
    expect(
      isSetupBunVersionOnlyChange(
        pinned,
        pinned.replace("setup-bun@0c5077e5", "setup-bun@deadbeef"),
      ),
    ).toBe(false);
  });

  test("ordinary CI admits a workflow that only moves setup-bun to package.json", async () => {
    const { root, base, head } = await plantWorkflowRange(
      workflow('bun-version-file: "package.json"'),
    );
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.changedPaths).toContain(".github/workflows/ci-web.yml");
  });

  test("any other workflow line change still needs an approved lane", async () => {
    const { root, base, head } = await plantWorkflowRange(
      workflow('bun-version-file: "package.json"', " --fast"),
    );
    await expectRejection(
      assertInstalledScope(root, base, head, "ordinary"),
      /\.github\/workflows\/ci-web\.yml: workflow surfaces require an approved lane/,
    );
  });
});

describe("setup-effigy version-pin admission", () => {
  test("only a semver version input in setup-effigy's with block may differ", () => {
    const pinned = setupEffigyWorkflow("0.16.0");
    expect(isSetupEffigyVersionOnlyChange(pinned, setupEffigyWorkflow("0.17.0"))).toBe(true);
    expect(isSetupEffigyVersionOnlyChange(pinned, pinned)).toBe(false);
    expect(
      isSetupEffigyVersionOnlyChange(
        pinned,
        setupEffigyWorkflow("0.17.0", "1.3.14", "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"),
      ),
    ).toBe(false);
    expect(
      isSetupEffigyVersionOnlyChange(
        pinned,
        setupEffigyWorkflow("0.16.0").replace('version: "20.19.0"', 'version: "22.0.0"'),
      ),
    ).toBe(false);
    expect(
      isSetupEffigyVersionOnlyChange(pinned, `${setupEffigyWorkflow("0.17.0")}# added\n`),
    ).toBe(false);
    expect(
      isSetupEffigyVersionOnlyChange(
        pinned,
        setupEffigyWorkflow("0.17.0").replace('version: "0.17.0"\n', ""),
      ),
    ).toBe(false);
    expect(
      isSetupEffigyVersionOnlyChange(
        pinned,
        setupEffigyWorkflow("0.17.0").replace('version: "0.17.0"', 'version: "v0.17.0"'),
      ),
    ).toBe(false);
  });

  test("ordinary CI admits a workflow that only bumps setup-effigy", async () => {
    const { root, base, head } = await plantSetupEffigyWorkflow(setupEffigyWorkflow("0.17.0"));
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.changedPaths).toContain(".github/workflows/ci-web.yml");
  });

  test("ordinary CI admits setup-bun and setup-effigy pins changing together", async () => {
    const before = setupEffigyWorkflow("0.16.0", "1.3.14");
    const after = setupEffigyWorkflow("0.17.0", "1.4.2");
    expect(isSetupActionVersionOnlyChange(before, after)).toBe(true);

    const { root, base, head } = await plantSetupEffigyWorkflow(after);
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.changedPaths).toContain(".github/workflows/ci-web.yml");
  });

  test("uses, line additions or removals, and another action's version still need approval", async () => {
    const rejected = [
      setupEffigyWorkflow("0.17.0", "1.3.14", "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"),
      `${setupEffigyWorkflow("0.17.0")}# added\n`,
      setupEffigyWorkflow("0.17.0").replace("      - run: effigy ci:web\n", ""),
      setupEffigyWorkflow("0.17.0").replace('version: "20.19.0"', 'version: "22.0.0"'),
      setupEffigyWorkflow("0.17.0", "1.4.2").replace(
        "      - run: effigy ci:web\n",
        "      - run: effigy ci:web --fast\n",
      ),
    ];
    for (const after of rejected) {
      const { root, base, head } = await plantSetupEffigyWorkflow(after);
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        /\.github\/workflows\/ci-web\.yml: workflow surfaces require an approved lane/,
      );
    }
  });
});
