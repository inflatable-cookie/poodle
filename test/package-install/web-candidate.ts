// g18.032 / spec 071: version-independent npm web-candidate admission.
//
// The release lane must not encode one generation or one source/target version.
// This module derives the candidate identity from the compared commits and
// applies one generic law:
//
//   1. the target is a greater pre-1.0 semantic version of the base;
//   2. root, web packages and all Rust crates move in exact lockstep;
//   3. internal web and path-dependency requirements are updated, with Bun
//      and Cargo locks preserving every non-Poodle resolution;
//   4. the changelog and one matching release note describe the target;
//   5. exactly one commit changes the release-input set, and every later
//      change is generated evidence bound to that commit;
//   6. every changed path is a release input or a declared evidence surface.
//
// A violation names the specific rule. Historical `g16.054`/`g18.006` modes in
// `scope.ts` are retained as evidence and are not consulted here.

import { findOwn } from "../fixtures/require-value";
import { parseObject } from "../fixtures/json";
import { SVELTE_SMOKE_LOCK_PATH, updateSmokeLockText } from "../../scripts/release-versioning";
import {
  assertInstalledScope,
  assertCandidateCargoLockHonesty,
  assertCandidateCargoManifestHonesty,
  changedJsonLeafPaths,
  changedPathsForCommitRange,
  changelogInventory,
  commitChangedPaths,
  gitShowFile,
  internalJsDependencies,
  internalJsDependencyRange,
  LOCKSTEP_CARGO_LOCK_PATHS,
  LOCKSTEP_CARGO_MANIFEST_PATHS,
  recordedSourceCommits,
  requireExactCommit,
  runCapture,
  sortedUnique,
} from "./scope";
import type { InstalledScopeMode, InstalledScopeProof } from "./scope";

export const WEB_CANDIDATE_MODE = "web-candidate" as const;
export const WEB_CANDIDATE_MODE_ENV = "POODLE_WEB_CANDIDATE_MODE";

const ROOT_JS_MANIFEST_PATH = "package.json";
/** Root, core, Svelte and the private paired React build move in lockstep. */
export const WEB_CANDIDATE_JS_MANIFEST_PATHS = [
  ROOT_JS_MANIFEST_PATH,
  "packages/core/package.json",
  "packages/svelte/components/package.json",
  "packages/react/components/package.json",
] as const;
const RELEASED_JS_MANIFEST_PATHS = WEB_CANDIDATE_JS_MANIFEST_PATHS.filter(
  (path) => path !== ROOT_JS_MANIFEST_PATH,
);

const CHANGELOG_PATH = "CHANGELOG.md";
const RELEASE_NOTES_INDEX_PATH = "docs/release-notes/README.md";
const BUN_LOCK_PATH = "bun.lock";

const WEB_SEMVER = /^0\.(\d+)\.(\d+)$/;

/**
 * Generated/evidence surfaces that may follow the frozen release-input commit.
 * They are protocol families, not one version's file list: regenerated codegen
 * stamps and the committed evidence trees.
 */
export const WEB_CANDIDATE_EVIDENCE_PATTERNS = [
  /^packages\/codegen\/generated\//,
  /^packages\/contracts\/[^/]+\/src\/generated\//,
  /^packages\/[^/]+\/src\/generated\//,
  /^packages\/[^/]+\/(?:preview|components)\/src\/generated\//,
  /^docs\/evidence\//,
] as const;

export type WebCandidateVersions = {
  sourceVersion: string;
  targetVersion: string;
};

export type WebCandidateProof = {
  mode: typeof WEB_CANDIDATE_MODE;
  sourceVersion: string;
  targetVersion: string;
  releaseNotePath: string;
  frozenReleaseInputCommit: string;
  changedPaths: ReadonlyArray<string>;
  releaseInputPaths: ReadonlyArray<string>;
  evidencePaths: ReadonlyArray<string>;
};

function isWebSemver(value: string): boolean {
  return WEB_SEMVER.test(value);
}

function compareWebVersions(left: string, right: string): number {
  const leftMatch = WEB_SEMVER.exec(left);
  const rightMatch = WEB_SEMVER.exec(right);
  if (
    leftMatch?.[1] === undefined ||
    leftMatch[2] === undefined ||
    rightMatch?.[1] === undefined ||
    rightMatch[2] === undefined
  ) {
    throw new Error(`Invalid pre-1.0 version comparison: ${left}, ${right}`);
  }
  const minor = Number(leftMatch[1]) - Number(rightMatch[1]);
  if (minor !== 0) {
    return minor;
  }
  return Number(leftMatch[2]) - Number(rightMatch[2]);
}

async function readManifestVersion(
  checkoutRoot: string,
  commit: string,
  path: string,
): Promise<string> {
  const text = await gitShowFile(checkoutRoot, commit, path);
  if (text === null) {
    throw new Error(`web candidate requires ${path} at ${commit}`);
  }
  const manifest = parseObject(text, path);
  if (typeof manifest.version !== "string") {
    throw new Error(`web candidate requires a version field in ${path}`);
  }
  return manifest.version;
}

/** The complete release-input set derives from the target version, nothing else. */
export function webCandidateReleaseInputPaths(
  _checkoutRoot: string,
  targetVersion: string,
): Array<string> {
  return sortedUnique([
    CHANGELOG_PATH,
    BUN_LOCK_PATH,
    SVELTE_SMOKE_LOCK_PATH,
    RELEASE_NOTES_INDEX_PATH,
    `docs/release-notes/${targetVersion}.md`,
    ...WEB_CANDIDATE_JS_MANIFEST_PATHS,
    ...LOCKSTEP_CARGO_MANIFEST_PATHS,
    ...LOCKSTEP_CARGO_LOCK_PATHS,
  ]);
}

export async function deriveWebCandidateVersions(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
): Promise<WebCandidateVersions> {
  requireExactCommit(requiredBaseCommit, "required base commit");
  requireExactCommit(sourceCommit, "certification source commit");
  const sourceVersion = await readManifestVersion(
    checkoutRoot,
    requiredBaseCommit,
    ROOT_JS_MANIFEST_PATH,
  );
  const targetVersion = await readManifestVersion(
    checkoutRoot,
    sourceCommit,
    ROOT_JS_MANIFEST_PATH,
  );
  if (!isWebSemver(sourceVersion)) {
    throw new Error(
      `web candidate rejected base version ${sourceVersion}: expected a pre-1.0 semantic version`,
    );
  }
  if (!isWebSemver(targetVersion)) {
    throw new Error(
      `web candidate rejected target version ${targetVersion}: expected a pre-1.0 semantic version`,
    );
  }
  if (compareWebVersions(targetVersion, sourceVersion) <= 0) {
    throw new Error(
      `web candidate requires the target version to exceed the base version: ${sourceVersion} -> ${targetVersion}`,
    );
  }
  return { sourceVersion, targetVersion };
}

export function isWebCandidateEvidencePath(path: string): boolean {
  return WEB_CANDIDATE_EVIDENCE_PATTERNS.some((pattern) => pattern.test(path));
}

export function isWebCandidateReleaseInputPath(
  path: string,
  releaseInputPaths: ReadonlyArray<string>,
): boolean {
  return releaseInputPaths.includes(path);
}

type ManifestLeafAllowlist = Record<string, ReadonlyArray<string>>;
const MANIFEST_LEAF_ALLOWLIST = {
  "package.json": ["version"],
  "packages/core/package.json": ["version"],
  "packages/svelte/components/package.json": [
    "version",
    "dependencies.@inflatable-cookie/poodle-core",
  ],
  "packages/react/components/package.json": [
    "version",
    "dependencies.@inflatable-cookie/poodle-core",
  ],
} satisfies ManifestLeafAllowlist;

/**
 * Root, core, Svelte and React must carry the exact lockstep transition and its
 * intra-repository dependency requirements. Nothing else in those manifests
 * may move, and the private packages must stay private.
 */
async function assertJsLockstep(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
  { sourceVersion, targetVersion }: WebCandidateVersions,
): Promise<void> {
  for (const path of WEB_CANDIDATE_JS_MANIFEST_PATHS) {
    const before = await gitShowFile(checkoutRoot, requiredBaseCommit, path);
    const after = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (before === null || after === null) {
      throw new Error(`web candidate rejected added or removed lockstep manifest ${path}`);
    }
    const beforeManifest = parseObject(before, path);
    const afterManifest = parseObject(after, path);
    if (beforeManifest.version !== sourceVersion) {
      throw new Error(`web candidate requires ${path} to begin at version ${sourceVersion}`);
    }
    if (afterManifest.version !== targetVersion) {
      throw new Error(`web candidate requires ${path} to carry version ${targetVersion}`);
    }
    if (changedPaths.includes(path)) {
      const allowed = findOwn(MANIFEST_LEAF_ALLOWLIST, path);
      if (!allowed) {
        throw new Error(`web candidate has no manifest honesty rule for ${path}`);
      }
      const unauthorized = changedJsonLeafPaths(beforeManifest, afterManifest)
        .filter((change) => !allowed.includes(change))
        .sort();
      if (unauthorized.length > 0) {
        throw new Error(
          `web candidate rejected unauthorized ${path} changes: ${unauthorized.join(", ")}`,
        );
      }
    }
    if (
      (path === ROOT_JS_MANIFEST_PATH || path === "packages/react/components/package.json") &&
      afterManifest.private !== true
    ) {
      throw new Error(`web candidate rejected ${path} admission: package must remain private`);
    }
    const beforeDependencies = internalJsDependencies(beforeManifest);
    const afterDependencies = internalJsDependencies(afterManifest);
    for (const dependency of sortedUnique([
      ...beforeDependencies.keys(),
      ...afterDependencies.keys(),
    ])) {
      const beforeSpecifier = beforeDependencies.get(dependency);
      const afterSpecifier = afterDependencies.get(dependency);
      if (beforeSpecifier === undefined || afterSpecifier === undefined) {
        throw new Error(
          `web candidate rejected added or removed internal JS dependency ${dependency} in ${path}`,
        );
      }
      const sourceRange = internalJsDependencyRange(sourceVersion);
      const targetRange = internalJsDependencyRange(targetVersion);
      if (beforeSpecifier !== sourceRange || afterSpecifier !== targetRange) {
        throw new Error(
          `web candidate requires internal JS dependency ${dependency} in ${path} to move ${sourceRange} -> ${targetRange}, found ${beforeSpecifier} -> ${afterSpecifier}`,
        );
      }
    }
  }
}

/** `bun.lock` must resolve every released workspace package at the target. */
async function assertBunLock(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  { sourceVersion, targetVersion }: WebCandidateVersions,
): Promise<void> {
  const before = await gitShowFile(checkoutRoot, requiredBaseCommit, BUN_LOCK_PATH);
  const after = await gitShowFile(checkoutRoot, sourceCommit, BUN_LOCK_PATH);
  if (before === null || after === null) {
    throw new Error(`web candidate requires ${BUN_LOCK_PATH} at both commits`);
  }
  for (const path of RELEASED_JS_MANIFEST_PATHS) {
    const workspace = path.replace(/\/package\.json$/, "");
    const text = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (text === null) {
      throw new Error(`web candidate requires ${path} at ${sourceCommit}`);
    }
    const { name } = parseObject(text, path);
    if (typeof name !== "string") {
      throw new Error(`web candidate requires a package name in ${path}`);
    }
    const block = new RegExp(
      `"${workspace.replaceAll(".", String.raw`\.`)}":\\s*\\{[^}]*"name":\\s*"${name.replaceAll(".", String.raw`\.`)}"[^}]*"version":\\s*"${targetVersion.replaceAll(".", String.raw`\.`)}"`,
    );
    if (!block.test(after)) {
      throw new Error(
        `web candidate requires ${BUN_LOCK_PATH} to resolve ${name} at ${targetVersion}`,
      );
    }
    const sourceRange = internalJsDependencyRange(sourceVersion);
    const targetRange = internalJsDependencyRange(targetVersion);
    if (
      after.includes(`"${name}": "${sourceVersion}"`) ||
      after.includes(`"${name}": "${sourceRange}"`)
    ) {
      throw new Error(
        `web candidate rejected stale ${name} dependency specifier ${sourceVersion} in ${BUN_LOCK_PATH}`,
      );
    }
    if (after.includes(`"${name}": "${targetVersion}"`)) {
      throw new Error(
        `web candidate rejected exact ${name} dependency specifier ${targetVersion} in ${BUN_LOCK_PATH}`,
      );
    }
    if (
      name === "@inflatable-cookie/poodle-core" &&
      !after.includes(`"${name}": "${targetRange}"`)
    ) {
      throw new Error(
        `web candidate requires ${BUN_LOCK_PATH} to declare ${name} as ${targetRange}`,
      );
    }
  }
}

/** The install-smoke lock may move its recorded core range and nothing else. */
async function assertSmokeLock(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  { sourceVersion, targetVersion }: WebCandidateVersions,
): Promise<void> {
  const before = await gitShowFile(checkoutRoot, requiredBaseCommit, SVELTE_SMOKE_LOCK_PATH);
  const after = await gitShowFile(checkoutRoot, sourceCommit, SVELTE_SMOKE_LOCK_PATH);
  if (before === null || after === null) {
    throw new Error(`web candidate requires ${SVELTE_SMOKE_LOCK_PATH} at both commits`);
  }
  const expected = updateSmokeLockText(
    before,
    internalJsDependencyRange(sourceVersion),
    internalJsDependencyRange(targetVersion),
  );
  if (after !== expected) {
    throw new Error(
      `web candidate rejected ${SVELTE_SMOKE_LOCK_PATH} changes beyond the poodle-core range`,
    );
  }
}

/**
 * The changelog and one matching release note must describe the target. The
 * changelog link is the machine-readable binding between the two.
 */
async function assertReleaseNotes(
  checkoutRoot: string,
  sourceCommit: string,
  { targetVersion }: WebCandidateVersions,
): Promise<void> {
  const changelog = await gitShowFile(checkoutRoot, sourceCommit, CHANGELOG_PATH);
  if (changelog === null) {
    throw new Error(`web candidate requires ${CHANGELOG_PATH}`);
  }
  let inventory;
  try {
    inventory = changelogInventory(changelog);
  } catch (error) {
    throw new Error(`web candidate rejected unparsable ${CHANGELOG_PATH}: ${String(error)}`, {
      cause: error,
    });
  }
  const releaseNotePath = `docs/release-notes/${targetVersion}.md`;
  if (!inventory.releases.some(({ version }) => version === targetVersion)) {
    throw new Error(`web candidate requires a ${targetVersion} changelog release`);
  }
  const link = inventory.links.find(({ label }) => label === targetVersion);
  if (!link || link.target !== releaseNotePath) {
    throw new Error(
      `web candidate requires the ${targetVersion} changelog link to ${releaseNotePath}`,
    );
  }
  const notes = await gitShowFile(checkoutRoot, sourceCommit, releaseNotePath);
  if (notes === null || notes.trim() === "") {
    throw new Error(`web candidate requires staged release notes at ${releaseNotePath}`);
  }
}

const CHANGELOG_FRAGMENT_PATH = /^changelog\.d\/[^/]+\.md$/;

async function isFragmentDeletion(
  checkoutRoot: string,
  commit: string,
  path: string,
): Promise<boolean> {
  if (!CHANGELOG_FRAGMENT_PATH.test(path)) {
    return false;
  }
  const before = await gitShowFile(checkoutRoot, `${commit}^1`, path);
  const after = await gitShowFile(checkoutRoot, commit, path);
  return before !== null && after === null;
}

/**
 * Exactly one commit changes the derived release-input set; every later change
 * is a declared evidence surface, and the changed evidence binds its
 * `source_commit` to that frozen commit.
 */
async function assertFrozenReleaseInputRange(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  releaseInputPaths: ReadonlyArray<string>,
): Promise<string> {
  const commits = (
    await runCapture(
      ["git", "rev-list", "--first-parent", "--reverse", `${requiredBaseCommit}..${sourceCommit}`],
      checkoutRoot,
    )
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const frozen: Array<string> = [];
  const rangePaths = new Set<string>();
  const fragmentChanges: Array<{ commit: string; path: string }> = [];
  for (const commit of commits) {
    const paths = await commitChangedPaths(checkoutRoot, commit);
    for (const path of paths) {
      rangePaths.add(path);
      if (CHANGELOG_FRAGMENT_PATH.test(path)) {
        fragmentChanges.push({ commit, path });
      }
    }
    if (paths.some((path) => releaseInputPaths.includes(path))) {
      frozen.push(commit);
    }
  }
  if (frozen.length !== 1) {
    throw new Error(
      `web candidate requires exactly one frozen release-input commit; found ${frozen.length}`,
    );
  }
  const frozenCommit = frozen[0];
  for (const { commit, path } of fragmentChanges) {
    if (commit !== frozenCommit || !(await isFragmentDeletion(checkoutRoot, commit, path))) {
      throw new Error(
        `web candidate only admits fragment deletions in the frozen release-input commit: ${path}`,
      );
    }
  }
  let bound = false;
  for (const path of sortedUnique([...rangePaths].filter(isWebCandidateEvidencePath))) {
    const text = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (text === null) {
      throw new Error(`web candidate rejected removed evidence ${path}`);
    }
    for (const recorded of recordedSourceCommits(text)) {
      if (recorded !== frozenCommit) {
        throw new Error(
          `web candidate rejected evidence ${path} bound to ${recorded} instead of the frozen release-input commit ${frozenCommit}`,
        );
      }
      bound = true;
    }
  }
  if (!bound) {
    throw new Error(
      `web candidate requires generated evidence whose source_commit names the frozen release-input commit ${frozenCommit}`,
    );
  }
  if (frozenCommit === undefined) {
    throw new Error("web candidate is missing the frozen release-input commit");
  }
  return frozenCommit;
}

/**
 * The base a candidate is admitted against.
 *
 * Before the candidate merges, that is its merge-base with the integration
 * branch. Once it has merged, the merge-base is the candidate itself, so walk
 * back along the first parent over the candidate's own commits (those that
 * change only release inputs for the candidate's version or declared
 * evidence) and use the first commit before them. Anything else would compare
 * the release with itself (0.4.3: `0.4.3 -> 0.4.3`).
 */
export async function deriveWebCandidateBase(
  checkoutRoot: string,
  sourceCommit: string,
  integrationRef = "origin/main",
): Promise<string> {
  requireExactCommit(sourceCommit, "certification source commit");
  const mergeBase = (
    await runCapture(["git", "merge-base", sourceCommit, integrationRef], checkoutRoot)
  ).trim();
  if (mergeBase !== sourceCommit) {
    return requireExactCommit(mergeBase, "required base commit");
  }
  const targetVersion = await readManifestVersion(checkoutRoot, sourceCommit, "package.json");
  const releaseInputPaths = webCandidateReleaseInputPaths(checkoutRoot, targetVersion);
  let current = sourceCommit;
  let walked = 0;
  for (;;) {
    const paths = await commitChangedPaths(checkoutRoot, current);
    const candidateOwned =
      paths.length > 0 &&
      (
        await Promise.all(
          paths.map(
            async (path) =>
              releaseInputPaths.includes(path) ||
              isWebCandidateEvidencePath(path) ||
              (await isFragmentDeletion(checkoutRoot, current, path)),
          ),
        )
      ).every(Boolean);
    if (!candidateOwned) {
      break;
    }
    const parent = (await runCapture(["git", "rev-parse", `${current}^1`], checkoutRoot)).trim();
    current = requireExactCommit(parent, "candidate parent commit");
    walked += 1;
  }
  if (walked === 0) {
    throw new Error(
      `web candidate ${sourceCommit} is already on ${integrationRef} but is not a release-input or evidence commit`,
    );
  }
  return current;
}

/**
 * The single generic web-candidate admission. It derives the version pair,
 * proves the lockstep release inputs, then admits only the bounded evidence
 * suffix. Any violation names the specific rule.
 */
export async function assertWebCandidateScope(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
): Promise<WebCandidateProof> {
  const versions = await deriveWebCandidateVersions(checkoutRoot, requiredBaseCommit, sourceCommit);
  const releaseInputPaths = webCandidateReleaseInputPaths(checkoutRoot, versions.targetVersion);
  const changedPaths = await changedPathsForCommitRange(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
  );
  if (changedPaths.length === 0) {
    throw new Error("web candidate found no changed paths");
  }
  const outside = changedPaths.filter(
    (path) =>
      !releaseInputPaths.includes(path) &&
      !isWebCandidateEvidencePath(path) &&
      !CHANGELOG_FRAGMENT_PATH.test(path),
  );
  if (outside.length > 0) {
    throw new Error(
      `web candidate rejected paths outside the release-input and evidence surfaces: ${outside.join(", ")}`,
    );
  }
  const missing = releaseInputPaths.filter((path) => !changedPaths.includes(path));
  if (missing.length > 0) {
    throw new Error(
      `web candidate requires the complete ${versions.targetVersion} release-input set; missing: ${missing.join(", ")}`,
    );
  }
  await assertJsLockstep(checkoutRoot, requiredBaseCommit, sourceCommit, changedPaths, versions);
  await assertBunLock(checkoutRoot, requiredBaseCommit, sourceCommit, versions);
  await assertSmokeLock(checkoutRoot, requiredBaseCommit, sourceCommit, versions);
  await assertReleaseNotes(checkoutRoot, sourceCommit, versions);
  await assertCandidateCargoManifestHonesty(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
    changedPaths,
    {
      cargoManifestPaths: LOCKSTEP_CARGO_MANIFEST_PATHS,
      sourceVersion: versions.sourceVersion,
      targetVersion: versions.targetVersion,
    },
  );
  await assertCandidateCargoLockHonesty(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
    changedPaths,
    versions.sourceVersion,
    versions.targetVersion,
  );
  const frozenReleaseInputCommit = await assertFrozenReleaseInputRange(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
    releaseInputPaths,
  );
  return {
    mode: WEB_CANDIDATE_MODE,
    sourceVersion: versions.sourceVersion,
    targetVersion: versions.targetVersion,
    releaseNotePath: `docs/release-notes/${versions.targetVersion}.md`,
    frozenReleaseInputCommit,
    changedPaths,
    releaseInputPaths,
    evidencePaths: changedPaths.filter(isWebCandidateEvidencePath),
  };
}

/**
 * The installed-package CI proof normally uses ordinary scope. When that
 * range carries a root version increase, route it through the generic web
 * candidate law instead of the retained one-release g18.006 policy.
 */
export async function assertWebPreviewScope(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  mode: InstalledScopeMode,
): Promise<InstalledScopeProof | WebCandidateProof> {
  try {
    return await assertInstalledScope(checkoutRoot, requiredBaseCommit, sourceCommit, mode);
  } catch (ordinaryError) {
    if (mode !== "ordinary") {
      throw ordinaryError;
    }
    try {
      await deriveWebCandidateVersions(checkoutRoot, requiredBaseCommit, sourceCommit);
    } catch {
      throw ordinaryError;
    }
    return assertWebCandidateScope(checkoutRoot, requiredBaseCommit, sourceCommit);
  }
}
