import { isUnparsedObject as isJsonRecord, parseObject } from "../fixtures/json";
import type { UnparsedObject } from "../fixtures/json";
import { findOwn } from "../fixtures/require-value";

import { runCapture } from "./command";
import { CANDIDATE_MANIFEST_LEAF_ALLOWLIST } from "./historical-scope";
import type { CandidatePolicy } from "./historical-scope";
import { gitShowFile, sortedUnique } from "./scope-git";

export const PRIVATE_DECLARATION_TOOLS_MANIFEST =
  "scripts/web-distribution/declaration-tools/package.json";

/** The private root repository manifest; its development tooling is ordinary. */
const ROOT_MANIFEST_PATH = "package.json";
const ROOT_MANIFEST_DEV_DEPENDENCIES = "devDependencies";
const ROOT_MANIFEST_PACKAGE_MANAGER = "packageManager";
const EXACT_BUN_PIN = /^bun@\d+\.\d+\.\d+$/;

export function isJsManifestPath(path: string): boolean {
  return (
    path === "package.json" || /^(?:packages|scripts)\/[^/]+(?:\/[^/]+)*\/package\.json$/.test(path)
  );
}

/**
 * Ordinary JS package-manifest labels are content-derived. Dependency and
 * export changes are accepted only when the release-sensitive posture is
 * unchanged: package version, package name, the private publication flag,
 * and the publication/registry transport fields (`publishConfig`,
 * top-level `registry`). Anything else about the manifest may move.
 * Unparsable, added, or deleted manifests fail closed as version surfaces.
 */
function ordinaryJsForbiddenLabels(before: string | null, after: string | null): Array<string> {
  if (before === null || after === null) {
    return ["version"];
  }
  let beforeJson: unknown;
  let afterJson: unknown;
  try {
    beforeJson = JSON.parse(before);
  } catch {
    return ["version"];
  }
  try {
    afterJson = JSON.parse(after);
  } catch {
    return ["version"];
  }
  if (!isJsonRecord(beforeJson) || !isJsonRecord(afterJson)) {
    return ["version"];
  }
  const labels: Array<string> = [];
  for (const key of ["version", "name"]) {
    if (JSON.stringify(beforeJson[key]) !== JSON.stringify(afterJson[key])) {
      labels.push("version");
    }
  }
  if ((beforeJson["private"] === true) !== (afterJson["private"] === true)) {
    labels.push("registry");
  }
  const transportLeaves = [
    ...changedJsonLeafPaths(
      beforeJson["publishConfig"] ?? {},
      afterJson["publishConfig"] ?? {},
      "publishConfig",
    ),
    ...changedJsonLeafPaths(
      beforeJson["registry"] ?? null,
      afterJson["registry"] ?? null,
      "registry",
    ),
  ];
  if (transportLeaves.length > 0) {
    labels.push("registry");
  }
  return [...new Set(labels)];
}

export function changedJsonLeafPaths(before: unknown, after: unknown, prefix = ""): Array<string> {
  if (isJsonRecord(before) && isJsonRecord(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].flatMap((key) =>
      changedJsonLeafPaths(before[key], after[key], prefix ? `${prefix}.${key}` : key),
    );
  }
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [prefix];
}

function isExactBunPin(value: unknown): boolean {
  return typeof value === "string" && EXACT_BUN_PIN.test(value);
}

/**
 * Ordinary root-manifest admission. The private root repository manifest is a
 * release surface for its version and published shape, but not for development
 * tooling: root `devDependencies` ship in no published package, so a range that
 * changes only them - plus their generated `bun.lock` companion - is admitted
 * (operator ruling 2026-09-29). `packageManager` is the single Bun pin
 * (operator ruling 2026-09-27), so a move from one exact `bun@x.y.z` to another
 * is admitted too. Every other changed root field stays release-scoped and is
 * rejected by name, so the next worker learns which field needs a release
 * candidate instead of reading the classifier. Unparsable, added, or deleted
 * manifests fail closed as version surfaces.
 *
 * Version and name keep the established `version` label, and the publication
 * transport fields keep `registry`.
 */
function ordinaryRootManifestForbiddenLabels(
  before: string | null,
  after: string | null,
): Array<string> {
  if (before === null || after === null) {
    return ["version"];
  }
  let beforeJson: unknown;
  let afterJson: unknown;
  try {
    beforeJson = JSON.parse(before);
  } catch {
    return ["version"];
  }
  try {
    afterJson = JSON.parse(after);
  } catch {
    return ["version"];
  }
  if (!isJsonRecord(beforeJson) || !isJsonRecord(afterJson)) {
    return ["version"];
  }
  const changedFields = sortedUnique(
    changedJsonLeafPaths(beforeJson, afterJson).map((leaf) => leaf.split(".", 1)[0] ?? leaf),
  );
  const bunPinMove = [beforeJson, afterJson].every((manifest) =>
    isExactBunPin(manifest[ROOT_MANIFEST_PACKAGE_MANAGER]),
  );
  return sortedUnique(
    changedFields
      .filter((field) => field !== ROOT_MANIFEST_DEV_DEPENDENCIES)
      .filter((field) => !(field === ROOT_MANIFEST_PACKAGE_MANAGER && bunPinMove))
      .map((field) => {
        if (field === "version" || field === "name") {
          return "version";
        }
        if (field === "private" || field === "publishConfig" || field === "registry") {
          return "registry";
        }
        return field;
      }),
  );
}

export async function ordinaryJsForbiddenSurfaces(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
): Promise<Array<{ path: string; surface: string }>> {
  const forbidden: Array<{ path: string; surface: string }> = [];
  for (const path of changedPaths) {
    if (!isJsManifestPath(path) || path === PRIVATE_DECLARATION_TOOLS_MANIFEST) {
      continue;
    }
    const before = await gitShowFile(checkoutRoot, requiredBaseCommit, path);
    const after = await gitShowFile(checkoutRoot, sourceCommit, path);
    const labels =
      path === ROOT_MANIFEST_PATH
        ? ordinaryRootManifestForbiddenLabels(before, after)
        : ordinaryJsForbiddenLabels(before, after);
    for (const surface of labels) {
      forbidden.push({ path, surface });
    }
  }
  return forbidden;
}

const INTERNAL_JS_DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

const INTERNAL_JS_DEPENDENCY_PREFIX = "@inflatable-cookie/poodle-";
const INTERNAL_JS_DEPENDENCY_VERSION = /^0\.(\d+)\.(\d+)$/;

/**
 * Current-minor range for an internal web dependency. The floor is the
 * lockstep version; the ceiling is the next 0.x minor. Historical g18.006
 * still requires exact equality; generic web-candidate admission uses this.
 */
export function internalJsDependencyRange(version: string): string {
  const match = INTERNAL_JS_DEPENDENCY_VERSION.exec(version);
  if (!match) {
    throw new Error(
      `internal JS dependency range requires a pre-1.0 semantic version, found ${version}`,
    );
  }
  return `>=${version} <0.${Number(match[1]) + 1}`;
}

/**
 * Every internal Poodle dependency an installed JS manifest declares. The
 * closed candidate policy requires the same dependency identity at the base
 * and the head with an exact `sourceVersion` -> `targetVersion` transition, so
 * a stale or arbitrary specifier cannot ride a lockstep version bump.
 */
export function internalJsDependencies(manifest: UnparsedObject): Map<string, string> {
  const dependencies = new Map<string, string>();
  for (const section of INTERNAL_JS_DEPENDENCY_SECTIONS) {
    const entries = manifest[section];
    if (entries === undefined) {
      continue;
    }
    if (!isJsonRecord(entries)) {
      throw new Error(`candidate scope rejected non-record JS dependency section ${section}`);
    }
    for (const [name, specifier] of Object.entries(entries)) {
      if (!name.startsWith(INTERNAL_JS_DEPENDENCY_PREFIX)) {
        continue;
      }
      if (typeof specifier !== "string") {
        throw new Error(`candidate scope rejected non-string internal JS dependency ${name}`);
      }
      dependencies.set(`${section}:${name}`, specifier);
    }
  }
  return dependencies;
}

export async function assertCandidateManifestHonesty(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
  policy: CandidatePolicy,
): Promise<void> {
  for (const path of policy.jsManifestPaths) {
    if (!changedPaths.includes(path)) {
      continue;
    }
    const allowedChanges = findOwn(CANDIDATE_MANIFEST_LEAF_ALLOWLIST, path);
    if (!allowedChanges) {
      throw new Error(`candidate scope has no manifest honesty rule for ${path}`);
    }
    const before = parseObject(
      await runCapture(["git", "show", `${requiredBaseCommit}:${path}`], checkoutRoot),
      path,
    );
    const after = parseObject(
      await runCapture(["git", "show", `${sourceCommit}:${path}`], checkoutRoot),
      path,
    );
    const changes = changedJsonLeafPaths(before, after).sort();
    const unauthorizedChanges = changes.filter((change) => !allowedChanges.includes(change));
    if (unauthorizedChanges.length > 0) {
      throw new Error(
        `candidate scope rejected unauthorized ${path} changes: ${unauthorizedChanges.join(", ")}`,
      );
    }
    if (before.version !== policy.sourceVersion) {
      throw new Error(
        `candidate scope requires ${path} to begin at version ${policy.sourceVersion}`,
      );
    }
    if (after.version !== policy.targetVersion) {
      throw new Error(`candidate scope requires ${path} version ${policy.targetVersion}`);
    }
    if (
      (path === "package.json" || path === "packages/react/components/package.json") &&
      after.private !== true
    ) {
      throw new Error(`candidate scope rejected ${path} admission: package must remain private`);
    }
    const beforeInternal = internalJsDependencies(before);
    const afterInternal = internalJsDependencies(after);
    for (const dependency of sortedUnique([...beforeInternal.keys(), ...afterInternal.keys()])) {
      const beforeSpecifier = beforeInternal.get(dependency);
      const afterSpecifier = afterInternal.get(dependency);
      if (beforeSpecifier === undefined || afterSpecifier === undefined) {
        throw new Error(
          `candidate scope rejected added or removed internal JS dependency ${dependency} in ${path}`,
        );
      }
      if (beforeSpecifier !== policy.sourceVersion || afterSpecifier !== policy.targetVersion) {
        throw new Error(
          `candidate scope requires internal JS dependency ${dependency} in ${path} to move ${policy.sourceVersion} -> ${policy.targetVersion}, found ${beforeSpecifier} -> ${afterSpecifier}`,
        );
      }
    }
  }
}
