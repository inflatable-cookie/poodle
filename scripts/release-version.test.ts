import { afterAll, describe, expect, spyOn, test } from "bun:test";
import fs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import {
  CHANGELOG_PATH,
  LOCKSTEP_CARGO_LOCK_PATHS,
  LOCKSTEP_CARGO_MANIFEST_PATHS,
  LOCKSTEP_JS_MANIFEST_PATHS,
  SVELTE_SMOKE_LOCK_PATH,
  assertCargoLockVersionTransition,
  cargoPackageIdentity,
  updateCargoLockText,
  updateSmokeLockText,
} from "./release-versioning";
import { bumpLockstepVersion } from "./release-version";
import { parseTaskGraph } from "./validation/run-board";
import { packagesSectionUnchanged, workspaceLockDrift } from "./workspace-lock";
import releaseManifest from "../packages/release-manifest.json";

const roots: Array<string> = [];
const SOURCE_VERSION = "0.4.11";
const TARGET_VERSION = "0.4.12";

afterAll(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

function crateName(path: string): string {
  const directory =
    path
      .replace(/\/Cargo\.toml$/, "")
      .split("/")
      .at(-1) ?? "";
  const names = new Map<string, string>([
    ["codegen", "poodle-codegen"],
    ["adapter", path.includes("contracts") ? "poodle-adapter" : "poodle-gpui"],
    ["components", "poodle-specs"],
    ["conformance", "poodle-conformance"],
    ["specimens", "poodle-specimens"],
    ["events", "poodle-events"],
    ["headless", "poodle-headless"],
    ["ir", "poodle-ir"],
    ["layout", "poodle-layout"],
    ["markdown", "poodle-markdown"],
    ["node", "poodle-node"],
    ["style", "poodle-style"],
    ["tokens", "poodle-tokens"],
    ["node-backend", "poodle-gpui-node-backend"],
    ["preview", "poodle-gpui-preview"],
    ["render", "poodle-render"],
  ]);
  const resolved = names.get(directory);
  if (resolved === undefined) {
    throw new Error(`Unknown crate path: ${path}`);
  }
  return resolved;
}

function manifest(path: string): string {
  const name = crateName(path);
  return [
    "[package]",
    'name = "' + name + '"',
    'version = "' + SOURCE_VERSION + '"',
    "publish = false",
    "",
    ...(path === "packages/render/Cargo.toml"
      ? [
          "[dependencies]",
          'poodle-node = { version = "' + SOURCE_VERSION + '", path = "../contracts/node" }',
          "",
        ]
      : []),
  ].join("\n");
}

function cargoLock(crateNames: Array<string>): string {
  return [
    "# generated fixture Cargo lock",
    "version = 4",
    "",
    ...crateNames.flatMap((name, index) => [
      "[[package]]",
      'name = "' + name + '"',
      'version = "' + SOURCE_VERSION + '"',
      ...(index === 0 && crateNames.length > 1
        ? ["dependencies = [", ' "' + crateNames[1] + " " + SOURCE_VERSION + '"', "]"]
        : []),
      "",
    ]),
    "[[package]]",
    'name = "serde"',
    'version = "1.0.0"',
    'source = "registry+https://github.com/rust-lang/crates.io-index"',
    'checksum = "external-resolution-stays-fixed"',
    "",
  ].join("\n");
}

function smokeLock(version: string): string {
  return (
    JSON.stringify(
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
          "@inflatable-cookie/poodle-core": ["@inflatable-cookie/poodle-core@file:../../core", {}],
          "@inflatable-cookie/poodle-svelte": [
            "@inflatable-cookie/poodle-svelte@file:../components",
            {
              dependencies: {
                "@inflatable-cookie/poodle-core": `>=${version} <0.5`,
              },
            },
          ],
          svelte: ["svelte@5.56.8", "", {}, "sha512-unchanged"],
        },
      },
      null,
      2,
    ) + "\n"
  );
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "poodle-release-version-test-"));
  roots.push(root);
  const workspaces = [
    "packages/core",
    "packages/tokens",
    "packages/svelte/components",
    "packages/svelte/preview",
    "packages/react/components",
    "packages/react/preview",
  ];
  const jsNames = new Map<string, string>([
    ["packages/core", "@inflatable-cookie/poodle-core"],
    ["packages/svelte/components", "@inflatable-cookie/poodle-svelte"],
    ["packages/react/components", "@inflatable-cookie/poodle-react"],
  ]);
  for (const path of LOCKSTEP_JS_MANIFEST_PATHS) {
    const fullPath = join(root, path);
    mkdirSync(dirname(fullPath), { recursive: true });
    const isRoot = path === "package.json";
    const isCore = path === "packages/core/package.json";
    type FixtureManifest = {
      name: string;
      version: string;
      private?: boolean;
      workspaces?: Array<string>;
      dependencies?: Record<string, string>;
    };
    let manifestPayload: FixtureManifest;
    if (isRoot) {
      manifestPayload = { name: "poodle", version: SOURCE_VERSION, private: true, workspaces };
    } else {
      const pkgName = jsNames.get(path.replace(/\/package\.json$/, ""));
      if (pkgName === undefined) {
        throw new Error(`Unknown JS package path: ${path}`);
      }
      manifestPayload = {
        name: pkgName,
        version: SOURCE_VERSION,
      };
      if (path.includes("react")) {
        manifestPayload.private = true;
      }
      if (!isCore) {
        manifestPayload.dependencies = {
          "@inflatable-cookie/poodle-core": ">=" + SOURCE_VERSION + " <0.5",
        };
      }
    }
    writeFileSync(fullPath, JSON.stringify(manifestPayload, null, 2) + "\n");
  }
  const unchangedWorkspaces = {
    "packages/tokens": "@inflatable-cookie/poodle-tokens",
    "packages/svelte/preview": "@inflatable-cookie/poodle-svelte-preview",
    "packages/react/preview": "@inflatable-cookie/poodle-react-preview",
  };
  for (const [path, name] of Object.entries(unchangedWorkspaces)) {
    const fullPath = join(root, path, "package.json");
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(
      fullPath,
      JSON.stringify({ name, version: "0.0.0", private: true }, null, 2) + "\n",
    );
  }
  for (const path of LOCKSTEP_CARGO_MANIFEST_PATHS) {
    const fullPath = join(root, path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, manifest(path));
  }
  writeFileSync(
    join(root, "bun.lock"),
    JSON.stringify(
      {
        lockfileVersion: 1,
        workspaces: {
          "": { name: "poodle" },
          "packages/core": { name: jsNames.get("packages/core"), version: SOURCE_VERSION },
          "packages/tokens": { name: "@inflatable-cookie/poodle-tokens", version: "0.0.0" },
          "packages/svelte/components": {
            name: jsNames.get("packages/svelte/components"),
            version: SOURCE_VERSION,
            dependencies: { "@inflatable-cookie/poodle-core": ">=" + SOURCE_VERSION + " <0.5" },
          },
          "packages/react/components": {
            name: jsNames.get("packages/react/components"),
            version: SOURCE_VERSION,
            dependencies: { "@inflatable-cookie/poodle-core": ">=" + SOURCE_VERSION + " <0.5" },
          },
          "packages/svelte/preview": {
            name: "@inflatable-cookie/poodle-svelte-preview",
            version: "0.0.0",
          },
          "packages/react/preview": {
            name: "@inflatable-cookie/poodle-react-preview",
            version: "0.0.0",
          },
        },
        packages: { serde: ["serde@1.0.0", "", {}, "unchanged"] },
      },
      null,
      2,
    ) + "\n",
  );
  writeFileSync(
    join(root, LOCKSTEP_CARGO_LOCK_PATHS[0]),
    cargoLock(["poodle-codegen", "poodle-ir"]),
  );
  writeFileSync(
    join(root, LOCKSTEP_CARGO_LOCK_PATHS[1]),
    cargoLock(["poodle-gpui-node-backend", "poodle-node"]),
  );
  writeFileSync(
    join(root, LOCKSTEP_CARGO_LOCK_PATHS[2]),
    cargoLock(["poodle-gpui-preview", "poodle-gpui-node-backend"]),
  );
  const smokeLockPath = join(root, SVELTE_SMOKE_LOCK_PATH);
  mkdirSync(dirname(smokeLockPath), { recursive: true });
  writeFileSync(smokeLockPath, smokeLock(SOURCE_VERSION));
  writeFileSync(
    join(root, CHANGELOG_PATH),
    [
      "# Changelog",
      "",
      "## [Unreleased]",
      "",
      `## [${SOURCE_VERSION}] - 2026-01-01`,
      "",
      "### Fixed",
      "",
      "- Fixture entry.",
      "",
      "[Unreleased]: https://example.com/commits/main",
      `[${SOURCE_VERSION}]: docs/release-notes/${SOURCE_VERSION}.md`,
      "",
    ].join("\n"),
  );
  return root;
}

describe("lockstep release version bump", () => {
  test("reads Cargo package identity from TOML syntax and rejects invalid TOML", () => {
    const manifest = "[ 'package' ] # identity\n'name' = 'poodle-node'\nversion = '0.4.11'\n";
    expect(cargoPackageIdentity(manifest, "Cargo.toml")).toEqual({
      name: "poodle-node",
      version: SOURCE_VERSION,
    });
    expect(() => cargoPackageIdentity(`${manifest}version = "0.4.12"\n`, "Cargo.toml")).toThrow(
      /Cargo\.toml has invalid TOML/,
    );
  });

  test("reads lock package sources and preserves formatting around version edits", () => {
    const before = [
      "version = 4",
      "[[ package ]] # local entry",
      "name = 'poodle-node'",
      "version = '0.4.11' # release version",
      "[[package]]",
      "name = 'poodle-node'",
      "version = '0.4.11'",
      "source = 'registry+https://github.com/rust-lang/crates.io-index'",
      "",
    ].join("\r\n");
    const names = new Set(["poodle-node"]);
    const after = updateCargoLockText(before, names, SOURCE_VERSION, TARGET_VERSION, "Cargo.lock");
    expect(after).toBe(before.replace("0.4.11' # release version", "0.4.12' # release version"));
    expect(() =>
      assertCargoLockVersionTransition(
        before,
        after,
        names,
        SOURCE_VERSION,
        TARGET_VERSION,
        "Cargo.lock",
      ),
    ).not.toThrow();
  });

  test("includes every Rust release package", () => {
    const manifests = releaseManifest.packages
      .filter((entry) => entry.language === "rust")
      .map((entry) => `${entry.path}/Cargo.toml`)
      .sort();
    expect(manifests).toEqual([...LOCKSTEP_CARGO_MANIFEST_PATHS].sort());
  });

  test("covers every versioned Poodle manifest and local crate in tracked GPUI locks", () => {
    const repo = join(import.meta.dir, "..");
    const version = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version;
    const tracked = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "packages/**/Cargo.toml"],
      { cwd: repo },
    )
      .toString()
      .split("\0")
      .filter(Boolean);
    const identities = tracked.map((path) => ({
      path,
      identity: cargoPackageIdentity(readFileSync(join(repo, path), "utf8"), path),
    }));
    const versioned = identities.filter(
      ({ identity }) => identity.name.startsWith("poodle-") && identity.version === version,
    );
    expect(versioned.map(({ path }) => path).sort()).toEqual(
      [...LOCKSTEP_CARGO_MANIFEST_PATHS].sort(),
    );
    const names = new Set(versioned.map(({ identity }) => identity.name));
    for (const path of LOCKSTEP_CARGO_LOCK_PATHS) {
      expect(() =>
        updateCargoLockText(
          readFileSync(join(repo, path), "utf8"),
          names,
          version,
          "0.999.999",
          path,
        ),
      ).not.toThrow();
    }
  });

  test("release:bump updates the lockstep version before restamping both generators", () => {
    const tasks = readFileSync(new URL("../tasks/effigy.tasks.toml", import.meta.url), "utf8");
    const nodes = parseTaskGraph(tasks);
    const bump = nodes.get("release:bump");
    if (bump?.kind !== "composite") {
      throw new Error("release:bump must be composite");
    }
    expect(bump.steps).toEqual([
      { kind: "run", command: "bun scripts/release-version.ts {args}", env: {} },
      { kind: "task", task: "ir:build" },
      { kind: "task", task: "catalogue:build" },
    ]);
  });

  test("updates each JS and Rust version source and only the lockfile version slices", () => {
    const root = fixture();
    const lockBefore = readFileSync(join(root, "bun.lock"), "utf8");
    const smokeLockBefore = readFileSync(join(root, SVELTE_SMOKE_LOCK_PATH), "utf8");
    const rustLockBefore = readFileSync(join(root, LOCKSTEP_CARGO_LOCK_PATHS[1]), "utf8");
    const changed = bumpLockstepVersion(root, TARGET_VERSION);

    expect(changed).toContain("package.json");
    expect(changed).toContain("bun.lock");
    expect(changed).toContain(SVELTE_SMOKE_LOCK_PATH);
    expect(changed).toContain(CHANGELOG_PATH);
    expect(readFileSync(join(root, CHANGELOG_PATH), "utf8")).toContain(
      `[${TARGET_VERSION}]: docs/release-notes/${TARGET_VERSION}.md\n`,
    );
    for (const path of LOCKSTEP_JS_MANIFEST_PATHS) {
      expect(readFileSync(join(root, path), "utf8")).toContain(TARGET_VERSION);
    }
    for (const path of LOCKSTEP_CARGO_MANIFEST_PATHS) {
      const contents = readFileSync(join(root, path), "utf8");
      expect(contents).toContain('version = "' + TARGET_VERSION + '"');
      if (path === "packages/render/Cargo.toml") {
        expect(contents).toContain('poodle-node = { version = "' + TARGET_VERSION + '"');
      }
    }
    for (const path of LOCKSTEP_CARGO_LOCK_PATHS) {
      expect(readFileSync(join(root, path), "utf8")).toContain(
        'version = "' + TARGET_VERSION + '"',
      );
    }
    const lockAfter = readFileSync(join(root, "bun.lock"), "utf8");
    expect(packagesSectionUnchanged(lockBefore, lockAfter)).toBe(true);
    expect(workspaceLockDrift(root)).toEqual([]);
    const smokeLockAfter = readFileSync(join(root, SVELTE_SMOKE_LOCK_PATH), "utf8");
    expect(smokeLockAfter).toBe(
      updateSmokeLockText(smokeLockBefore, `>=${SOURCE_VERSION} <0.5`, `>=${TARGET_VERSION} <0.5`),
    );
    expect(smokeLockAfter).toContain("sha512-unchanged");
    expect(readFileSync(join(root, LOCKSTEP_CARGO_LOCK_PATHS[1]), "utf8")).toContain(
      '"poodle-node ' + TARGET_VERSION + '"',
    );
    expect(readFileSync(join(root, LOCKSTEP_CARGO_LOCK_PATHS[1]), "utf8")).toContain(
      "external-resolution-stays-fixed",
    );
    expect(rustLockBefore).toContain('version = "' + SOURCE_VERSION + '"');
  });

  test("refuses equal and lower versions without writing any files", () => {
    const root = fixture();
    const before = readFileSync(join(root, LOCKSTEP_CARGO_MANIFEST_PATHS[0]), "utf8");
    expect(() => bumpLockstepVersion(root, SOURCE_VERSION)).toThrow(/non-increasing/);
    expect(() => bumpLockstepVersion(root, "0.4.10")).toThrow(/non-increasing/);
    expect(readFileSync(join(root, LOCKSTEP_CARGO_MANIFEST_PATHS[0]), "utf8")).toBe(before);
  });

  test("refuses a manifest that has drifted from the shared release version", () => {
    const root = fixture();
    const path = join(root, LOCKSTEP_CARGO_MANIFEST_PATHS[0]);
    writeFileSync(path, readFileSync(path, "utf8").replace(SOURCE_VERSION, "0.4.10"));
    expect(() => bumpLockstepVersion(root, TARGET_VERSION)).toThrow(
      /all Rust and JavaScript release manifests/,
    );
  });

  test("refuses a conflicting changelog link for the target, naming the expected link", () => {
    const root = fixture();
    const changelogPath = join(root, CHANGELOG_PATH);
    const before = readFileSync(changelogPath, "utf8");
    writeFileSync(
      changelogPath,
      `${before}[${TARGET_VERSION}]: docs/release-notes/somewhere-else.md\n`,
    );
    const manifestBefore = readFileSync(join(root, "package.json"), "utf8");
    expect(() => bumpLockstepVersion(root, TARGET_VERSION)).toThrow(
      `[${TARGET_VERSION}]: docs/release-notes/${TARGET_VERSION}.md`,
    );
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(manifestBefore);
  });

  test("refuses a missing changelog, naming the link it would add, without writing files", () => {
    const root = fixture();
    rmSync(join(root, CHANGELOG_PATH));
    const manifestBefore = readFileSync(join(root, "package.json"), "utf8");
    expect(() => bumpLockstepVersion(root, TARGET_VERSION)).toThrow(
      `[${TARGET_VERSION}]: docs/release-notes/${TARGET_VERSION}.md`,
    );
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(manifestBefore);
  });

  test("refuses a stale svelte install-smoke core range without writing any files", () => {
    const root = fixture();
    const manifestBefore = readFileSync(join(root, "package.json"), "utf8");
    writeFileSync(join(root, SVELTE_SMOKE_LOCK_PATH), smokeLock("0.4.10"));
    expect(() => bumpLockstepVersion(root, TARGET_VERSION)).toThrow(
      /must record poodle-core as >=0\.4\.11 <0\.5/,
    );
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(manifestBefore);
  });

  test.each(["stage", "publish"])("leaves all version files intact on %s failure", (phase) => {
    const root = fixture();
    const paths = [
      ...LOCKSTEP_JS_MANIFEST_PATHS,
      ...LOCKSTEP_CARGO_MANIFEST_PATHS,
      ...LOCKSTEP_CARGO_LOCK_PATHS,
      "bun.lock",
      SVELTE_SMOKE_LOCK_PATH,
      CHANGELOG_PATH,
    ].map((path) => join(root, path));
    const before = paths.map((path) => readFileSync(path, "utf8"));
    const lateDestination = join(root, LOCKSTEP_CARGO_LOCK_PATHS[2]);
    const write = fs.writeFileSync;
    const rename = fs.renameSync;
    const failure = new Error(`planted ${phase} failure`);
    const spy =
      phase === "stage"
        ? spyOn(fs, "writeFileSync").mockImplementation((path, data, options) => {
            if (
              typeof path === "string" &&
              (path === lateDestination ||
                (basename(path) === "next" && dirname(dirname(path)) === dirname(lateDestination)))
            ) {
              throw failure;
            }
            write(path, data, options);
          })
        : spyOn(fs, "renameSync").mockImplementation((path, destination) => {
            if (
              typeof path === "string" &&
              basename(path) === "next" &&
              destination === lateDestination
            ) {
              throw failure;
            }
            rename(path, destination);
          });
    try {
      expect(() => bumpLockstepVersion(root, TARGET_VERSION)).toThrow(failure.message);
    } finally {
      spy.mockRestore();
    }
    expect(paths.map((path) => readFileSync(path, "utf8"))).toEqual(before);
    for (const directory of new Set(paths.map((path) => dirname(path)))) {
      expect(readdirSync(directory).filter((name) => name.startsWith(".poodle-release-"))).toEqual(
        [],
      );
    }
  });
});
