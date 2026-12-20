import { CERTIFICATION_WRITABLE_PATHS } from "./certification-paths";
import { CANDIDATE_SCOPE_MODES, candidatePolicy } from "./historical-scope";
import type { CandidateScopeMode } from "./historical-scope";
import { isCargoManifestOrLockPath } from "./scope-cargo";
import { isJsManifestPath, PRIVATE_DECLARATION_TOOLS_MANIFEST } from "./scope-js";
import { CHANGELOG_PATH } from "./scope-release";

export const CERTIFICATION_SCOPE_MODE_ENV = "POODLE_WEB_PACK_INSTALL_SCOPE_MODE";

export const CERTIFICATION_FORBIDDEN_SURFACES = [
  {
    label: "workflow",
    patterns: [".github/workflows/**", ".github/actions/**"],
  },
  {
    label: "release",
    patterns: [
      "CHANGELOG.md",
      "CHANGELOG.*",
      "RELEASE_NOTES.md",
      "release/**",
      "releases/**",
      "docs/release/**",
      "docs/releases/**",
      ".changeset/**",
      "scripts/release/**",
      "scripts/publish/**",
      "tasks/release/**",
    ],
  },
  {
    label: "registry",
    patterns: [
      ".npmrc",
      ".npmignore",
      ".yarnrc",
      ".yarnrc.yml",
      ".pnpmfile.cjs",
      "registry/**",
      "scripts/registry/**",
      "scripts/publish/**",
    ],
  },
] as const;

export type CertificationScopeMode = "strict" | CandidateScopeMode;
export type InstalledScopeMode = "ordinary" | CertificationScopeMode;

export type InstalledScopeProof = {
  mode: InstalledScopeMode;
  requiredBaseCommit: string;
  sourceCommit: string;
  changedPaths: Array<string>;
};

export type CertificationScopeProof = InstalledScopeProof & {
  mode: CertificationScopeMode;
};

export function isCandidateScopeMode(mode: string): mode is CandidateScopeMode {
  return (CANDIDATE_SCOPE_MODES as ReadonlyArray<string>).includes(mode);
}

export function isCertificationScopeMode(mode: InstalledScopeMode): mode is CertificationScopeMode {
  return mode !== "ordinary";
}

export function emitsCertificationReceipt(mode: InstalledScopeMode): boolean {
  return isCertificationScopeMode(mode);
}

/** The policy allowlist for a certification mode, or null for ordinary. */
export function candidateWritablePaths(mode: InstalledScopeMode): ReadonlyArray<string> | null {
  if (!isCertificationScopeMode(mode)) {
    return null;
  }
  return mode === "strict" ? CERTIFICATION_WRITABLE_PATHS : candidatePolicy(mode).writablePaths;
}

export function readInstalledScopeMode(value: string | undefined): InstalledScopeMode {
  if (!value || value === "ordinary") {
    return "ordinary";
  }
  if (value === "strict") {
    return "strict";
  }
  if (isCandidateScopeMode(value)) {
    return value;
  }
  throw new Error(
    `${CERTIFICATION_SCOPE_MODE_ENV} must be ordinary, strict, or ${CANDIDATE_SCOPE_MODES.join(
      ", ",
    )}: ${value}`,
  );
}

export function formatInstalledRunOutput(args: {
  mode: InstalledScopeMode;
  sourceCommit: string;
  bunVersion?: string;
  falsificationReceipts: unknown;
  receiptSha256?: string;
  receipt?: unknown;
}): string {
  if (emitsCertificationReceipt(args.mode)) {
    return JSON.stringify(
      {
        receiptSha256: args.receiptSha256,
        receipt: args.receipt,
        bunVersion: args.bunVersion,
        falsificationReceipts: args.falsificationReceipts,
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    {
      mode: args.mode,
      sourceCommit: args.sourceCommit,
      bunVersion: args.bunVersion,
      falsificationReceipts: args.falsificationReceipts,
    },
    null,
    2,
  );
}

export function matchesScopePattern(path: string, pattern: string): boolean {
  if (pattern.endsWith("/**")) {
    return path.startsWith(pattern.slice(0, -2));
  }
  if (pattern.endsWith(".*")) {
    return path.startsWith(pattern.slice(0, -1));
  }
  return path === pattern;
}

export function isWritableCertificationPath(
  path: string,
  mode: CertificationScopeMode = "strict",
): boolean {
  const writablePaths =
    mode === "strict" ? CERTIFICATION_WRITABLE_PATHS : candidatePolicy(mode).writablePaths;
  if (writablePaths.some((pattern) => matchesScopePattern(path, pattern))) {
    return true;
  }
  if (mode === "strict") {
    return false;
  }
  return candidatePolicy(mode).writablePathPatterns.some((pattern) => pattern.test(path));
}

function isCandidatePath(path: string, paths: ReadonlyArray<string>): boolean {
  return paths.some((candidatePath) => candidatePath === path);
}

export function forbiddenCertificationSurfaceLabels(
  path: string,
  mode: InstalledScopeMode = "strict",
): Array<string> {
  const labels = CERTIFICATION_FORBIDDEN_SURFACES.flatMap((surface) =>
    surface.patterns.some((pattern) => matchesScopePattern(path, pattern)) ? [surface.label] : [],
  );
  const candidateMode = isCandidateScopeMode(mode);
  const candidateReleaseHonestyPath = candidateMode && path === CHANGELOG_PATH;
  const filteredLabels: Array<string> = candidateReleaseHonestyPath
    ? labels.filter((label) => label !== "release")
    : labels;
  const isPackageManifest = isJsManifestPath(path);
  const candidateVersionPath =
    candidateMode && isCandidatePath(path, candidatePolicy(mode).versionPaths);
  if (
    isPackageManifest &&
    path !== PRIVATE_DECLARATION_TOOLS_MANIFEST &&
    !candidateVersionPath &&
    mode !== "ordinary"
  ) {
    filteredLabels.push("version");
  }
  // Ordinary Cargo version/publication labels are content-derived later;
  // path membership alone is not a package release version.
  if (isCargoManifestOrLockPath(path) && mode !== "ordinary" && !candidateVersionPath) {
    filteredLabels.push("version");
  }
  return [...new Set(filteredLabels)];
}

/**
 * A forbidden workflow surface is not a version or release leak: it means the
 * range edits CI, which only an approved lane may do. Say that plainly instead
 * of the generic "forbidden workflow surface" label so the next worker does not
 * have to read the classifier to learn the rule. Every other surface keeps the
 * version/release wording.
 */
export function forbiddenSurfaceRejectionMessage(
  forbidden: ReadonlyArray<{ path: string; surface: string }>,
): string {
  const parts = forbidden.map(({ path, surface }) =>
    surface === "workflow"
      ? `${path}: workflow surfaces require an approved lane`
      : `forbidden ${surface} surface: ${path}`,
  );
  return `certification scope rejected ${parts.join(", ")}`;
}
