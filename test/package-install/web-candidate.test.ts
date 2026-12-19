// g18.032 / spec 071: focused laws for version-independent web-candidate
// admission. Synthetic ranges prove a future target version and its native
// lockstep transition are admitted, while partial, stale, source, workflow,
// registry and uncoordinated Cargo changes fail closed before any build.

import type { FixtureFiles } from "./fixture-files";
import { expectRejection } from "../fixtures/expect-rejection";
import { afterAll, describe, expect, test, setDefaultTimeout } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SVELTE_SMOKE_LOCK_PATH } from "../../scripts/release-versioning";
import {
  assertCandidateCargoManifestHonesty,
  internalJsDependencyRange,
  LOCKSTEP_CARGO_LOCK_PATHS,
  LOCKSTEP_CARGO_MANIFEST_PATHS,
  requireExactCommit,
} from "./scope";
import {
  assertWebCandidateScope,
  assertWebPreviewScope,
  deriveWebCandidateBase,
  deriveWebCandidateVersions,
  isWebCandidateEvidencePath,
  WEB_CANDIDATE_MODE,
} from "./web-candidate";

const plantRoots: Array<string> = [];
let gitTemplate: string | undefined;
const plantTemplates = new Map<
  string,
  { root: string; base: string; frozen: string; head: string }
>();

// Git-plant cases used to hit bun's default 5s timeout under load (13 of 25
// failed at Queue's gate; pre-optimization 21/21 passed in 31s at load 32).
// Reusing one inited git dir cuts the repeated `git init` work, and every
// duplicate is produced by `git clone --shared` — never a raw copy of a
// `.git` directory, which races git's own transient lock files: a detached
// post-commit maintenance left `.git/objects/maintenance.lock` mid-copy and
// cpSync died with ENOENT in required CI (review of this leaf, 2026-09-28).
// Measured 2026-09-28 with the clone reuse at ambient load 50–83: 21/21 in
// 12–15s, slowest case 1.3s — clone is also faster per plant than the copy
// was (cpSync measured 5.1s idle / 7.6s loaded). The 20s cap keeps ~15x
// headroom over the loaded slowest case.
setDefaultTimeout(20_000);

afterAll(() => {
  for (const root of plantRoots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const GIT_IDENTITY = {
  GIT_AUTHOR_NAME: "Poodle Certification",
  GIT_AUTHOR_EMAIL: "poodle-certification@example.invalid",
  GIT_COMMITTER_NAME: "Poodle Certification",
  GIT_COMMITTER_EMAIL: "poodle-certification@example.invalid",
};

async function runGit(cwd: string, args: Array<string>): Promise<string> {
  const child = Bun.spawn(["git", ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...GIT_IDENTITY },
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${stderr.trim()}`);
  }
  return stdout;
}

async function writeFiles(root: string, files: Record<string, string>): Promise<void> {
  for (const [path, contents] of Object.entries(files)) {
    const parts = path.split("/");
    if (parts.length > 1) {
      mkdirSync(join(root, ...parts.slice(0, -1)), { recursive: true });
    }
    await Bun.write(join(root, path), contents);
  }
}

async function commitAll(root: string, message: string): Promise<string> {
  await runGit(root, ["add", "--all"]);
  await runGit(root, ["commit", "--quiet", "-m", message]);
  return requireExactCommit((await runGit(root, ["rev-parse", "HEAD"])).trim(), "plant commit");
}

/**
 * Duplicate a git repository with git itself. Clones share objects through
 * alternates instead of copying `.git`, so no reader can race a lock file the
 * source repo's detached maintenance writes and deletes.
 */
async function cloneRepo(sourceRoot: string): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), "poodle-web-candidate-test-"));
  plantRoots.push(root);
  await runGit(tmpdir(), ["clone", "--shared", "--quiet", sourceRoot, root]);
  return root;
}

async function initPlant(): Promise<string> {
  if (gitTemplate === undefined) {
    gitTemplate = mkdtempSync(join(tmpdir(), "poodle-web-candidate-git-"));
    plantRoots.push(gitTemplate);
    await runGit(gitTemplate, ["init", "--quiet"]);
  }
  return cloneRepo(gitTemplate);
}

async function clonePlant(source: {
  root: string;
  base: string;
  frozen: string;
  head: string;
}): Promise<{ root: string; base: string; frozen: string; head: string }> {
  return {
    root: await cloneRepo(source.root),
    base: source.base,
    frozen: source.frozen,
    head: source.head,
  };
}

function jsManifests(version: string): FixtureFiles {
  const coreRequirement = internalJsDependencyRange(version);
  return {
    "package.json": `${JSON.stringify({ name: "poodle", version, private: true }, null, 2)}\n`,
    "packages/core/package.json": `${JSON.stringify(
      { name: "@inflatable-cookie/poodle-core", version },
      null,
      2,
    )}\n`,
    "packages/svelte/components/package.json": `${JSON.stringify(
      {
        name: "@inflatable-cookie/poodle-svelte",
        version,
        dependencies: { "@inflatable-cookie/poodle-core": coreRequirement },
      },
      null,
      2,
    )}\n`,
    "packages/react/components/package.json": `${JSON.stringify(
      {
        name: "@inflatable-cookie/poodle-react",
        version,
        private: true,
        dependencies: { "@inflatable-cookie/poodle-core": coreRequirement },
      },
      null,
      2,
    )}\n`,
  };
}

function changelog(version: string | null): string {
  return [
    "# Changelog",
    "",
    "Notable changes to Poodle are recorded here.",
    "",
    "## [Unreleased]",
    "",
    ...(version
      ? [`## [${version}] - 2026-09-13`, "", "### Added", "", `- ${version} entry.`, ""]
      : []),
    "[Unreleased]: https://github.com/inflatable-cookie/poodle/commits/main",
    ...(version ? [`[${version}]: docs/release-notes/${version}.md`] : []),
    "",
  ].join("\n");
}

function bunLock(version: string): string {
  const coreRequirement = internalJsDependencyRange(version);
  return `${JSON.stringify(
    {
      lockfileVersion: 1,
      workspaces: {
        "": { name: "poodle" },
        "packages/core": { name: "@inflatable-cookie/poodle-core", version },
        "packages/svelte/components": {
          name: "@inflatable-cookie/poodle-svelte",
          version,
          dependencies: { "@inflatable-cookie/poodle-core": coreRequirement },
        },
        "packages/react/components": {
          name: "@inflatable-cookie/poodle-react",
          version,
          dependencies: { "@inflatable-cookie/poodle-core": coreRequirement },
        },
      },
    },
    null,
    2,
  )}\n`;
}

function smokeLock(version: string): string {
  const coreRequirement = internalJsDependencyRange(version);
  return `${JSON.stringify(
    {
      lockfileVersion: 1,
      configVersion: 1,
      workspaces: {
        "": {
          name: "@inflatable-cookie/poodle-install-smoke",
          dependencies: {
            "@inflatable-cookie/poodle-core": "file:../../core",
            "@inflatable-cookie/poodle-svelte": "file:../components",
          },
        },
      },
      packages: {
        "@inflatable-cookie/poodle-svelte": [
          "@inflatable-cookie/poodle-svelte@file:../components",
          {
            dependencies: {
              "@inflatable-cookie/poodle-core": coreRequirement,
            },
          },
        ],
        svelte: ["svelte@5.56.8", "", {}, "sha512-unchanged"],
      },
    },
    null,
    2,
  )}\n`;
}

const CARGO_CRATE_NAMES: FixtureFiles = {
  "packages/codegen/Cargo.toml": "poodle-codegen",
  "packages/contracts/adapter/Cargo.toml": "poodle-adapter",
  "packages/contracts/components/Cargo.toml": "poodle-specs",
  "packages/contracts/conformance/Cargo.toml": "poodle-conformance",
  "packages/contracts/events/Cargo.toml": "poodle-events",
  "packages/contracts/headless/Cargo.toml": "poodle-headless",
  "packages/contracts/ir/Cargo.toml": "poodle-ir",
  "packages/contracts/layout/Cargo.toml": "poodle-layout",
  "packages/contracts/markdown/Cargo.toml": "poodle-markdown",
  "packages/contracts/node/Cargo.toml": "poodle-node",
  "packages/contracts/style/Cargo.toml": "poodle-style",
  "packages/contracts/tokens/Cargo.toml": "poodle-tokens",
  "packages/gpui/adapter/Cargo.toml": "poodle-gpui",
  "packages/gpui/node-backend/Cargo.toml": "poodle-gpui-node-backend",
  "packages/gpui/preview/Cargo.toml": "poodle-gpui-preview",
  "packages/render/Cargo.toml": "poodle-render",
  "packages/specimens/Cargo.toml": "poodle-specimens",
};

function cargoManifests(version: string): Record<string, string> {
  return Object.fromEntries(
    LOCKSTEP_CARGO_MANIFEST_PATHS.map((path) => [
      path,
      [
        "[package]",
        'name = "' + CARGO_CRATE_NAMES[path] + '"',
        'version = "' + version + '"',
        "publish = false",
        "",
        ...(path === "packages/render/Cargo.toml"
          ? [
              "[dependencies]",
              'poodle-node = { version = "' + version + '", path = "../contracts/node" }',
              "",
            ]
          : []),
      ].join("\n"),
    ]),
  );
}

function renderManifestWithRequirement(version: string, fields: string): string {
  const path = "packages/render/Cargo.toml";
  const manifest = cargoManifests(version)[path];
  if (manifest === undefined) {
    throw new Error("renderer manifest fixture is missing");
  }
  return manifest.replace(
    `poodle-node = { version = "${version}", path = "../contracts/node" }`,
    `poodle-node = { version = "${version}", path = "../contracts/node"${fields ? `, ${fields}` : ""} }`,
  );
}

function minimalCargoManifestWithRequirement(version: string, fields: string): string {
  return [
    "[package]",
    'name = "poodle-render"',
    `version = "${version}"`,
    "publish = false",
    "",
    "[dependencies]",
    `poodle-node = { version = "${version}", path = "../contracts/node"${fields ? `, ${fields}` : ""} }`,
    "",
  ].join("\n");
}

function renderManifestWithCandidateRequirements(version: string): string {
  return [
    renderManifestWithRequirement(version, 'features = ["fixtures"]'),
    "[dev-dependencies]",
    `poodle-headless = { version = "${version}", path = "../contracts/headless", features = ["a", "b"] }`,
    "[build-dependencies]",
    `poodle-specs = { version = "${version}", path = "../contracts/components", features = ["build"], default-features = false, optional = true, package = "poodle-specs" }`,
    "",
  ].join("\n");
}

function cargoLock(version: string, localPackages: Array<string>): string {
  return [
    "# generated fixture Cargo lock",
    "version = 4",
    "",
    ...localPackages.flatMap((name, index) => [
      "[[package]]",
      'name = "' + name + '"',
      'version = "' + version + '"',
      ...(index === 0 && localPackages.length > 1
        ? ["dependencies = [", ' "' + localPackages[1] + " " + version + '"', "]"]
        : []),
      "",
    ]),
    "[[package]]",
    'name = "serde"',
    'version = "1.0.0"',
    'source = "registry+https://github.com/rust-lang/crates.io-index"',
    'checksum = "unchanged"',
    "",
  ].join("\n");
}

function cargoLocks(version: string): FixtureFiles {
  return {
    [LOCKSTEP_CARGO_LOCK_PATHS[0]]: cargoLock(version, ["poodle-codegen", "poodle-ir"]),
    [LOCKSTEP_CARGO_LOCK_PATHS[1]]: cargoLock(version, ["poodle-gpui-node-backend", "poodle-node"]),
    [LOCKSTEP_CARGO_LOCK_PATHS[2]]: cargoLock(version, [
      "poodle-gpui-preview",
      "poodle-gpui-node-backend",
    ]),
  };
}

function baseFiles(): FixtureFiles {
  return {
    ...jsManifests("0.4.0"),
    "bun.lock": bunLock("0.4.0"),
    [SVELTE_SMOKE_LOCK_PATH]: smokeLock("0.4.0"),
    "CHANGELOG.md": changelog(null),
    "changelog.d/existing.md": "Existing fragment\n",
    "docs/release-notes/README.md": "# Release notes\n",
    ...cargoManifests("0.4.0"),
    ...cargoLocks("0.4.0"),
  };
}

function frozenFiles(target: string): FixtureFiles {
  return {
    ...jsManifests(target),
    "bun.lock": bunLock(target),
    [SVELTE_SMOKE_LOCK_PATH]: smokeLock(target),
    "CHANGELOG.md": changelog(target),
    "docs/release-notes/README.md": `# Release notes\n\n- [${target}]\n`,
    [`docs/release-notes/${target}.md`]: `# Poodle ${target}\n`,
    ...cargoManifests(target),
    ...cargoLocks(target),
  };
}

async function plantCandidate(
  target: string,
  options: {
    baseExtra?: Record<string, string>;
    frozenExtra?: Record<string, string>;
    evidenceExtra?: Record<string, string>;
    deleteFragment?: boolean;
  } = {},
): Promise<{ root: string; base: string; frozen: string; head: string }> {
  const extras =
    options.baseExtra !== undefined ||
    options.frozenExtra !== undefined ||
    options.evidenceExtra !== undefined ||
    options.deleteFragment === true;
  if (!extras) {
    const cached = plantTemplates.get(target);
    if (cached) {
      return clonePlant(cached);
    }
  }

  const root = await initPlant();
  await writeFiles(root, { ...baseFiles(), ...(options.baseExtra ?? {}) });
  const base = await commitAll(root, "candidate base");
  await writeFiles(root, { ...frozenFiles(target), ...(options.frozenExtra ?? {}) });
  if (options.deleteFragment) {
    rmSync(join(root, "changelog.d/existing.md"));
  }
  const frozen = await commitAll(root, `frozen ${target} release inputs`);
  await writeFiles(root, {
    "docs/evidence/nucleus/planted.json": `${JSON.stringify({ source_commit: frozen })}\n`,
    ...(options.evidenceExtra ?? {}),
  });
  const head = await commitAll(root, "candidate evidence");
  const planted = { root, base, frozen, head };
  if (!extras) {
    plantTemplates.set(target, planted);
  }
  return extras ? planted : clonePlant(planted);
}

async function expectCargoRequirementFieldChangeRejected(
  before: string,
  after: string,
  expected:
    | string
    | RegExp = /candidate scope rejected unauthorized Cargo manifest change in packages\/render\/Cargo\.toml/,
): Promise<void> {
  const renderPath = "packages/render/Cargo.toml";
  const root = await initPlant();
  await writeFiles(root, { [renderPath]: minimalCargoManifestWithRequirement("0.4.0", before) });
  const base = await commitAll(root, "Cargo requirement base");
  await writeFiles(root, { [renderPath]: minimalCargoManifestWithRequirement("0.5.0", after) });
  const head = await commitAll(root, "Cargo requirement mutation");
  await expectRejection(
    assertCandidateCargoManifestHonesty(root, base, head, [renderPath], {
      sourceVersion: "0.4.0",
      targetVersion: "0.5.0",
      cargoManifestPaths: [renderPath],
    }),
    expected,
  );
}

describe("web candidate versions", () => {
  test("derive base and target versions from the compared commits", async () => {
    const { root, base, head } = await plantCandidate("0.5.0");
    expect(await deriveWebCandidateVersions(root, base, head)).toEqual({
      sourceVersion: "0.4.0",
      targetVersion: "0.5.0",
    });
  });

  test("reject a non-increasing target and a post-1.0 target", async () => {
    const same = await plantCandidate("0.4.0");
    await expectRejection(
      deriveWebCandidateVersions(same.root, same.base, same.head),
      /target version to exceed the base version/,
    );

    const postOne = await initPlant();
    await writeFiles(postOne, baseFiles());
    const base = await commitAll(postOne, "candidate base");
    await writeFiles(postOne, {
      "package.json": `${JSON.stringify({ name: "poodle", version: "1.0.0", private: true }, null, 2)}\n`,
    });
    const head = await commitAll(postOne, "post-1.0 target");
    await expectRejection(
      deriveWebCandidateVersions(postOne, base, head),
      /rejected target version 1\.0\.0: expected a pre-1\.0 semantic version/,
    );
  });
});

const withDevRequirement = (manifest: string, version: string): string =>
  `${manifest}[dev-dependencies]\npoodle-node = { version = "${version}", path = "../contracts/node" }\n`;

describe("web candidate admission", () => {
  test("admits folded fragment deletion and walks back over the freeze commit", async () => {
    const { root, base, head } = await plantCandidate("0.4.1", { deleteFragment: true });
    expect((await assertWebCandidateScope(root, base, head)).changedPaths).toContain(
      "changelog.d/existing.md",
    );
    await runGit(root, ["branch", "-f", "integration", head]);
    expect(await deriveWebCandidateBase(root, head, "integration")).toBe(base);
  });

  test.each([
    ["addition", "changelog.d/new.md"],
    ["edit", "changelog.d/existing.md"],
  ])("rejects fragment %s in the freeze commit", async (_change, path) => {
    const { root, base, head } = await plantCandidate("0.4.1", {
      frozenExtra: { [path]: "Changed fragment\n" },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /only admits fragment deletions/,
    );
  });

  test("rejects fragment deletion after the freeze commit", async () => {
    const { root, base, head: previous } = await plantCandidate("0.4.1");
    rmSync(join(root, "changelog.d/existing.md"));
    const head = await commitAll(root, "late fragment deletion");
    expect(head).not.toBe(previous);
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /only admits fragment deletions/,
    );
  });

  test("ordinary installed-package CI routes a planted 0.4.1 candidate through generic admission", async () => {
    const { root, base, head } = await plantCandidate("0.4.1");
    const proof = await assertWebPreviewScope(root, base, head, "ordinary");
    expect(proof.mode).toBe(WEB_CANDIDATE_MODE);
    expect(proof.changedPaths).toContain("docs/release-notes/0.4.1.md");
  });

  test("admit a synthetic 0.4.1 candidate", async () => {
    const { root, base, head } = await plantCandidate("0.4.1");
    const proof = await assertWebCandidateScope(root, base, head);
    expect(proof.sourceVersion).toBe("0.4.0");
    expect(proof.targetVersion).toBe("0.4.1");
    expect(proof.releaseNotePath).toBe("docs/release-notes/0.4.1.md");
    expect(proof.changedPaths).toContain("packages/render/Cargo.toml");
    expect(proof.changedPaths).toContain(LOCKSTEP_CARGO_LOCK_PATHS[1]);
  });

  test("admit a synthetic 0.5.0 candidate", async () => {
    const { root, base, head } = await plantCandidate("0.5.0");
    const proof = await assertWebCandidateScope(root, base, head);
    expect(proof.targetVersion).toBe("0.5.0");
  });

  test("reject an exact internal web dependency pin", async () => {
    const { root, base, head } = await plantCandidate("0.4.5", {
      frozenExtra: {
        "packages/svelte/components/package.json": `${JSON.stringify(
          {
            name: "@inflatable-cookie/poodle-svelte",
            version: "0.4.5",
            dependencies: { "@inflatable-cookie/poodle-core": "0.4.5" },
          },
          null,
          2,
        )}\n`,
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /internal JS dependency .* >=0\.4\.0 <0\.5 -> >=0\.4\.5 <0\.5, found >=0\.4\.0 <0\.5 -> 0\.4\.5/,
    );
  });

  test("reject a wrong-floor internal web dependency range", async () => {
    const { root, base, head } = await plantCandidate("0.4.5", {
      frozenExtra: {
        "packages/react/components/package.json": `${JSON.stringify(
          {
            name: "@inflatable-cookie/poodle-react",
            version: "0.4.5",
            private: true,
            dependencies: { "@inflatable-cookie/poodle-core": ">=0.4.4 <0.5" },
          },
          null,
          2,
        )}\n`,
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /internal JS dependency .* >=0\.4\.0 <0\.5 -> >=0\.4\.5 <0\.5, found >=0\.4\.0 <0\.5 -> >=0\.4\.4 <0\.5/,
    );
  });

  test("reject a partial lockstep bump", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        "packages/react/components/package.json": `${JSON.stringify(
          { name: "@inflatable-cookie/poodle-react", version: "0.4.0", private: true },
          null,
          2,
        )}\n`,
      },
    });
    await expectRejection(assertWebCandidateScope(root, base, head), /carry version 0.5.0/);
  });

  test("reject a stale internal web dependency requirement", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        "packages/react/components/package.json": `${JSON.stringify(
          {
            name: "@inflatable-cookie/poodle-react",
            version: "0.5.0",
            private: true,
            dependencies: { "@inflatable-cookie/poodle-core": "0.4.0" },
          },
          null,
          2,
        )}\n`,
      },
    });
    await expectRejection(assertWebCandidateScope(root, base, head), /internal JS dependency/);
  });

  test("reject arbitrary source that rides the bump", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      evidenceExtra: { "packages/core/src/unauthorized.ts": "export const planted = true;\n" },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /paths outside the release-input and evidence surfaces/,
    );
  });

  test("reject a workflow change that rides the bump", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      evidenceExtra: { ".github/workflows/release.yml": "name: Release\n" },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /paths outside the release-input and evidence surfaces/,
    );
  });

  test("reject a registry change that rides the bump", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      evidenceExtra: { ".npmrc": "registry=https://example.invalid\n" },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /paths outside the release-input and evidence surfaces/,
    );
  });

  test("reject an uncoordinated Cargo publication change in the frozen bump", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        "packages/render/Cargo.toml": cargoManifests("0.5.0")[
          "packages/render/Cargo.toml"
        ]!.replace("publish = false", "publish = true"),
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /Cargo publication\/registry\/source content/,
    );
  });

  test("admit version-only Cargo requirement bumps with unchanged dependency fields", async () => {
    const renderPath = "packages/render/Cargo.toml";
    const { root, base, head } = await plantCandidate("0.5.0", {
      baseExtra: { [renderPath]: renderManifestWithCandidateRequirements("0.4.0") },
      frozenExtra: { [renderPath]: renderManifestWithCandidateRequirements("0.5.0") },
    });

    const proof = await assertWebCandidateScope(root, base, head);
    expect(proof.targetVersion).toBe("0.5.0");
  });

  test("reject changed Cargo feature values alongside a version bump", () =>
    expectCargoRequirementFieldChangeRejected('features = ["a"]', 'features = ["b"]'));

  test("reject adding a Cargo feature alongside a version bump", () =>
    expectCargoRequirementFieldChangeRejected('features = ["a"]', 'features = ["a", "b"]'));

  test("reject adding the Cargo features field alongside a version bump", () =>
    expectCargoRequirementFieldChangeRejected("", 'features = ["fixtures"]'));

  test("reject removing the Cargo features field alongside a version bump", () =>
    expectCargoRequirementFieldChangeRejected('features = ["fixtures"]', ""));

  test("reject changing another Cargo dependency field alongside a version bump", () =>
    expectCargoRequirementFieldChangeRejected("optional = false", "optional = true"));

  test("reject unchanged Cargo registry, source, Git, and selector keys", async () => {
    const transportFields = [
      'registry = "internal", source = "registry+https://example.invalid"',
      'git = "https://example.invalid/poodle.git", branch = "main", tag = "v0.5.3", rev = "abcdef123456"',
    ];
    for (const fields of transportFields) {
      await expectCargoRequirementFieldChangeRejected(
        fields,
        fields,
        /Cargo publication\/registry\/source content/,
      );
    }
  });

  test("reject a retargeted intra-repository Cargo dependency path", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        "packages/render/Cargo.toml": cargoManifests("0.5.0")[
          "packages/render/Cargo.toml"
        ]!.replace('path = "../contracts/node"', 'path = "../contracts/evil"'),
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /candidate scope rejected unauthorized Cargo manifest change in packages\/render\/Cargo\.toml/,
    );
  });

  test("reject an unchanged stale intra-repository Cargo requirement", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        "packages/render/Cargo.toml": cargoManifests("0.5.0")[
          "packages/render/Cargo.toml"
        ]!.replace(
          'poodle-node = { version = "0.5.0", path = "../contracts/node" }',
          'poodle-node = { version = "0.4.0", path = "../contracts/node" }',
        ),
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /requires intra-repository Cargo requirement poodle-node in \[dependencies\] of packages\/render\/Cargo\.toml to move 0\.4\.0 -> 0\.5\.0, found 0\.4\.0 -> 0\.4\.0/,
    );
  });

  test("validate duplicate-section Cargo requirements independently", async () => {
    const renderPath = "packages/render/Cargo.toml";

    const root = await initPlant();
    await writeFiles(root, {
      ...baseFiles(),
      [renderPath]: withDevRequirement(cargoManifests("0.4.0")[renderPath]!, "0.4.0"),
    });
    const base = await commitAll(root, "candidate base with dev requirement");
    await writeFiles(root, {
      ...frozenFiles("0.5.0"),
      [renderPath]: withDevRequirement(
        cargoManifests("0.5.0")[renderPath]!.replace(
          'poodle-node = { version = "0.5.0", path = "../contracts/node" }',
          'poodle-node = { version = "0.4.0", path = "../contracts/node" }',
        ),
        "0.5.0",
      ),
    });
    const frozen = await commitAll(root, "frozen 0.5.0 with shadowed stale requirement");
    await writeFiles(root, {
      "docs/evidence/nucleus/planted.json": `${JSON.stringify({ source_commit: frozen })}\n`,
    });
    const head = await commitAll(root, "candidate evidence");
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /requires intra-repository Cargo requirement poodle-node in \[dependencies\] of packages\/render\/Cargo\.toml to move 0\.4\.0 -> 0\.5\.0, found 0\.4\.0 -> 0\.4\.0/,
    );
  });

  test("reject third-party Cargo lock drift beside the coordinated Poodle bump", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        [LOCKSTEP_CARGO_LOCK_PATHS[1]]: cargoLocks("0.5.0")[LOCKSTEP_CARGO_LOCK_PATHS[1]]!.replace(
          'version = "1.0.0"',
          'version = "1.0.1"',
        ),
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /contains changes beyond local Poodle version entries/,
    );
  });

  test("reject an unrelated svelte install-smoke lock change beside the core range bump", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        [SVELTE_SMOKE_LOCK_PATH]: smokeLock("0.5.0").replace("sha512-unchanged", "sha512-drifted"),
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /changes beyond the poodle-core range/,
    );
  });

  test("reject an unmoved svelte install-smoke core range", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      frozenExtra: {
        [SVELTE_SMOKE_LOCK_PATH]: smokeLock("0.4.0"),
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /missing:.*packages\/svelte\/install-smoke\/bun\.lock/,
    );
  });

  test("reject a wrong svelte install-smoke core range", async () => {
    const { root, base, head } = await plantCandidate("0.4.5", {
      frozenExtra: {
        [SVELTE_SMOKE_LOCK_PATH]: smokeLock("0.4.5").replace(
          internalJsDependencyRange("0.4.5"),
          "0.4.5",
        ),
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /changes beyond the poodle-core range/,
    );
  });

  test("reject a stale base svelte install-smoke core range", async () => {
    const root = await initPlant();
    await writeFiles(root, {
      ...baseFiles(),
      [SVELTE_SMOKE_LOCK_PATH]: smokeLock("0.3.9"),
    });
    const base = await commitAll(root, "candidate base with stale smoke lock");
    await writeFiles(root, frozenFiles("0.5.0"));
    const head = await commitAll(root, "frozen 0.5.0 release inputs");
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /must record poodle-core as >=0\.4\.0 <0\.5/,
    );
  });

  test("reject a missing release note and a missing lockstep input", async () => {
    const missingNoteRoot = await initPlant();
    await writeFiles(missingNoteRoot, baseFiles());
    const missingNoteBase = await commitAll(missingNoteRoot, "candidate base");
    const frozenWithoutNote = frozenFiles("0.5.0");
    delete frozenWithoutNote["docs/release-notes/0.5.0.md"];
    await writeFiles(missingNoteRoot, frozenWithoutNote);
    const missingNoteHead = await commitAll(missingNoteRoot, "frozen without release note");
    await expectRejection(
      assertWebCandidateScope(missingNoteRoot, missingNoteBase, missingNoteHead),
      /requires the complete 0\.5\.0 release-input set; missing: docs\/release-notes\/0\.5\.0\.md/,
    );

    const missingManifestRoot = await initPlant();
    await writeFiles(missingManifestRoot, baseFiles());
    const missingManifestBase = await commitAll(missingManifestRoot, "candidate base");
    const frozenWithoutManifest = frozenFiles("0.5.0");
    delete frozenWithoutManifest["packages/core/package.json"];
    await writeFiles(missingManifestRoot, frozenWithoutManifest);
    const missingManifestHead = await commitAll(
      missingManifestRoot,
      "frozen without core manifest",
    );
    await expectRejection(
      assertWebCandidateScope(missingManifestRoot, missingManifestBase, missingManifestHead),
      /requires the complete 0\.5\.0 release-input set; missing: packages\/core\/package\.json/,
    );
  });

  test("reject evidence bound to the wrong commit", async () => {
    const { root, base, head } = await plantCandidate("0.5.0", {
      evidenceExtra: {
        "docs/evidence/nucleus/misbound.json": `${JSON.stringify({ source_commit: "1".repeat(40) })}\n`,
      },
    });
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /instead of the frozen release-input commit/,
    );
  });

  test("reject a second frozen release-input commit", async () => {
    const { root, base, head: firstHead } = await plantCandidate("0.5.0");
    void firstHead;
    await writeFiles(root, {
      "docs/release-notes/README.md": "# Release notes\n\n- [0.5.0]\n- later index edit\n",
    });
    const head = await commitAll(root, "later release-input drift");
    await expectRejection(
      assertWebCandidateScope(root, base, head),
      /exactly one frozen release-input commit/,
    );
  });
});

describe("web candidate evidence families", () => {
  test("generated and evidence families are admitted", () => {
    expect(isWebCandidateEvidencePath("packages/core/src/generated/machines/hover.ts")).toBe(true);
    expect(
      isWebCandidateEvidencePath("packages/svelte/preview/src/generated/catalogue/catalogue.ts"),
    ).toBe(true);
    expect(isWebCandidateEvidencePath("docs/evidence/gpui/census.json")).toBe(true);
    expect(isWebCandidateEvidencePath("packages/core/src/index.ts")).toBe(false);
  });
});

describe("web candidate base", () => {
  test("an unmerged candidate is admitted against its merge-base", async () => {
    const { root, base, head } = await plantCandidate("0.4.1");
    await runGit(root, ["branch", "-f", "integration", base]);
    expect(await deriveWebCandidateBase(root, head, "integration")).toBe(base);
  });

  test("a merged candidate walks back over its own release and evidence commits", async () => {
    const { root, base, head } = await plantCandidate("0.4.1");
    await runGit(root, ["branch", "-f", "integration", head]);
    const derived = await deriveWebCandidateBase(root, head, "integration");
    expect(derived).toBe(base);
    const proof = await assertWebCandidateScope(root, derived, head);
    expect(proof.sourceVersion).toBe("0.4.0");
    expect(proof.targetVersion).toBe("0.4.1");
  });

  test("a merged head that is not a candidate commit is refused", async () => {
    const { root, head } = await plantCandidate("0.4.1");
    await writeFiles(root, { "packages/core/src/feature.ts": "export {};\n" });
    const later = await commitAll(root, "feature after release");
    await runGit(root, ["branch", "-f", "integration", later]);
    expect(head).not.toBe(later);
    await expectRejection(
      deriveWebCandidateBase(root, later, "integration"),
      /already on integration but is not a release-input or evidence commit/,
    );
  });
});
