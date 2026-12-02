import { existsSync, lstatSync, readdirSync } from "node:fs";
import path from "node:path";
import { sourceCommitIsValid } from "./evidence/git";
import {
  assertManifestShape,
  assertReceiptShape,
  assertReceiptStringArray,
  NUCLEUS_COMMAND,
  NUCLEUS_MANIFEST_PATH,
  NUCLEUS_RECEIPT_DIR,
  NUCLEUS_RECEIPT_SCHEMA,
  NUCLEUS_RUNTIME,
} from "./evidence/nucleus-schema";
import type {
  AnyNucleusReceipt,
  NucleusManifest,
  NucleusProofLevel,
  NucleusReceipt,
  NucleusReceiptRow,
} from "./evidence/nucleus-schema";
import { readValidatedV1Bundle, validateV1Receipt } from "./evidence/nucleus-v1-bundle";
import type { LoadedV1Bundle } from "./evidence/nucleus-v1-bundle";
import { readJson, ROOT } from "./evidence/repository";
import { assert, isJsonObject } from "./evidence/schema";

/** @public */
export {
  NUCLEUS_MANIFEST_PATH,
  NUCLEUS_SCHEMA_PATH,
  NUCLEUS_RECEIPT_DIR,
  NUCLEUS_RECEIPT_SCHEMA,
  NUCLEUS_RUNTIME,
  NUCLEUS_COMMAND,
  NUCLEUS_V1_BUNDLE_DIR,
  NUCLEUS_V1_BUNDLE_SCHEMA,
  NUCLEUS_V1_RUN_ID,
  NUCLEUS_V1_VALIDATOR_VERSION,
  NUCLEUS_V1_DIRECTORY_SHA256,
  NUCLEUS_V1_SUMMARY_SHA256,
  NUCLEUS_V1_REPORT_SHA256,
  NUCLEUS_V1_LAB_MERGE_COMMIT,
  NUCLEUS_V1_LAB_CLOSEOUT_COMMIT,
  NUCLEUS_V1_POODLE_PIN,
  NUCLEUS_V1_SUMMARY_FILE,
  NUCLEUS_V1_REPORT_FILE,
  NUCLEUS_V1_STATES,
  NUCLEUS_V1_PAIRS,
  NUCLEUS_V1_CHANNELS,
  NUCLEUS_V1_RUNTIMES,
} from "./evidence/nucleus-schema";
/** @public */
export type {
  NucleusEntry,
  NucleusResolution,
  NucleusArtifact,
  NucleusManifest,
  NucleusProofLevel,
  NucleusAccessibilityBlock,
  NucleusReceipt,
  NucleusReceiptRow,
  NucleusVisualFinding,
  NucleusVisualChannelVerdict,
  NucleusVisualPairVerdict,
  NucleusVisualBundle,
  NucleusV1Receipt,
  AnyNucleusReceipt,
} from "./evidence/nucleus-schema";

/** @public */
export {
  nucleusV1ScenarioMap,
  validateV1BundleDocument,
  v1DirectoryHash,
  deriveV1Receipts,
} from "./evidence/nucleus-v1-bundle";
/** @public */
export type {
  V1ScenarioMap,
  ValidatedV1Bundle,
  V1DirectoryHash,
  LoadedV1Bundle,
} from "./evidence/nucleus-v1-bundle";

export function loadNucleusManifest(root = ROOT): NucleusManifest {
  return readJson(root, NUCLEUS_MANIFEST_PATH, (manifest) => {
    validateNucleusManifest(manifest, root);
    return manifest;
  });
}

export function validateNucleusManifest(
  manifest: unknown,
  root = ROOT,
): asserts manifest is NucleusManifest {
  assertManifestShape(manifest);
  const errors: Array<string> = [];
  assert(
    manifest.$schema === "./nucleus-parity-manifest.schema.json",
    "manifest $schema is not the manifest schema",
    errors,
  );
  assert(
    manifest.schema === "poodle.g16.062-nucleus-parity-manifest.v1",
    "manifest schema is not current",
    errors,
  );
  assert(manifest.program === "g16.062", "manifest program is not g16.062", errors);
  assert(
    manifest.rendered_component_count === 29,
    `manifest rendered denominator is ${manifest.rendered_component_count}, expected 29`,
    errors,
  );
  assert(manifest.prerequisites.length === 1, "manifest must contain one prerequisite", errors);
  const prerequisite = manifest.prerequisites[0];
  assert(
    prerequisite?.name === "IconProvider",
    "IconProvider must be the separate prerequisite",
    errors,
  );
  assert(
    prerequisite?.rendered === false,
    "IconProvider must not be a rendered denominator row",
    errors,
  );
  assert(
    manifest.components.length === 29,
    `manifest has ${manifest.components.length} rendered rows, expected 29`,
    errors,
  );

  const entries = [...manifest.prerequisites, ...manifest.components];
  const ids = entries.map((entry) => entry.id);
  const names = entries.map((entry) => entry.name);
  const scenarios = entries.map((entry) => entry.scenario_id);
  assert(new Set(ids).size === ids.length, "manifest entry ids must be unique", errors);
  assert(new Set(names).size === names.length, "manifest entry names must be unique", errors);
  assert(
    new Set(scenarios).size === scenarios.length,
    "manifest scenario ids must be unique",
    errors,
  );
  const knownIds = new Set(ids);
  for (const entry of entries) {
    assert(/^[a-z0-9-]+$/.test(entry.id), `invalid manifest id ${entry.id}`, errors);
    assert(
      entry.expected_selector === NUCLEUS_COMMAND,
      `${entry.name} expected selector is not ${NUCLEUS_COMMAND}`,
      errors,
    );
    assert(
      entry.expected_test === null || /^[a-z0-9_]+$/.test(entry.expected_test),
      `${entry.name} expected test is not a Rust test name`,
      errors,
    );
    for (const dependency of entry.direct_dependencies) {
      assert(
        knownIds.has(dependency),
        `${entry.name} has unmanifested dependency ${dependency}`,
        errors,
      );
      assert(dependency !== entry.id, `${entry.name} depends on itself`, errors);
    }
  }

  assert(
    sourceCommitIsValid(manifest.resolution.source_commit),
    "manifest source_commit must be a 40-character lowercase commit",
    errors,
  );
  assert(
    manifest.resolution.lockfile === "packages/gpui/preview/Cargo.lock",
    "manifest lockfile must be the GPUI preview lockfile",
    errors,
  );
  assert(
    typeof manifest.resolution.lockfile_sha256 === "string" &&
      /^[0-9a-f]{64}$/.test(manifest.resolution.lockfile_sha256),
    "manifest lockfile_sha256 must be 64 lowercase hex characters",
    errors,
  );
  assert(
    Array.isArray(manifest.resolution.lock_resolution) &&
      manifest.resolution.lock_resolution.length > 0,
    "manifest lock_resolution must be a non-empty array",
    errors,
  );

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
}

function repositoryRelativeArtifactPath(root: string, artifactPath: unknown): string | undefined {
  if (
    typeof artifactPath !== "string" ||
    artifactPath.length === 0 ||
    path.isAbsolute(artifactPath) ||
    /^[A-Za-z]:/.test(artifactPath) ||
    artifactPath.includes("\\") ||
    artifactPath.includes("\0") ||
    artifactPath
      .split("/")
      .some((segment) => segment.length === 0 || segment === "." || segment === "..")
  ) {
    return undefined;
  }
  const repositoryRoot = path.resolve(root);
  const resolved = path.resolve(repositoryRoot, artifactPath);
  const relativeToRoot = path.relative(repositoryRoot, resolved);
  if (
    relativeToRoot === ".." ||
    relativeToRoot.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeToRoot)
  ) {
    return undefined;
  }
  return resolved;
}

/// Frozen-record artifact check: the entry is well-formed and names an
/// existing repository file. Content hashes are never re-verified against
/// live bytes: the record pins what was archived, and a live file change
/// must not touch receipt validation.
function validateArtifact(
  artifact: unknown,
  index: number,
  root: string,
  errors: Array<string>,
): void {
  const label = `receipt artifact_paths[${index}]`;
  if (!isJsonObject(artifact)) {
    return;
  }
  const artifactPath = artifact.path;
  const hash = artifact.sha256;
  const filePath = repositoryRelativeArtifactPath(root, artifactPath);
  assert(filePath !== undefined, `${label} path must be repository-relative`, errors);
  assert(
    typeof hash === "string" && /^[0-9a-f]{64}$/.test(hash),
    `${label} SHA-256 must be 64 lowercase hex characters`,
    errors,
  );
  if (filePath === undefined || typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash)) {
    return;
  }
  assert(existsSync(filePath), `${label} path does not exist: ${artifactPath}`, errors);
  if (!existsSync(filePath)) {
    return;
  }
  try {
    const file = lstatSync(filePath);
    assert(file.isFile(), `${label} path is not a regular file: ${artifactPath}`, errors);
  } catch {
    errors.push(`${label} path cannot be read: ${artifactPath}`);
  }
}

export function validateNucleusReceipt(
  receipt: unknown,
  manifest = loadNucleusManifest(),
  root = ROOT,
): asserts receipt is AnyNucleusReceipt {
  assertReceiptShape(receipt);
  const errors: Array<string> = [];
  const entry = [...manifest.prerequisites, ...manifest.components].find(
    (candidate) => candidate.name === receipt.component,
  );
  assert(receipt.schema === NUCLEUS_RECEIPT_SCHEMA, "receipt schema is not current", errors);
  assert(
    entry !== undefined && entry.rendered !== false,
    `receipt component is not a rendered manifest entry: ${receipt.component}`,
    errors,
  );
  if (entry !== undefined) {
    assert(
      receipt.scenario_id === entry.scenario_id,
      `${receipt.component} receipt scenario does not match the manifest`,
      errors,
    );
  }
  assert(
    receipt.proof_level === "M1" || receipt.proof_level === "A1" || receipt.proof_level === "V1",
    "receipt proof level must be M1, A1, or V1",
    errors,
  );
  if (receipt.proof_level === "V1") {
    validateV1Receipt(receipt, manifest, root, errors);
    if (errors.length > 0) {
      throw new Error(errors.join("\n"));
    }
    return;
  }
  if (receipt.proof_level === "M1") {
    assert(
      receipt.accessibility === undefined,
      "an M1 receipt carries no accessibility block",
      errors,
    );
  } else if (receipt.proof_level === "A1") {
    assert(
      receipt.accessibility !== undefined,
      "an A1 receipt requires an accessibility block",
      errors,
    );
    if (receipt.accessibility !== undefined) {
      validateAccessibilityBlock(receipt, root, errors);
    }
  }
  assert(receipt.runtime === NUCLEUS_RUNTIME, `receipt runtime must be ${NUCLEUS_RUNTIME}`, errors);
  assert(receipt.command === NUCLEUS_COMMAND, `receipt command must be ${NUCLEUS_COMMAND}`, errors);
  assert(
    receipt.package === manifest.resolution.package,
    "receipt package does not match manifest resolution",
    errors,
  );
  assert(
    receipt.package_version === manifest.resolution.version,
    "receipt package version does not match manifest resolution",
    errors,
  );
  assert(
    receipt.source_commit === manifest.resolution.source_commit,
    "receipt source commit does not match manifest resolution",
    errors,
  );
  assert(
    receipt.lockfile === manifest.resolution.lockfile,
    "receipt lockfile does not match manifest resolution",
    errors,
  );
  assert(
    receipt.lockfile_sha256 === manifest.resolution.lockfile_sha256,
    "receipt lockfile SHA-256 does not match manifest resolution",
    errors,
  );
  assert(
    JSON.stringify(receipt.lock_resolution) === JSON.stringify(manifest.resolution.lock_resolution),
    "receipt lock resolution does not match manifest resolution",
    errors,
  );
  assert(
    receipt.distribution === manifest.resolution.distribution,
    "receipt distribution does not match manifest resolution",
    errors,
  );
  const observation = receipt.production_path_observation;
  assert(observation?.observed === true, "receipt lacks an observed production-path mount", errors);
  assert(observation?.mount === "HeadlessDriver", "receipt mount is not HeadlessDriver", errors);
  assert(
    observation?.render_path === "poodle_render -> poodle_gpui_node_backend::to_gpui",
    "receipt render path is not the production path",
    errors,
  );
  assert(
    observation?.input_dispatch === "gpui-test-platform-dispatch",
    "receipt input was not dispatched through the GPUI test platform",
    errors,
  );
  assertReceiptStringArray(receipt.actions, "receipt actions", errors);
  assertReceiptStringArray(receipt.assertions, "receipt assertions", errors);
  assert(receipt.outcome === "passed", "receipt outcome is not passed", errors);
  for (const [index, artifact] of receipt.artifact_paths.entries()) {
    validateArtifact(artifact, index, root, errors);
  }
  assert(
    sourceCommitIsValid(receipt.source_commit),
    "receipt source_commit must be a 40-character lowercase commit",
    errors,
  );
  const encoded = JSON.stringify(receipt);
  assert(
    !encoded.includes("/Users/") &&
      !encoded.includes("/private/") &&
      !encoded.includes("timestamp"),
    "receipt contains a machine path or timestamp",
    errors,
  );
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
}

/// g16.111: the accessibility block is validated as a frozen record only:
/// path shapes, internal hash listing consistency, and hash formats. It is
/// never re-checked against live scenario or snapshot files, the lockfile,
/// or source ancestry: Nucleus receipts are frozen history, and a live
/// snapshot change must not touch them. Live GPUI-vs-Svelte comparison still
/// runs on every test execution through the A1 suites.
function validateAccessibilityBlock(
  receipt: NucleusReceipt,
  root: string,
  errors: Array<string>,
): void {
  const block = receipt.accessibility;
  if (block === undefined) {
    return;
  }
  const row = block.scenario_path.match(/^test\/nucleus-a11y\/scenarios\/([a-z0-9-]+)\.json$/)?.[1];
  assert(
    row !== undefined,
    `receipt accessibility scenario_path is not a shared scenario file: ${block.scenario_path}`,
    errors,
  );
  if (row === undefined) {
    return;
  }
  assert(
    block.gpui_snapshot_path === `test/nucleus-a11y/snapshots/${row}.gpui.json`,
    "receipt accessibility gpui_snapshot_path does not belong to the scenario row",
    errors,
  );
  assert(
    block.svelte_snapshot_path === `test/nucleus-a11y/snapshots/${row}.svelte.json`,
    "receipt accessibility svelte_snapshot_path does not belong to the scenario row",
    errors,
  );
  for (const [label, value] of [
    ["receipt accessibility scenario SHA-256", block.scenario_sha256],
    ["receipt accessibility gpui snapshot SHA-256", block.gpui_snapshot_sha256],
    ["receipt accessibility svelte snapshot SHA-256", block.svelte_snapshot_sha256],
  ] as const) {
    assert(/^[0-9a-f]{64}$/.test(value), `${label} is not a SHA-256 hex digest`, errors);
  }

  for (const [label, relativePath, expectedHash] of [
    ["receipt accessibility gpui snapshot", block.gpui_snapshot_path, block.gpui_snapshot_sha256],
    [
      "receipt accessibility svelte snapshot",
      block.svelte_snapshot_path,
      block.svelte_snapshot_sha256,
    ],
  ] as const) {
    assert(
      receipt.artifact_paths.some(
        (artifact) => artifact.path === relativePath && artifact.sha256 === expectedHash,
      ),
      `${label} is not listed in artifact_paths with the same SHA-256`,
      errors,
    );
  }
  assert(block.diff.length === 0, "receipt accessibility diff is not empty", errors);
}

export function receiptFileStem(receipt: {
  component: string;
  scenario_id: string;
  proof_level: NucleusProofLevel;
}): string {
  const stem = `${receipt.component.toLowerCase().replaceAll(" ", "-")}--${receipt.scenario_id.replaceAll(".", "-")}`;
  if (receipt.proof_level === "A1") {
    return `${stem}--a1`;
  }
  if (receipt.proof_level === "V1") {
    return `${stem}--v1`;
  }
  return stem;
}

function canonicalReceiptFiles(root: string): Array<string> {
  const directory = path.join(root, NUCLEUS_RECEIPT_DIR);
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .sort();
}

export function loadValidatedNucleusReceipts(
  root = ROOT,
): Array<{ path: string; receipt: AnyNucleusReceipt }> {
  const manifest = loadNucleusManifest(root);
  const receipts: Array<{ path: string; receipt: AnyNucleusReceipt }> = [];
  const errors: Array<string> = [];
  const seenComponents = new Set<string>();
  for (const file of canonicalReceiptFiles(root)) {
    const relativePath = `${NUCLEUS_RECEIPT_DIR}/${file}`;
    try {
      const receipt = readJson(root, relativePath, (value) => {
        validateNucleusReceipt(value, manifest, root);
        return value;
      });
      const key = `${receipt.component}/${receipt.proof_level}`;
      if (seenComponents.has(key)) {
        throw new Error(`duplicate ${receipt.proof_level} receipt component ${receipt.component}`);
      }
      seenComponents.add(key);
      if (file !== `${receiptFileStem(receipt)}.json`) {
        throw new Error(`receipt file name must be ${receiptFileStem(receipt)}.json`);
      }
      receipts.push({ path: relativePath, receipt });
    } catch (error) {
      errors.push(`${relativePath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  return receipts;
}

export function deriveNucleusReceiptRows(root = ROOT): Array<NucleusReceiptRow> {
  const manifest = loadNucleusManifest(root);
  const validated = loadValidatedNucleusReceipts(root);
  const m1 = new Map(
    validated
      .filter((item) => item.receipt.proof_level === "M1")
      .map((item) => [item.receipt.component, item]),
  );
  const a1 = new Map(
    validated
      .filter((item) => item.receipt.proof_level === "A1")
      .map((item) => [item.receipt.component, item]),
  );
  const v1 = new Map(
    validated
      .filter((item) => item.receipt.proof_level === "V1")
      .map((item) => [item.receipt.component, item]),
  );
  return manifest.components.map((entry) => {
    const row: NucleusReceiptRow = { entry };
    const mounted = m1.get(entry.name);
    if (mounted !== undefined && mounted.receipt.proof_level !== "V1") {
      row.receiptPath = mounted.path;
      row.receipt = mounted.receipt;
    }
    const accessible = a1.get(entry.name);
    if (accessible !== undefined && accessible.receipt.proof_level !== "V1") {
      row.a1ReceiptPath = accessible.path;
      row.a1Receipt = accessible.receipt;
    }
    const visual = v1.get(entry.name);
    if (visual !== undefined && visual.receipt.proof_level === "V1") {
      row.v1ReceiptPath = visual.path;
      row.v1Receipt = visual.receipt;
    }
    return row;
  });
}

export function loadValidatedV1Bundle(
  root = ROOT,
  manifest = loadNucleusManifest(root),
): LoadedV1Bundle {
  return readValidatedV1Bundle(root, manifest);
}

function v1Main(): void {
  throw new Error("Nucleus V1 receipts are frozen history and must not be rewritten");
}

if (import.meta.main) {
  v1Main();
}
