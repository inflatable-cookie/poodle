import type { A1Exclusion } from "../../test/nucleus-a11y/contract";
import { assert, assertArray, assertExactObject, isJsonObject } from "./schema";
import type { JsonObject } from "./schema";

export const NUCLEUS_MANIFEST_PATH = "docs/evidence/nucleus/nucleus-parity-manifest.json";
export const NUCLEUS_SCHEMA_PATH = "docs/evidence/nucleus/nucleus-parity-receipt.schema.json";
export const NUCLEUS_RECEIPT_DIR = "docs/evidence/nucleus/nucleus-parity-receipts";
export const NUCLEUS_RECEIPT_SCHEMA = "poodle.g16-nucleus-parity-receipt.v1";
export const NUCLEUS_RUNTIME = "gpui-headless";
export const NUCLEUS_COMMAND = "effigy regressions:native";

export type NucleusEntry = {
  id: string;
  name: string;
  rendered?: boolean;
  scenario_id: string;
  direct_dependencies: Array<string>;
  expected_selector: string;
  expected_test: string | null;
};

export type NucleusResolution = {
  package: string;
  version: string;
  source_commit: string;
  lockfile: string;
  lockfile_sha256: string;
  distribution: "workspace";
  lock_resolution: Array<{
    name: string;
    version: string;
    source: "crates.io" | "workspace";
    checksum?: string;
  }>;
};

export type NucleusArtifact = {
  path: string;
  sha256: string;
};

export type NucleusManifest = {
  $schema: string;
  schema: string;
  program: "g16.062";
  rendered_component_count: 29;
  prerequisites: Array<NucleusEntry>;
  resolution: NucleusResolution;
  components: Array<NucleusEntry>;
};

export type NucleusProofLevel = "M1" | "A1" | "V1";

/// g16.111 A1: the paired accessibility record. Both snapshots are committed
/// artifacts; the diff is empty for a pass.
export type NucleusAccessibilityBlock = {
  scenario_path: string;
  scenario_sha256: string;
  gpui_snapshot_path: string;
  gpui_snapshot_sha256: string;
  svelte_snapshot_path: string;
  svelte_snapshot_sha256: string;
  web_only_exclusions: Array<A1Exclusion>;
  diff: Array<unknown>;
};

export type NucleusReceipt = {
  schema: typeof NUCLEUS_RECEIPT_SCHEMA;
  component: string;
  scenario_id: string;
  proof_level: "M1" | "A1";
  runtime: typeof NUCLEUS_RUNTIME;
  command: typeof NUCLEUS_COMMAND;
  package: string;
  package_version: string;
  source_commit: string;
  lockfile: string;
  lockfile_sha256: string;
  lock_resolution: NucleusResolution["lock_resolution"];
  distribution: "workspace";
  production_path_observation: {
    observed: true;
    mount: "HeadlessDriver";
    render_path: "poodle_render -> poodle_gpui_node_backend::to_gpui";
    input_dispatch: "gpui-test-platform-dispatch";
  };
  actions: Array<string>;
  assertions: Array<string>;
  outcome: "passed";
  artifact_paths: Array<NucleusArtifact>;
  accessibility?: NucleusAccessibilityBlock;
};

export type NucleusReceiptRow = {
  entry: NucleusEntry;
  /// The validated M1 receipt, when one exists.
  receiptPath?: string;
  receipt?: NucleusReceipt;
  /// The validated A1 receipt, when one exists (g16.111).
  a1ReceiptPath?: string;
  a1Receipt?: NucleusReceipt;
  /// The validated V1 receipt, when one exists (g17.001).
  v1ReceiptPath?: string;
  v1Receipt?: NucleusV1Receipt;
};

/// g17.001 V1: deterministic component comparison evidence imported from the
/// validated Poodle Lab cohort bundle. The bundle is evidence, not
/// implementation input: it is copied byte-for-byte, re-validated by directory
/// hash and validator version, and never edited. Reported findings are
/// retained verbatim in every receipt; they adjudicate nothing.
export const NUCLEUS_V1_BUNDLE_DIR = "docs/evidence/nucleus/v1-cohort-bundle";
export const NUCLEUS_V1_BUNDLE_SCHEMA = "poodle-lab.cohort-run.v1";
export const NUCLEUS_V1_RUN_ID = "2026-09-08T14-06-48";
export const NUCLEUS_V1_VALIDATOR_VERSION = "1.0.0";
export const NUCLEUS_V1_DIRECTORY_SHA256 =
  "0512b830e94bc30a7f1d2c623c6e081c85d4aa0086a60f9adfd905badc612a99";
export const NUCLEUS_V1_SUMMARY_SHA256 =
  "f1f32bb05d88d60d2d2e6cecb83251e024826b05c678dfd2ddd19826c80ce7e6";
export const NUCLEUS_V1_REPORT_SHA256 =
  "3475132657b355a1c6b3246c3a21db2c660f5fb719c0986a6d791f3e9447d087";
export const NUCLEUS_V1_LAB_MERGE_COMMIT = "f99465f048d7c5c58603b99ae51f3209e581848e";
export const NUCLEUS_V1_LAB_CLOSEOUT_COMMIT = "13ddc2fcbc0897a9f2ec78ee0dd061ce74c7f46d";
export const NUCLEUS_V1_POODLE_PIN = "8bd95d3a2cdf8c86edacb450cc33a0a4d02b9983";
export const NUCLEUS_V1_SUMMARY_FILE = "summary.json";
export const NUCLEUS_V1_REPORT_FILE = "report.md";
export const NUCLEUS_V1_STATES = ["initial", "after-actions"] as const;
export const NUCLEUS_V1_PAIRS = ["svelte-react", "svelte-gpui"] as const;
export const NUCLEUS_V1_CHANNELS = ["dimensions", "geometry", "roles", "pixels"] as const;
export const NUCLEUS_V1_RUNTIMES = ["svelte", "react", "gpui"] as const;

export type NucleusVisualFinding = {
  channel: (typeof NUCLEUS_V1_CHANNELS)[number];
  subject: string;
  detail: string;
};

export type NucleusVisualChannelVerdict = {
  status: "pass" | "fail";
  findings: Array<NucleusVisualFinding>;
  metrics?: {
    differingPixels: number;
    totalPixels: number;
    ratio: number;
  };
};

export type NucleusVisualPairVerdict = {
  fixture: string;
  pair: (typeof NUCLEUS_V1_PAIRS)[number];
  ok: boolean;
  channels: Record<(typeof NUCLEUS_V1_CHANNELS)[number], NucleusVisualChannelVerdict>;
};

export type NucleusVisualBundle = {
  dir: typeof NUCLEUS_V1_BUNDLE_DIR;
  directory_sha256: string;
  summary_sha256: string;
  lab_merge_commit: string;
  lab_closeout_commit: string;
  run_id: typeof NUCLEUS_V1_RUN_ID;
  validator_version: typeof NUCLEUS_V1_VALIDATOR_VERSION;
  poodle_pin: string;
};

export type NucleusV1Receipt = {
  schema: typeof NUCLEUS_RECEIPT_SCHEMA;
  component: string;
  scenario_id: string;
  proof_level: "V1";
  outcome: "compared";
  lab_bundle: NucleusVisualBundle;
  fixtures: Array<string>;
  pairs: Array<NucleusVisualPairVerdict>;
  finding_count: number;
};

export type AnyNucleusReceipt = NucleusReceipt | NucleusV1Receipt;

const ENTRY_REQUIRED_KEYS = [
  "id",
  "name",
  "scenario_id",
  "direct_dependencies",
  "expected_selector",
  "expected_test",
];
const ENTRY_OPTIONAL_KEYS = ["rendered"];
const RESOLUTION_REQUIRED_KEYS = [
  "package",
  "version",
  "source_commit",
  "lockfile",
  "lockfile_sha256",
  "distribution",
  "lock_resolution",
];
const LOCKED_PACKAGE_REQUIRED_KEYS = ["name", "version", "source"];
const LOCKED_PACKAGE_OPTIONAL_KEYS = ["checksum"];
const RECEIPT_REQUIRED_KEYS = [
  "schema",
  "component",
  "scenario_id",
  "proof_level",
  "runtime",
  "command",
  "package",
  "package_version",
  "source_commit",
  "lockfile",
  "lockfile_sha256",
  "lock_resolution",
  "distribution",
  "production_path_observation",
  "actions",
  "assertions",
  "outcome",
  "artifact_paths",
];
const RECEIPT_OPTIONAL_KEYS = ["accessibility"];
const OBSERVATION_REQUIRED_KEYS = ["observed", "mount", "render_path", "input_dispatch"];
const ARTIFACT_REQUIRED_KEYS = ["path", "sha256"];
const ACCESSIBILITY_REQUIRED_KEYS = [
  "scenario_path",
  "scenario_sha256",
  "gpui_snapshot_path",
  "gpui_snapshot_sha256",
  "svelte_snapshot_path",
  "svelte_snapshot_sha256",
  "web_only_exclusions",
  "diff",
];
const EXCLUSION_REQUIRED_KEYS = ["attribute", "reason"];

function validateLockedPackageShape(
  packageEntry: unknown,
  label: string,
  errors: Array<string>,
): void {
  if (
    !assertExactObject(
      packageEntry,
      label,
      LOCKED_PACKAGE_REQUIRED_KEYS,
      LOCKED_PACKAGE_OPTIONAL_KEYS,
      errors,
    )
  ) {
    return;
  }
  assert(
    typeof packageEntry.name === "string" && packageEntry.name.length > 0,
    `${label} name must be a non-empty string`,
    errors,
  );
  assert(
    typeof packageEntry.version === "string" && packageEntry.version.length > 0,
    `${label} version must be a non-empty string`,
    errors,
  );
  assert(
    packageEntry.source === "crates.io" || packageEntry.source === "workspace",
    `${label} source must be crates.io or workspace`,
    errors,
  );
  if (Object.hasOwn(packageEntry, "checksum")) {
    assert(
      typeof packageEntry.checksum === "string" && packageEntry.checksum.length > 0,
      `${label} checksum must be a non-empty string`,
      errors,
    );
  }
}

function validateManifestEntryShape(entry: unknown, label: string, errors: Array<string>): void {
  if (!assertExactObject(entry, label, ENTRY_REQUIRED_KEYS, ENTRY_OPTIONAL_KEYS, errors)) {
    return;
  }
  assert(
    typeof entry.id === "string" && entry.id.length > 0,
    `${label} id must be a non-empty string`,
    errors,
  );
  assert(
    typeof entry.name === "string" && entry.name.length > 0,
    `${label} name must be a non-empty string`,
    errors,
  );
  if (Object.hasOwn(entry, "rendered")) {
    assert(typeof entry.rendered === "boolean", `${label} rendered must be a boolean`, errors);
  }
  assert(
    typeof entry.scenario_id === "string" && entry.scenario_id.length > 0,
    `${label} scenario_id must be a non-empty string`,
    errors,
  );
  if (assertArray(entry.direct_dependencies, `${label} direct_dependencies`, errors)) {
    assert(
      entry.direct_dependencies.every((dep) => typeof dep === "string" && dep.length > 0),
      `${label} direct_dependencies must be an array of non-empty strings`,
      errors,
    );
  }
  assert(
    typeof entry.expected_selector === "string" && entry.expected_selector.length > 0,
    `${label} expected_selector must be a non-empty string`,
    errors,
  );
  assert(
    entry.expected_test === null || typeof entry.expected_test === "string",
    `${label} expected_test must be a string or null`,
    errors,
  );
}

function manifestShapeErrors(manifest: unknown): Array<string> {
  const errors: Array<string> = [];
  if (
    !assertExactObject(
      manifest,
      "manifest",
      [
        "$schema",
        "schema",
        "program",
        "rendered_component_count",
        "prerequisites",
        "resolution",
        "components",
      ],
      [],
      errors,
    )
  ) {
    return errors;
  }

  assert(typeof manifest.$schema === "string", "manifest $schema must be a string", errors);
  assert(typeof manifest.schema === "string", "manifest schema must be a string", errors);
  assert(typeof manifest.program === "string", "manifest program must be a string", errors);
  assert(
    typeof manifest.rendered_component_count === "number" &&
      Number.isInteger(manifest.rendered_component_count),
    "manifest rendered_component_count must be an integer",
    errors,
  );

  for (const [label, value] of [
    ["manifest prerequisites", manifest.prerequisites],
    ["manifest components", manifest.components],
  ] as const) {
    if (!assertArray(value, label, errors)) {
      continue;
    }
    value.forEach((entry, index) =>
      validateManifestEntryShape(entry, `${label}[${index}]`, errors),
    );
  }
  if (
    assertExactObject(
      manifest.resolution,
      "manifest resolution",
      RESOLUTION_REQUIRED_KEYS,
      [],
      errors,
    )
  ) {
    for (const key of [
      "package",
      "version",
      "source_commit",
      "lockfile",
      "lockfile_sha256",
    ] as const) {
      const value = manifest.resolution[key];
      assert(
        typeof value === "string" && value.length > 0,
        `manifest resolution ${key} must be a non-empty string`,
        errors,
      );
    }
    assert(
      manifest.resolution.distribution === "workspace",
      "manifest resolution distribution must be workspace",
      errors,
    );
    if (
      assertArray(
        manifest.resolution.lock_resolution,
        "manifest resolution lock_resolution",
        errors,
      )
    ) {
      manifest.resolution.lock_resolution.forEach((packageEntry, index) =>
        validateLockedPackageShape(
          packageEntry,
          `manifest resolution lock_resolution[${index}]`,
          errors,
        ),
      );
    }
  }
  return errors;
}

function receiptShapeErrors(receipt: unknown): Array<string> {
  if (isJsonObject(receipt) && receipt.proof_level === "V1") {
    return v1ReceiptShapeErrors(receipt);
  }
  const errors: Array<string> = [];
  if (
    !assertExactObject(receipt, "receipt", RECEIPT_REQUIRED_KEYS, RECEIPT_OPTIONAL_KEYS, errors)
  ) {
    return errors;
  }
  for (const key of [
    "schema",
    "component",
    "scenario_id",
    "proof_level",
    "runtime",
    "command",
    "package",
    "package_version",
    "source_commit",
    "lockfile",
    "lockfile_sha256",
    "distribution",
    "outcome",
  ] as const) {
    assert(typeof receipt[key] === "string", `receipt ${key} must be a string`, errors);
  }
  if (assertArray(receipt.lock_resolution, "receipt lock_resolution", errors)) {
    receipt.lock_resolution.forEach((packageEntry, index) =>
      validateLockedPackageShape(packageEntry, `receipt lock_resolution[${index}]`, errors),
    );
  }
  if (
    assertExactObject(
      receipt.production_path_observation,
      "receipt production_path_observation",
      OBSERVATION_REQUIRED_KEYS,
      [],
      errors,
    )
  ) {
    assert(
      typeof receipt.production_path_observation.observed === "boolean",
      "receipt production_path_observation observed must be a boolean",
      errors,
    );
    for (const key of ["mount", "render_path", "input_dispatch"] as const) {
      assert(
        typeof receipt.production_path_observation[key] === "string",
        `receipt production_path_observation ${key} must be a string`,
        errors,
      );
    }
  }
  assertArray(receipt.actions, "receipt actions", errors);
  assertArray(receipt.assertions, "receipt assertions", errors);
  if (assertArray(receipt.artifact_paths, "receipt artifact_paths", errors)) {
    receipt.artifact_paths.forEach((artifact, index) =>
      assertExactObject(
        artifact,
        `receipt artifact_paths[${index}]`,
        ARTIFACT_REQUIRED_KEYS,
        [],
        errors,
      ),
    );
  }
  if (Object.hasOwn(receipt, "accessibility")) {
    if (
      assertExactObject(
        receipt.accessibility,
        "receipt accessibility",
        ACCESSIBILITY_REQUIRED_KEYS,
        [],
        errors,
      )
    ) {
      for (const key of [
        "scenario_path",
        "scenario_sha256",
        "gpui_snapshot_path",
        "gpui_snapshot_sha256",
        "svelte_snapshot_path",
        "svelte_snapshot_sha256",
      ] as const) {
        assert(
          typeof receipt.accessibility[key] === "string",
          `receipt accessibility ${key} must be a string`,
          errors,
        );
      }
      if (
        assertArray(
          receipt.accessibility.web_only_exclusions,
          "receipt accessibility web_only_exclusions",
          errors,
        )
      ) {
        receipt.accessibility.web_only_exclusions.forEach((exclusion, index) => {
          const label = `receipt accessibility web_only_exclusions[${index}]`;
          if (assertExactObject(exclusion, label, EXCLUSION_REQUIRED_KEYS, [], errors)) {
            assert(
              typeof exclusion.attribute === "string",
              `${label} attribute must be a string`,
              errors,
            );
            assert(
              typeof exclusion.reason === "string",
              `${label} reason must be a string`,
              errors,
            );
          }
        });
      }
      assertArray(receipt.accessibility.diff, "receipt accessibility diff", errors);
    }
  }
  return errors;
}

export function assertManifestShape(value: unknown): asserts value is NucleusManifest {
  const shapeErrors = manifestShapeErrors(value);
  if (shapeErrors.length > 0) {
    throw new Error(shapeErrors.join("\n"));
  }
}

export function assertReceiptShape(value: unknown): asserts value is AnyNucleusReceipt {
  const shapeErrors = receiptShapeErrors(value);
  if (shapeErrors.length > 0) {
    throw new Error(shapeErrors.join("\n"));
  }
}

export function assertReceiptStringArray(
  value: unknown,
  label: string,
  errors: Array<string>,
): void {
  assert(
    Array.isArray(value) &&
      value.length > 0 &&
      value.every((item) => typeof item === "string" && item.length > 0),
    `${label} must be a non-empty string array`,
    errors,
  );
}

const V1_RECEIPT_REQUIRED_KEYS = [
  "schema",
  "component",
  "scenario_id",
  "proof_level",
  "outcome",
  "lab_bundle",
  "fixtures",
  "pairs",
  "finding_count",
];
const V1_BUNDLE_REQUIRED_KEYS = [
  "dir",
  "directory_sha256",
  "summary_sha256",
  "lab_merge_commit",
  "lab_closeout_commit",
  "run_id",
  "validator_version",
  "poodle_pin",
];
const V1_PAIR_REQUIRED_KEYS = ["fixture", "pair", "ok", "channels"];
const V1_CHANNEL_REQUIRED_KEYS = ["status", "findings"];
const V1_FINDING_REQUIRED_KEYS = ["channel", "subject", "detail"];
const V1_METRICS_REQUIRED_KEYS = ["differingPixels", "totalPixels", "ratio"];

export function assertV1Metrics(
  value: unknown,
  label: string,
  required: boolean,
  errors: Array<string>,
): void {
  if (value === undefined) {
    assert(required === false, `${label} metrics is missing`, errors);
    return;
  }
  if (!assertExactObject(value, `${label} metrics`, V1_METRICS_REQUIRED_KEYS, [], errors)) {
    return;
  }
  assert(
    typeof value.differingPixels === "number" &&
      Number.isInteger(value.differingPixels) &&
      value.differingPixels >= 0,
    `${label} metrics differingPixels must be a non-negative integer`,
    errors,
  );
  assert(
    typeof value.totalPixels === "number" &&
      Number.isInteger(value.totalPixels) &&
      value.totalPixels > 0,
    `${label} metrics totalPixels must be a positive integer`,
    errors,
  );
  assert(
    typeof value.ratio === "number" && value.ratio >= 0 && value.ratio <= 1,
    `${label} metrics ratio must be between 0 and 1`,
    errors,
  );
}

function assertExactJsonKeys(
  value: JsonObject,
  label: string,
  required: ReadonlyArray<string>,
  optional: ReadonlyArray<string>,
  errors: Array<string>,
): boolean {
  const allowed = new Set([...required, ...optional]);
  let ok = true;
  for (const key of required) {
    if (!Object.hasOwn(value, key)) {
      errors.push(`${label} is missing required property ${key}`);
      ok = false;
    }
  }
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      errors.push(`${label} has unexpected property ${key}`);
      ok = false;
    }
  }
  return ok;
}

function v1ReceiptShapeErrors(receipt: JsonObject): Array<string> {
  const errors: Array<string> = [];
  if (Object.hasOwn(receipt, "production_path_observation") || Object.hasOwn(receipt, "runtime")) {
    errors.push(
      "a mounted M1/A1 body is not a visual receipt; V1 proof level requires the Lab visual block",
    );
  }
  if (!assertExactJsonKeys(receipt, "receipt", V1_RECEIPT_REQUIRED_KEYS, [], errors)) {
    return errors;
  }
  if (
    assertExactObject(receipt.lab_bundle, "receipt lab_bundle", V1_BUNDLE_REQUIRED_KEYS, [], errors)
  ) {
    const bundle = receipt.lab_bundle;
    for (const key of V1_BUNDLE_REQUIRED_KEYS) {
      assert(
        typeof bundle[key] === "string" && bundle[key].length > 0,
        `receipt lab_bundle ${key} must be a non-empty string`,
        errors,
      );
    }
  }
  if (
    !assertArray(receipt.fixtures, "receipt fixtures", errors) ||
    receipt.fixtures.length !== 2 ||
    !receipt.fixtures.every((fixture) => typeof fixture === "string" && fixture.length > 0)
  ) {
    errors.push("receipt fixtures must be exactly two cohort fixture ids");
  }
  if (assertArray(receipt.pairs, "receipt pairs", errors)) {
    if (receipt.pairs.length !== 4) {
      errors.push("receipt pairs must be exactly four pair verdicts");
    }
    receipt.pairs.forEach((pair, index) => {
      const label = `receipt pairs[${index}]`;
      if (!assertExactObject(pair, label, V1_PAIR_REQUIRED_KEYS, [], errors)) {
        return;
      }
      assert(
        typeof pair.fixture === "string" && pair.fixture.length > 0,
        `${label} fixture must be a non-empty string`,
        errors,
      );
      assert(
        pair.pair === "svelte-react" || pair.pair === "svelte-gpui",
        `${label} pair must be svelte-react or svelte-gpui`,
        errors,
      );
      assert(typeof pair.ok === "boolean", `${label} ok must be a boolean`, errors);
      if (!isJsonObject(pair.channels)) {
        errors.push(`${label} channels must be an object`);
        return;
      }
      for (const channel of NUCLEUS_V1_CHANNELS) {
        const verdict = pair.channels[channel];
        const channelLabel = `${label} channels ${channel}`;
        if (
          !assertExactObject(verdict, channelLabel, V1_CHANNEL_REQUIRED_KEYS, ["metrics"], errors)
        ) {
          continue;
        }
        assert(
          verdict.status === "pass" || verdict.status === "fail",
          `${channelLabel} status must be pass or fail`,
          errors,
        );
        assertV1Metrics(verdict.metrics, channelLabel, channel === "pixels", errors);
        if (assertArray(verdict.findings, `${channelLabel} findings`, errors)) {
          verdict.findings.forEach((finding, findingIndex) => {
            if (
              !assertExactObject(
                finding,
                `${channelLabel} findings[${findingIndex}]`,
                V1_FINDING_REQUIRED_KEYS,
                [],
                errors,
              )
            ) {
              return;
            }
            for (const key of V1_FINDING_REQUIRED_KEYS) {
              const fieldValue = finding[key];
              assert(
                typeof fieldValue === "string" && fieldValue.length > 0,
                `${channelLabel} findings[${findingIndex}] ${key} must be a non-empty string`,
                errors,
              );
            }
          });
        }
      }
      const channelKeys = Object.keys(pair.channels);
      assert(
        channelKeys.length === NUCLEUS_V1_CHANNELS.length &&
          NUCLEUS_V1_CHANNELS.every((channel) => channelKeys.includes(channel)),
        `${label} channels must be exactly dimensions, geometry, roles, and pixels`,
        errors,
      );
    });
  }
  assert(
    typeof receipt.finding_count === "number" &&
      Number.isInteger(receipt.finding_count) &&
      receipt.finding_count >= 0,
    "receipt finding_count must be a non-negative integer",
    errors,
  );
  return errors;
}
