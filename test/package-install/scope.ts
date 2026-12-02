import { candidatePolicy } from "./historical-scope";
import type { CandidatePolicy } from "./historical-scope";
import {
  assertCandidateTestRepairHonesty,
  assertDirectCandidateSource,
  assertFrozenCandidateRange,
} from "./scope-candidate";
import { assertCandidateCargoManifestHonesty, ordinaryCargoForbiddenSurfaces } from "./scope-cargo";
import { changedPathsForCommitRange, requireExactCommit } from "./scope-git";
import { assertCandidateManifestHonesty, ordinaryJsForbiddenSurfaces } from "./scope-js";
import {
  forbiddenCertificationSurfaceLabels,
  forbiddenSurfaceRejectionMessage,
  isCandidateScopeMode,
  isCertificationScopeMode,
  isWritableCertificationPath,
} from "./scope-policy";
import type {
  CertificationScopeMode,
  CertificationScopeProof,
  InstalledScopeMode,
  InstalledScopeProof,
} from "./scope-policy";
import {
  CHANGELOG_PATH,
  RELEASE_NOTE_PATH,
  assertCandidateReleaseHonesty,
  ordinaryChangelogMaintenancePermitted,
} from "./scope-release";
import { withoutSetupActionVersionChanges } from "./scope-workflows";

export { CERTIFICATION_WRITABLE_PATHS } from "./certification-paths";
export {
  LOCKSTEP_CARGO_LOCK_PATHS,
  LOCKSTEP_CARGO_MANIFEST_PATHS,
} from "../../scripts/release-versioning";
export { runCapture } from "./command";
/** @public Historical scope exports retained for callers of this module. */
export {
  CANDIDATE_GENERATED_STAMP_PATHS,
  CANDIDATE_SCOPE_MODES,
  CANDIDATE_VERSION_PATHS,
  CANDIDATE_WRITABLE_PATHS,
  G16_054_CANDIDATE_SCOPE_MODE,
  G18_006_CANDIDATE_SCOPE_MODE,
  G18_006_EVIDENCE_PATHS,
  G18_006_EXECUTION_RECORD_PATTERN,
  G18_006_JS_MANIFEST_PATHS,
  G18_006_RELEASE_INPUT_PATHS,
  G18_006_TEST_MODULE_MARKER,
  G18_006_TEST_REPAIR_GUARD_PATHS,
  G18_006_TEST_REPAIR_HARNESS_PATHS,
  G18_006_TEST_REPAIR_PATHS,
  G18_006_TEST_REPAIR_SOURCE_PATH,
  G18_006_VERSION_PATHS,
  G18_006_WRITABLE_PATHS,
  LOCKSTEP_JS_MANIFEST_PATHS,
  candidatePolicy,
} from "./historical-scope";
/** @public */
export type { CandidatePolicy, CandidateScopeMode } from "./historical-scope";

/** @public */
export { isUnparsedObject as isJsonRecord } from "../fixtures/json";
/** @public */
export { lineSubsequenceHolds, recordedSourceCommits } from "./scope-candidate";
/** @public */
export {
  assertCandidateCargoLockHonesty,
  assertCandidateCargoManifestHonesty,
  cargoIntraRepoRequirements,
  cargoSectionForLine,
  parseCargoDiffLines,
} from "./scope-cargo";
/** @public */
export {
  changedPathsForCommitRange,
  commitChangedPaths,
  gitShowFile,
  requireExactCommit,
  resolveCertificationHead,
  runResult,
  sortedUnique,
} from "./scope-git";
export {
  changedJsonLeafPaths,
  internalJsDependencies,
  internalJsDependencyRange,
} from "./scope-js";
/** @public */
export {
  CERTIFICATION_FORBIDDEN_SURFACES,
  CERTIFICATION_SCOPE_MODE_ENV,
  candidateWritablePaths,
  emitsCertificationReceipt,
  forbiddenCertificationSurfaceLabels,
  forbiddenSurfaceRejectionMessage,
  formatInstalledRunOutput,
  isWritableCertificationPath,
  matchesScopePattern,
  readInstalledScopeMode,
} from "./scope-policy";
export type {
  CertificationScopeMode,
  CertificationScopeProof,
  InstalledScopeMode,
  InstalledScopeProof,
} from "./scope-policy";
export { changelogInventory } from "./scope-release";
/** @public */
export type { ChangelogInventory } from "./scope-release";
export {
  isSetupActionVersionOnlyChange,
  isSetupBunVersionOnlyChange,
  isSetupEffigyVersionOnlyChange,
} from "./scope-workflows";

async function assertClosedCandidateRange(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
  policy: CandidatePolicy,
): Promise<void> {
  const outsideAllowlist = changedPaths.filter(
    (path) => !isWritableCertificationPath(path, policy.mode),
  );
  if (outsideAllowlist.length > 0) {
    throw new Error(
      `certification scope rejected paths outside writable allowlist: ${outsideAllowlist.join(", ")}`,
    );
  }
  const forbidden = changedPaths.flatMap((path) =>
    forbiddenCertificationSurfaceLabels(path, policy.mode).map((surface) => ({
      path,
      surface,
    })),
  );
  if (forbidden.length > 0) {
    throw new Error(forbiddenSurfaceRejectionMessage(forbidden));
  }
  await assertFrozenCandidateRange(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
    changedPaths,
    policy,
  );
  await assertCandidateManifestHonesty(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
    changedPaths,
    policy,
  );
  await assertCandidateCargoManifestHonesty(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
    changedPaths,
    policy,
  );
  await assertCandidateReleaseHonesty(checkoutRoot, sourceCommit, policy);
  await assertCandidateTestRepairHonesty(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
    changedPaths,
  );
}

export async function assertInstalledScope(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  mode: InstalledScopeMode,
): Promise<InstalledScopeProof> {
  requireExactCommit(requiredBaseCommit, "required base commit");
  requireExactCommit(sourceCommit, "certification source commit");
  const changedPaths = await changedPathsForCommitRange(
    checkoutRoot,
    requiredBaseCommit,
    sourceCommit,
  );
  if (isCertificationScopeMode(mode) && changedPaths.length === 0) {
    throw new Error("certification scope found no changed paths");
  }
  const policy = isCandidateScopeMode(mode) ? candidatePolicy(mode) : null;
  if (policy?.requiresDirectSource) {
    await assertDirectCandidateSource(checkoutRoot, requiredBaseCommit, sourceCommit);
  }
  let forbidden = changedPaths.flatMap((path) =>
    forbiddenCertificationSurfaceLabels(path, mode).map((surface) => ({ path, surface })),
  );
  if (mode === "ordinary") {
    if (
      await ordinaryChangelogMaintenancePermitted(
        checkoutRoot,
        requiredBaseCommit,
        sourceCommit,
        changedPaths,
      )
    ) {
      forbidden = forbidden.filter(
        ({ path, surface }) => path !== CHANGELOG_PATH || surface !== "release",
      );
    }
    forbidden = await withoutSetupActionVersionChanges(
      checkoutRoot,
      requiredBaseCommit,
      sourceCommit,
      forbidden,
    );
    forbidden.push(
      ...(await ordinaryCargoForbiddenSurfaces(
        checkoutRoot,
        requiredBaseCommit,
        sourceCommit,
        changedPaths,
      )),
      ...(await ordinaryJsForbiddenSurfaces(
        checkoutRoot,
        requiredBaseCommit,
        sourceCommit,
        changedPaths,
      )),
    );
    for (const path of changedPaths) {
      if (RELEASE_NOTE_PATH.test(path)) {
        forbidden.push({ path, surface: "release" });
      }
    }
  }
  if (forbidden.length > 0) {
    throw new Error(forbiddenSurfaceRejectionMessage(forbidden));
  }
  if (policy?.requiresFrozenReleaseInputs) {
    await assertClosedCandidateRange(
      checkoutRoot,
      requiredBaseCommit,
      sourceCommit,
      changedPaths,
      policy,
    );
  } else if (isCertificationScopeMode(mode)) {
    const outsideAllowlist = changedPaths.filter(
      (path) => !isWritableCertificationPath(path, mode),
    );
    if (outsideAllowlist.length > 0) {
      throw new Error(
        `certification scope rejected paths outside writable allowlist: ${outsideAllowlist.join(", ")}`,
      );
    }
    if (policy) {
      await assertCandidateManifestHonesty(
        checkoutRoot,
        requiredBaseCommit,
        sourceCommit,
        changedPaths,
        policy,
      );
      await assertCandidateCargoManifestHonesty(
        checkoutRoot,
        requiredBaseCommit,
        sourceCommit,
        changedPaths,
        policy,
      );
    }
  }
  return { mode, requiredBaseCommit, sourceCommit, changedPaths };
}

export async function assertCertificationScope(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  mode: CertificationScopeMode = "strict",
): Promise<CertificationScopeProof> {
  const proof = await assertInstalledScope(checkoutRoot, requiredBaseCommit, sourceCommit, mode);
  if (!isCertificationScopeMode(proof.mode)) {
    throw new Error(`expected certification scope mode, found ${proof.mode}`);
  }
  return { ...proof, mode: proof.mode };
}
