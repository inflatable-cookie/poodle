// Frozen path and content tables for the 0.3.0 and 0.4.0 candidate admissions.
import {
  LOCKSTEP_CARGO_LOCK_PATHS,
  LOCKSTEP_CARGO_MANIFEST_PATHS,
} from "../../scripts/release-versioning";
import { CERTIFICATION_WRITABLE_PATHS } from "./certification-paths";

export const G16_054_CANDIDATE_SCOPE_MODE = "g16.054-candidate" as const;
export const G18_006_CANDIDATE_SCOPE_MODE = "g18.006-candidate" as const;
export const CANDIDATE_SCOPE_MODES = [
  G16_054_CANDIDATE_SCOPE_MODE,
  G18_006_CANDIDATE_SCOPE_MODE,
] as const;
export type CandidateScopeMode = (typeof CANDIDATE_SCOPE_MODES)[number];

export const LOCKSTEP_JS_MANIFEST_PATHS = [
  "packages/core/package.json",
  "packages/svelte/components/package.json",
  "packages/react/components/package.json",
] as const;

/**
 * g18.006 additionally locks the root repository manifest. It stays private
 * and unpublished, but its repository version moves with the lockstep release,
 * so the closed candidate admits exactly its version-only transition.
 */
export const G18_006_JS_MANIFEST_PATHS = [...LOCKSTEP_JS_MANIFEST_PATHS, "package.json"] as const;

export const CANDIDATE_VERSION_PATHS = [
  ...LOCKSTEP_CARGO_MANIFEST_PATHS,
  ...LOCKSTEP_CARGO_LOCK_PATHS,
  ...LOCKSTEP_JS_MANIFEST_PATHS,
] as const;

/** The g18.006 version-file surface: the lockstep set plus the root manifest. */
export const G18_006_VERSION_PATHS = [...CANDIDATE_VERSION_PATHS, "package.json"] as const;

export const CANDIDATE_GENERATED_STAMP_PATHS = [
  "packages/codegen/generated/conformance/vectors.json",
  "packages/codegen/generated/docs/badge.md",
  "packages/codegen/generated/docs/gauge.md",
  "packages/codegen/generated/docs/search-field.md",
  "packages/codegen/generated/json/badge.json",
  "packages/codegen/generated/json/gauge.json",
  "packages/codegen/generated/json/index.json",
  "packages/codegen/generated/json/search-field.json",
  "packages/codegen/generated/registry/registry.json",
  "packages/codegen/generated/schema/schema.json",
  "packages/codegen/generated/ts/badge.ts",
  "packages/codegen/generated/ts/gauge.ts",
  "packages/codegen/generated/ts/index.ts",
  "packages/codegen/generated/ts/search-field.ts",
  "packages/codegen/generated/ts/shared-types.ts",
  "packages/contracts/headless/src/generated/machines/hover.rs",
  "packages/contracts/headless/src/generated/machines/menu.rs",
  "packages/contracts/headless/src/generated/machines/modal.rs",
  "packages/contracts/headless/src/generated/machines/popover.rs",
  "packages/core/src/generated/machines/hover.ts",
  "packages/core/src/generated/machines/menu.ts",
  "packages/core/src/generated/machines/modal.ts",
  "packages/core/src/generated/machines/popover.ts",
  "packages/gpui/preview/src/generated/catalogue/catalogue.rs",
  "packages/gpui/preview/src/generated/preview-shell.rs",
  "packages/gpui/preview/src/generated/specimens/specimens.rs",
  "packages/react/preview/src/generated/catalogue/catalogue.ts",
  "packages/react/preview/src/generated/preview-shell.ts",
  "packages/react/preview/src/generated/specimens/avatar-specimen.ts",
  "packages/react/preview/src/generated/specimens/callout-specimen.ts",
  "packages/react/preview/src/generated/specimens/empty-state-specimen.ts",
  "packages/react/preview/src/generated/specimens/pill-specimen.ts",
  "packages/react/preview/src/generated/specimens/specimen-scenes.ts",
  "packages/react/preview/src/generated/specimens/spinner-specimen.ts",
  "packages/svelte/preview/src/generated/catalogue/catalogue.ts",
  "packages/svelte/preview/src/generated/preview-shell.ts",
  "packages/svelte/preview/src/generated/specimens/avatar-specimen.ts",
  "packages/svelte/preview/src/generated/specimens/callout-specimen.ts",
  "packages/svelte/preview/src/generated/specimens/empty-state-specimen.ts",
  "packages/svelte/preview/src/generated/specimens/pill-specimen.ts",
  "packages/svelte/preview/src/generated/specimens/specimen-scenes.ts",
  "packages/svelte/preview/src/generated/specimens/spinner-specimen.ts",
] as const;

export const CANDIDATE_WRITABLE_PATHS = [
  ...CERTIFICATION_WRITABLE_PATHS,
  "CHANGELOG.md",
  "bun.lock",
  "docs/release-notes/0.2.3.md",
  "docs/release-notes/0.3.0.md",
  "docs/release-notes/README.md",
  "packages/core/README.md",
  "packages/react/components/README.md",
  "packages/svelte/components/README.md",
  ...CANDIDATE_VERSION_PATHS,
  ...CANDIDATE_GENERATED_STAMP_PATHS,
] as const;

/**
 * g18.006 release inputs. These are the lockstep version manifests, the
 * intra-repository requirements they carry, the tracked locks, the changelog
 * and the staged `0.4.0` release notes. Nothing else is a candidate input.
 */
export const G18_006_RELEASE_INPUT_PATHS = [
  "CHANGELOG.md",
  "bun.lock",
  "docs/release-notes/README.md",
  "docs/release-notes/0.4.0.md",
  "package.json",
  ...LOCKSTEP_CARGO_MANIFEST_PATHS,
  ...LOCKSTEP_CARGO_LOCK_PATHS,
  ...LOCKSTEP_JS_MANIFEST_PATHS,
] as const;

/**
 * Generated and evidence surfaces that may follow the frozen release-input
 * commit: the codegen version stamps, the complete Nucleus cohort, the GPUI
 * census cohort and its mounted receipts. The fixed g18.006 execution record
 * is matched by pattern in the policy below.
 */
export const G18_006_EVIDENCE_PATHS = [
  ...CANDIDATE_GENERATED_STAMP_PATHS,
  "docs/evidence/nucleus/nucleus-parity-manifest.json",
  "docs/evidence/nucleus/nucleus-parity-receipts/**",
  "docs/evidence/nucleus/parity-evidence-ledger.md",
  "docs/evidence/gpui/**",
] as const;

/** The single fixed g18.006 execution record family. */
export const G18_006_EXECUTION_RECORD_PATTERN =
  /^docs\/logs\/\d{4}-\d{2}\/\d{8}-g18-006-[a-z0-9-]+\.md$/;

/**
 * g18.006 in-lane test-infrastructure repair. The `cfg(test)` receipt-lock laws
 * planted the release version itself, so they collided with the `0.4.0` lock
 * and failed the native lane they exist to protect. This admits the emitter's
 * `#[cfg(test)]` module (its production source must stay byte-identical) plus
 * the guard implementation and its focused laws that make the admission
 * fail-closed. Broader preview source stays rejected.
 */
export const G18_006_TEST_REPAIR_PATHS = [
  "packages/gpui/preview/src/nucleus_receipts.rs",
  "test/package-install/scope.ts",
  "test/package-install/scope.test.ts",
  "test/package-install/web-preview.ts",
] as const;

/**
 * The mechanism halves of that repair: the guard and its focused laws. They may
 * only grow, never rewrite or delete an existing law, and only inside a bounded
 * allowance, so the existing arbitrary-source plant keeps biting.
 */
export const G18_006_TEST_REPAIR_GUARD_PATHS = [
  "test/package-install/scope.ts",
  "test/package-install/scope.test.ts",
] as const;
export const G18_006_TEST_REPAIR_GUARD_ADDED_LINE_LIMIT = 500;

/**
 * The harness half of that repair: `test/package-install/web-preview.ts` must
 * resolve the certification head deterministically instead of trusting a
 * synthetic `pull_request` merge commit. A harness patch stays surgical: a
 * bounded changed-line budget with every pre-existing safety anchor retained,
 * so the patch can only resolve the head rather than rewrite the harness
 * around the resolution.
 */
export const G18_006_TEST_REPAIR_HARNESS_PATHS = ["test/package-install/web-preview.ts"] as const;
export const G18_006_TEST_REPAIR_HARNESS_CHANGED_LINE_LIMIT = 40;
type PathRules = Record<string, ReadonlyArray<string>>;
export const G18_006_TEST_REPAIR_HARNESS_ANCHORS = {
  "test/package-install/web-preview.ts": [
    "resolveCertificationHead",
    "POODLE_WEB_PACK_INSTALL_INNER",
    "POODLE_WEB_PACK_INSTALL_BASE_COMMIT",
    "assertInstalledScope(",
  ],
} satisfies PathRules;

/** The one admitted test-repair source path and its module marker. */
export const G18_006_TEST_REPAIR_SOURCE_PATH = "packages/gpui/preview/src/nucleus_receipts.rs";
export const G18_006_TEST_MODULE_MARKER = "#[cfg(test)]";
export const G18_006_TEST_MODULE_NAME = "mod receipt_lock_tests";

export const G18_006_WRITABLE_PATHS = [
  ...G18_006_RELEASE_INPUT_PATHS,
  ...G18_006_EVIDENCE_PATHS,
  ...G18_006_TEST_REPAIR_PATHS,
] as const;

/**
 * One closed admission policy per candidate release. Policy data stays
 * together: the source/target versions, the exact release inputs, the
 * generated/evidence families, the content rules and whether the candidate
 * may carry an evidence-only suffix after its frozen release-input commit.
 */
export type CandidatePolicy = {
  mode: CandidateScopeMode;
  sourceVersion: string;
  targetVersion: string;
  cargoManifestPaths: ReadonlyArray<string>;
  jsManifestPaths: ReadonlyArray<string>;
  versionPaths: ReadonlyArray<string>;
  writablePaths: ReadonlyArray<string>;
  writablePathPatterns: ReadonlyArray<RegExp>;
  evidencePaths: ReadonlyArray<string>;
  releaseInputPaths: ReadonlyArray<string>;
  releaseNotePath: string;
  /** g16.054 certifies a single candidate-tree child of the branch base. */
  requiresDirectSource: boolean;
  /** g18.006 certifies one frozen release-input commit plus evidence. */
  requiresFrozenReleaseInputs: boolean;
};

const G16_054_CANDIDATE_POLICY: CandidatePolicy = {
  mode: G16_054_CANDIDATE_SCOPE_MODE,
  sourceVersion: "0.2.3",
  targetVersion: "0.3.0",
  cargoManifestPaths: LOCKSTEP_CARGO_MANIFEST_PATHS,
  jsManifestPaths: LOCKSTEP_JS_MANIFEST_PATHS,
  versionPaths: CANDIDATE_VERSION_PATHS,
  writablePaths: CANDIDATE_WRITABLE_PATHS,
  writablePathPatterns: [],
  evidencePaths: CANDIDATE_GENERATED_STAMP_PATHS,
  releaseInputPaths: [],
  releaseNotePath: "docs/release-notes/0.3.0.md",
  requiresDirectSource: true,
  requiresFrozenReleaseInputs: false,
};

const G18_006_CANDIDATE_POLICY: CandidatePolicy = {
  mode: G18_006_CANDIDATE_SCOPE_MODE,
  sourceVersion: "0.3.0",
  targetVersion: "0.4.0",
  cargoManifestPaths: LOCKSTEP_CARGO_MANIFEST_PATHS,
  jsManifestPaths: G18_006_JS_MANIFEST_PATHS,
  versionPaths: G18_006_VERSION_PATHS,
  writablePaths: G18_006_WRITABLE_PATHS,
  writablePathPatterns: [G18_006_EXECUTION_RECORD_PATTERN],
  evidencePaths: G18_006_EVIDENCE_PATHS,
  releaseInputPaths: G18_006_RELEASE_INPUT_PATHS,
  releaseNotePath: "docs/release-notes/0.4.0.md",
  requiresDirectSource: false,
  requiresFrozenReleaseInputs: true,
};

export function candidatePolicy(mode: CandidateScopeMode): CandidatePolicy {
  return mode === G16_054_CANDIDATE_SCOPE_MODE
    ? G16_054_CANDIDATE_POLICY
    : G18_006_CANDIDATE_POLICY;
}

export const CANDIDATE_MANIFEST_LEAF_ALLOWLIST = {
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
} satisfies PathRules;
