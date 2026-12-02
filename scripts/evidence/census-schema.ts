export const GPUI_LOCKFILE = "packages/gpui/preview/Cargo.lock";
export const NATIVE_SELECTOR = "effigy regressions:native";

/** The live release identity for GPUI receipts. The preview crate manifest is
 * the package authority; receipts must never embed a literal that outlives a
 * version bump. */
export const GPUI_PREVIEW_CARGO_MANIFEST = "packages/gpui/preview/Cargo.toml";
export const PREVIEW_PACKAGE = "poodle-gpui-preview";

export const CENSUS_DIR = "docs/evidence/gpui";
export const MANIFEST_PATH = `${CENSUS_DIR}/capability-manifest.json`;
export const RECEIPT_DIR = `${CENSUS_DIR}/mounted-receipts`;
export const CENSUS_JSON_PATH = `${CENSUS_DIR}/gpui-functionality-census.json`;
export const CENSUS_MD_PATH = `${CENSUS_DIR}/gpui-functionality-census.md`;
export const GROUPS_PATH = `${CENSUS_DIR}/missing-capability-groups.json`;
export const EXECUTION_RECORD_PATH = `${CENSUS_DIR}/expected-test-execution.json`;
export const CROSS_RUNTIME_REPORT = "packages/gpui/cross-runtime-parity-report.json";
export const NATIVE_ACCESSIBILITY_PROOF_PATH = "packages/gpui/native-accessibility-proof.json";

export const CENSUS_SCHEMA = "poodle.g18-gpui-functionality-census.v1";
export const RECEIPT_SCHEMA = "poodle.g18-gpui-mounted-receipt.v1";
export const EXECUTION_SCHEMA = "poodle.g18-expected-test-execution.v2";
export const MANIFEST_SCHEMA = "poodle.g18-capability-manifest.v1";

export const CENSUS_AXES = [
  "semantic",
  "events",
  "pointer",
  "keyboard_focus",
  "accessibility",
  "visual",
] as const;
export type CensusAxis = (typeof CENSUS_AXES)[number];

export const ADMITTED_VIA = ["nucleus-m1", "nucleus-a1", "nucleus-v1", "expected-test"] as const;
export type AdmittedVia = (typeof ADMITTED_VIA)[number];

/// Phrasing that proves a writer is reaching for the A2 platform gate to erase
/// component-level obligations. A not-applicable reason matching this can never
/// be admitted: the upstream publication hold cannot make node semantics,
/// keyboard, focus, role, state, or label gaps disappear.
export const PLATFORM_LANGUAGE =
  /A2|platform tree|accesskit|accesskit_winit|gpui-apple|upstream|0\.2\.2|publication hold|assistive-technology/i;

export type ManifestNotApplicable = { axis: CensusAxis; reason: string; contractRef: string };
export type ManifestEntry = {
  component: string;
  portable: boolean;
  contract: string;
  substrate: string;
  required: Array<CensusAxis>;
  notApplicable: Array<ManifestNotApplicable>;
};

export type CensusAdmission = { axis: CensusAxis; via: AdmittedVia; ref: string };
export type CensusHold = { axis: CensusAxis; kind: "A2-platform-hold"; note: string; ref: string };
export type CensusRow = {
  component: string;
  portable: boolean;
  contract: string;
  substrate: string;
  required: Array<CensusAxis>;
  admitted: Array<CensusAdmission>;
  missing: Array<CensusAxis>;
  holds: Array<CensusHold>;
  receipts: Array<string>;
  refusals: Array<string>;
};

export type MissingGroup = {
  substrate: string;
  components: Array<string>;
  missingTally: Record<CensusAxis, number>;
  contracts: Array<string>;
};

export type CensusDoc = {
  schema: string;
  task: string;
  source_commit: string;
  denominator: { public: number; portable: number; notApplicable: Array<string> };
  axes: Array<CensusAxis>;
  manifest: Array<ManifestEntry>;
  rows: Array<CensusRow>;
  summary: {
    admittedRows: number;
    fullyAdmittedRows: number;
    missingTally: Record<CensusAxis, number>;
    holdCount: number;
    refusalCount: number;
  };
  groups: Array<MissingGroup>;
  crossRuntime: { constructionClaim: string; mountedScope: string; note: string };
};

export type LivePlatformProofAttempt = {
  outcome: "blocked" | "passed";
  cleanTree?: { outcome?: string };
  plantedUnnamedControl?: { outcome?: string };
  a2ClearedComponents: unknown;
};

export type ExecutionRecord = {
  schema: string;
  command: string;
  source_commit: string;
  /** Commit that first recorded the legacy test-body hashes. */
  body_hash_baseline_commit?: string;
  lockfile: string;
  lockfile_sha256: string;
  run_id: string;
  selector_outcome: "passed" | "failed" | "not-run";
  selector_summary?: string;
  /** Overrides the default full-selector identity for a named test execution.
   * Named reruns never rewrite the record-wide full-selector identity. */
  results: Record<
    string,
    {
      outcome: "passed" | "failed" | "not-run";
      body_sha256: string;
      run_id?: string;
      command?: string;
      source_commit?: string;
      lockfile_sha256?: string;
    }
  >;
};
