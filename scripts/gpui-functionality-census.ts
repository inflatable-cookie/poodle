import fs from "node:fs";
import path from "node:path";
import {
  PORTABLE_ROUTE_COUNT,
  PUBLIC_COMPONENT_COUNT,
  ROSTER_NATIVE_DEFERRED_NAMES,
  ROSTER_WEB_ONLY_NAMES,
} from "./component-denominator";
import {
  CENSUS_AXES,
  ADMITTED_VIA,
  CENSUS_JSON_PATH,
  CENSUS_MD_PATH,
  CENSUS_SCHEMA,
  CROSS_RUNTIME_REPORT,
  GPUI_LOCKFILE,
  GROUPS_PATH,
  MANIFEST_PATH,
  MANIFEST_SCHEMA,
  NATIVE_SELECTOR,
  RECEIPT_DIR,
  RECEIPT_SCHEMA,
} from "./evidence/census-schema";
import type { CensusAxis, CensusDoc } from "./evidence/census-schema";
import { validateCapabilityManifest, validateManifestRefs } from "./evidence/census-manifest";
import { generateCensus } from "./evidence/census-generation";
import { censusMarkdown } from "./evidence/census-markdown";
import {
  executionBodyHashMatches,
  loadExecutionRecord,
  loadPreviewPackageVersion,
  namedRegressionCommand,
  recordExpectedTestExecution,
  recordSelectorResult,
  validateReceiptPackageVersion,
  validateRecordedIdentity,
} from "./evidence/census-execution";
import { sourceCommitIsValid, sourceTextAtCommit } from "./evidence/git";
import { HEADLESS_TEST_FILE } from "./evidence/mounted-tests";
import { read, ROOT, writeFile } from "./evidence/repository";
import { admitTestAxes, extractTestBody, testIsIgnored } from "./evidence/rust-source";
import { isJsonObject } from "./evidence/schema";

/** @public */
export {
  GPUI_PREVIEW_CARGO_MANIFEST,
  PREVIEW_PACKAGE,
  CENSUS_DIR,
  MANIFEST_PATH,
  RECEIPT_DIR,
  CENSUS_JSON_PATH,
  CENSUS_MD_PATH,
  GROUPS_PATH,
  EXECUTION_RECORD_PATH,
  CROSS_RUNTIME_REPORT,
  NATIVE_ACCESSIBILITY_PROOF_PATH,
  CENSUS_SCHEMA,
  RECEIPT_SCHEMA,
  EXECUTION_SCHEMA,
  MANIFEST_SCHEMA,
  CENSUS_AXES,
  ADMITTED_VIA,
  PLATFORM_LANGUAGE,
} from "./evidence/census-schema";
/** @public */
export type {
  CensusAxis,
  AdmittedVia,
  ManifestNotApplicable,
  ManifestEntry,
  CensusAdmission,
  CensusHold,
  CensusRow,
  MissingGroup,
  CensusDoc,
  LivePlatformProofAttempt,
  ExecutionRecord,
} from "./evidence/census-schema";

/** @public */
export {
  deriveCapabilityManifest,
  validateCapabilityManifest,
  validateManifestRefs,
} from "./evidence/census-manifest";

/** @public */
export {
  parsePreviewPackageVersion,
  loadPreviewPackageVersion,
  validateReceiptPackageVersion,
  loadExecutionRecord,
  validateExecutionRecord,
  recordExpectedTestExecution,
  recordSelectorResult,
} from "./evidence/census-execution";

/** @public */
export {
  AXIS_TEST_SIGNALS,
  extractTestBody,
  testIsIgnored,
  testBodySha256,
  rendererImportNames,
  nodeCompatImportNames,
  rendererHelperNames,
  mountHelperNames,
  productionMount,
  matchedText,
  observedDriver,
  observedRenderer,
  admitTestAxes,
} from "./evidence/rust-source";
/** @public */
export type { TestAxisAdmission } from "./evidence/rust-source";

/** @public */
export {
  WITHHELD_AXES,
  admitReceiptTextAxes,
  deriveLiveA2Clearances,
  expectedTestReceiptContent,
  generateCensus,
  receiptFileName,
} from "./evidence/census-generation";
/** @public */
export type { ExpectedTestReceiptInput, GeneratedCensus } from "./evidence/census-generation";
/** @public */
export { censusMarkdown } from "./evidence/census-markdown";
/** @public */
export { sha256Hex } from "./evidence/repository";

/// Language that presents construction (or any partial evidence) as whole-catalogue
/// functional completion. Forbidden in every generated census claim.
const OVERCLAIM_LANGUAGE = [
  /fully functional/i,
  /all \d+ [a-z ]*(proven|proved|complete|passing|pass)\b/i,
  /construction (proves|proving|means|confirms) [a-z ]*functional/i,
  /\b\d+\/\d+\b[^.\n]*functional(?! completion)/i,
];

export function validateCensusDoc(doc: CensusDoc): void {
  if (doc.schema !== CENSUS_SCHEMA) {
    throw new Error(`Census schema is ${doc.schema}.`);
  }
  if (doc.task !== "g18.001") {
    throw new Error(`Census task is ${doc.task}.`);
  }
  if (!sourceCommitIsValid(doc.source_commit)) {
    throw new Error("Census needs a 40-hex source commit.");
  }
  if ([...doc.axes].sort().join(",") !== [...CENSUS_AXES].sort().join(",")) {
    throw new Error("Census must use exactly the closed capability axes.");
  }
  if (
    doc.denominator.public !== PUBLIC_COMPONENT_COUNT ||
    doc.denominator.portable !== PORTABLE_ROUTE_COUNT
  ) {
    throw new Error(
      `Census denominator must stay ${PUBLIC_COMPONENT_COUNT} public / ${PORTABLE_ROUTE_COUNT} portable, found ${doc.denominator.public}/${doc.denominator.portable}.`,
    );
  }
  if (
    doc.denominator.notApplicable.length !== ROSTER_WEB_ONLY_NAMES.length ||
    !ROSTER_WEB_ONLY_NAMES.every((name) => doc.denominator.notApplicable.includes(name))
  ) {
    throw new Error(
      `${ROSTER_WEB_ONLY_NAMES.join(", ")} must be the single contract-approved non-portable row.`,
    );
  }
  const seen = new Set<string>();
  for (const row of doc.rows) {
    if (seen.has(row.component)) {
      throw new Error(`Census duplicates ${row.component}.`);
    }
    seen.add(row.component);
    if (row.portable) {
      const combined = [...row.admitted.map((item) => item.axis), ...row.missing];
      if (
        combined.length !== row.required.length ||
        new Set(combined).size !== row.required.length ||
        !row.required.every((axis) => combined.includes(axis))
      ) {
        throw new Error(
          `Census row for ${row.component} must partition its required axes into admitted plus missing.`,
        );
      }
      for (const item of row.admitted) {
        if (!ADMITTED_VIA.includes(item.via)) {
          throw new Error(`Census admission via ${item.via} is not closed.`);
        }
      }
      for (const hold of row.holds) {
        if (hold.axis !== "accessibility" || hold.kind !== "A2-platform-hold") {
          throw new Error(
            `Census holds stay narrow: accessibility only, A2 platform hold only (${row.component}).`,
          );
        }
        if (hold.ref !== "docs/contracts/003-native-accessibility.md") {
          throw new Error(
            `Census holds must cite the native accessibility contract (${row.component}).`,
          );
        }
      }
    } else {
      const expectedSubstrate = ROSTER_NATIVE_DEFERRED_NAMES.includes(row.component)
        ? "native-deferred"
        : ROSTER_WEB_ONLY_NAMES.includes(row.component)
          ? "web-only"
          : null;
      if (expectedSubstrate === null || row.substrate !== expectedSubstrate) {
        throw new Error(
          `Non-portable row ${row.component} has an unexpected native status or substrate.`,
        );
      }
      if (
        row.required.length > 0 ||
        row.admitted.length > 0 ||
        row.missing.length > 0 ||
        row.holds.length > 0
      ) {
        throw new Error(
          `Non-portable row ${row.component} must not claim native capability evidence.`,
        );
      }
    }
  }
  for (const name of ROSTER_NATIVE_DEFERRED_NAMES) {
    const row = doc.rows.find((candidate) => candidate.component === name);
    if (row === undefined || row.portable || row.substrate !== "native-deferred") {
      throw new Error(`Census rows must include native-deferred public component ${name}.`);
    }
  }
  validateCapabilityManifest(doc.manifest);
  for (const claim of [
    doc.crossRuntime.constructionClaim,
    doc.crossRuntime.mountedScope,
    doc.crossRuntime.note,
  ]) {
    for (const pattern of OVERCLAIM_LANGUAGE) {
      if (pattern.test(claim)) {
        throw new Error(`Census cross-runtime summary overclaims: ${claim}`);
      }
    }
  }
  if (
    !doc.crossRuntime.mountedScope.includes("bounded") ||
    !doc.crossRuntime.mountedScope.includes("not a roster-wide behaviour pass")
  ) {
    throw new Error("Census mounted scope must stay bounded and refuse roster-wide promotion.");
  }
  if (doc.rows.length !== doc.denominator.public) {
    throw new Error(
      `Census must carry exactly ${doc.denominator.public} rows, found ${doc.rows.length}.`,
    );
  }
  const holdCount = doc.rows.reduce((count, row) => count + row.holds.length, 0);
  if (doc.summary.holdCount !== holdCount) {
    throw new Error(
      `Census A2 hold count is ${doc.summary.holdCount}, but its rows carry ${holdCount}.`,
    );
  }
}

export type CensusWriteStats = { rows: number; admitted: number; receipts: number };

export function writeCensusArtifacts(root = ROOT): CensusWriteStats {
  const { doc, receipts } = generateCensus(root);
  validateCensusDoc(doc);
  writeFile(
    root,
    MANIFEST_PATH,
    `${JSON.stringify({ schema: MANIFEST_SCHEMA, task: "g18.001", entries: doc.manifest }, null, 2)}\n`,
  );
  const existing = fs.existsSync(path.join(root, RECEIPT_DIR))
    ? fs.readdirSync(path.join(root, RECEIPT_DIR))
    : [];
  for (const file of existing) {
    if (!receipts.some((receipt) => receipt.file === `${RECEIPT_DIR}/${file}`)) {
      fs.rmSync(path.join(root, RECEIPT_DIR, file));
    }
  }
  for (const receipt of receipts) {
    writeFile(root, receipt.file, receipt.content);
  }
  writeFile(
    root,
    CENSUS_JSON_PATH,
    `${JSON.stringify({ ...doc, manifest: undefined }, null, 2)}\n`,
  );
  writeFile(root, CENSUS_MD_PATH, censusMarkdown(doc));
  writeFile(
    root,
    GROUPS_PATH,
    `${JSON.stringify({ schema: "poodle.g18-missing-capability-groups.v1", task: "g18.001", groups: doc.groups }, null, 2)}\n`,
  );
  return { rows: doc.rows.length, admitted: doc.summary.admittedRows, receipts: receipts.length };
}

function isCensusAxis(value: unknown): value is CensusAxis {
  return typeof value === "string" && (CENSUS_AXES as ReadonlyArray<string>).includes(value);
}

function validateReceiptFile(
  content: string,
  root: string,
  baselineSource: string | undefined,
): void {
  const raw: unknown = JSON.parse(content);
  if (!isJsonObject(raw)) {
    throw new Error("Mounted receipt must be a JSON object.");
  }
  const fields = new Map<string, unknown>(Object.entries(raw));
  const schema = fields.get("schema");
  const component = fields.get("component");
  const test = fields.get("test");
  const selector = fields.get("selector");
  const contractClaims = fields.get("contract_claims");
  const packageVersion = fields.get("package_version");
  const sourceCommit = fields.get("source_commit");
  const lockfileSha256 = fields.get("lockfile_sha256");
  const execution = fields.get("execution");
  const observation = fields.get("production_path_observation");

  if (schema !== RECEIPT_SCHEMA) {
    throw new Error(`Mounted receipt schema is ${String(schema)}.`);
  }
  if (selector !== NATIVE_SELECTOR) {
    throw new Error(`Mounted receipt selector must be ${NATIVE_SELECTOR}.`);
  }
  if (typeof component !== "string" || typeof test !== "string") {
    throw new Error("Mounted receipt needs a component and test.");
  }
  if (!Array.isArray(contractClaims) || contractClaims.length === 0) {
    throw new Error(`Mounted receipt for ${component} names no contract claims.`);
  }
  const parsedClaims: Array<CensusAxis> = [];
  for (const rawAxis of contractClaims) {
    const axis: unknown = rawAxis;
    if (!isCensusAxis(axis)) {
      throw new Error(`Mounted receipt claims unknown axis ${String(axis)}.`);
    }
    parsedClaims.push(axis);
  }
  validateReceiptPackageVersion(packageVersion, loadPreviewPackageVersion(root), component);
  if (typeof sourceCommit !== "string" || !sourceCommitIsValid(sourceCommit)) {
    throw new Error("Mounted receipt needs a 40-hex source commit.");
  }
  const execCommand =
    typeof execution === "object" && execution !== null && "command" in execution
      ? execution.command
      : undefined;
  if (execCommand !== NATIVE_SELECTOR && execCommand !== namedRegressionCommand(test)) {
    throw new Error(`Mounted receipt for ${component} has no full or exact named Effigy selector.`);
  }
  validateRecordedIdentity(
    sourceCommit,
    typeof lockfileSha256 === "string" ? lockfileSha256 : "",
    GPUI_LOCKFILE,
    root,
    test,
  );
  const execOutcome =
    typeof execution === "object" && execution !== null && "outcome" in execution
      ? execution.outcome
      : undefined;
  if (execOutcome !== "passed") {
    throw new Error(`Mounted receipt for ${component} has no passing execution.`);
  }
  const body = extractTestBody(root, test);
  if (body === undefined) {
    throw new Error(`Mounted receipt test ${test} is stale.`);
  }
  if (testIsIgnored(root, test)) {
    throw new Error(`Mounted receipt test ${test} is ignored.`);
  }
  const admission = admitTestAxes(body, read(root, HEADLESS_TEST_FILE), test);
  if (!admission.production) {
    throw new Error(`Mounted receipt test ${test} bypasses the mounted backend.`);
  }
  const driver =
    typeof observation === "object" && observation !== null && "driver" in observation
      ? observation.driver
      : undefined;
  const renderer =
    typeof observation === "object" && observation !== null && "renderer" in observation
      ? observation.renderer
      : undefined;
  if (
    typeof driver !== "string" ||
    driver === "unknown" ||
    typeof renderer !== "string" ||
    renderer === "unknown"
  ) {
    throw new Error(`Mounted receipt for ${component} has no resolved production observation.`);
  }
  for (const axis of parsedClaims) {
    if (!admission.axes.includes(axis)) {
      throw new Error(
        `Mounted receipt for ${component} claims ${axis} its test body does not show.`,
      );
    }
  }
  const bodySha256 =
    typeof execution === "object" && execution !== null && "body_sha256" in execution
      ? execution.body_sha256
      : undefined;
  if (
    typeof bodySha256 !== "string" ||
    !executionBodyHashMatches(root, test, bodySha256, baselineSource)
  ) {
    throw new Error(`Mounted receipt test ${test} changed since its recorded execution.`);
  }
}

function validateCrossRuntimeReport(root: string): void {
  const raw: unknown = JSON.parse(read(root, CROSS_RUNTIME_REPORT));
  if (!isJsonObject(raw)) {
    throw new Error("Cross-runtime report must be a JSON object.");
  }
  const fields = new Map<string, unknown>(Object.entries(raw));
  if (fields.get("generation") !== "g16.001") {
    throw new Error("Cross-runtime report must keep targeting g16.001.");
  }
  const construction = fields.get("construction");
  const claim =
    typeof construction === "object" &&
    construction !== null &&
    "claim" in construction &&
    typeof construction.claim === "string"
      ? construction.claim
      : "";
  for (const pattern of OVERCLAIM_LANGUAGE) {
    if (pattern.test(claim)) {
      throw new Error(`Cross-runtime construction claim overclaims: ${claim}`);
    }
  }
  const mountedBehaviour = fields.get("mountedBehaviour");
  const scope =
    typeof mountedBehaviour === "object" &&
    mountedBehaviour !== null &&
    "scope" in mountedBehaviour &&
    typeof mountedBehaviour.scope === "string"
      ? mountedBehaviour.scope
      : "";
  if (!scope.includes("bounded") || !scope.includes("not a roster-wide behaviour pass")) {
    throw new Error(
      "Cross-runtime mounted scope must stay bounded and refuse roster-wide promotion.",
    );
  }
  if (!scope.includes("g18.001")) {
    throw new Error("Cross-runtime mounted scope must cite the g18.001 census.");
  }
  const testFile =
    typeof mountedBehaviour === "object" &&
    mountedBehaviour !== null &&
    "testFile" in mountedBehaviour &&
    typeof mountedBehaviour.testFile === "string"
      ? mountedBehaviour.testFile
      : "";
  if (!fs.existsSync(path.join(root, testFile))) {
    throw new Error("Cross-runtime mounted test file is missing.");
  }
  const source = read(root, testFile);
  const namedTests =
    typeof mountedBehaviour === "object" &&
    mountedBehaviour !== null &&
    "namedTests" in mountedBehaviour &&
    Array.isArray(mountedBehaviour.namedTests)
      ? mountedBehaviour.namedTests.filter((item): item is string => typeof item === "string")
      : [];
  for (const test of namedTests) {
    if (!source.includes(test)) {
      throw new Error(`Cross-runtime mounted regression is unresolved: ${test}.`);
    }
  }
}

/** Fail-closed check of every checked-in census artifact. Regenerates the
 * document in memory, validates it, and byte-compares the manifest, census,
 * and group files; re-validates each admitted receipt and the execution
 * record against the current tree. */
export function checkCensusArtifacts(root = ROOT): void {
  const { doc, receipts } = generateCensus(root);
  validateCensusDoc(doc);
  const expectedManifest = `${JSON.stringify({ schema: MANIFEST_SCHEMA, task: "g18.001", entries: doc.manifest }, null, 2)}\n`;
  const expectedJson = `${JSON.stringify({ ...doc, manifest: undefined }, null, 2)}\n`;
  const expectedMd = censusMarkdown(doc);
  const expectedGroups = `${JSON.stringify({ schema: "poodle.g18-missing-capability-groups.v1", task: "g18.001", groups: doc.groups }, null, 2)}\n`;
  const record = loadExecutionRecord(root);
  const baselineCommit = record.body_hash_baseline_commit ?? record.source_commit;
  const baselineSource = sourceTextAtCommit(root, HEADLESS_TEST_FILE, baselineCommit);
  const compare = (relativePath: string, expected: string): void => {
    const actual = read(root, relativePath);
    if (actual !== expected) {
      throw new Error(`Checked-in ${relativePath} disagrees with the generator; regenerate.`);
    }
  };
  compare(MANIFEST_PATH, expectedManifest);
  compare(CENSUS_JSON_PATH, expectedJson);
  compare(CENSUS_MD_PATH, expectedMd);
  compare(GROUPS_PATH, expectedGroups);
  const onDisk = fs.existsSync(path.join(root, RECEIPT_DIR))
    ? fs.readdirSync(path.join(root, RECEIPT_DIR)).sort()
    : [];
  const generated = receipts.map((receipt) => path.basename(receipt.file)).sort();
  if (onDisk.join("\n") !== generated.join("\n")) {
    throw new Error(`Checked-in ${RECEIPT_DIR} disagrees with the generator; regenerate.`);
  }
  for (const receipt of receipts) {
    const actual = read(root, receipt.file);
    // Validate the checked-in receipt first so a stale package version fails
    // with its own provenance message, not only a generic byte mismatch.
    validateReceiptFile(actual, root, baselineSource);
    if (actual !== receipt.content) {
      throw new Error(`Checked-in ${receipt.file} disagrees with the generator; regenerate.`);
    }
  }
  validateManifestRefs(doc.manifest, root);
  validateCrossRuntimeReport(root);
}

function main(): void {
  const args = process.argv.slice(2);
  if (args[0] === "--record-selector-result") {
    const [sourceCommit, selectorRunId, outcome, summary, ...failedTests] = args.slice(1);
    if (
      sourceCommit === undefined ||
      selectorRunId === undefined ||
      outcome === undefined ||
      summary === undefined
    ) {
      throw new Error(
        "Usage: gpui-functionality-census.ts --record-selector-result <source-commit> <run-id> <passed|failed|not-run> <summary> <failed-test>...",
      );
    }
    if (outcome !== "passed" && outcome !== "failed" && outcome !== "not-run") {
      throw new Error(`Unsupported full-selector outcome ${outcome}.`);
    }
    const record = recordSelectorResult(sourceCommit, selectorRunId, outcome, summary, failedTests);
    const stats = writeCensusArtifacts();
    checkCensusArtifacts();
    console.log(
      `gpui-functionality-census: recorded default selector ${record.selector_outcome} at ${record.source_commit}; ${stats.rows} rows, ${stats.admitted} admitted, ${stats.receipts} mounted receipts.`,
    );
    return;
  }
  if (args[0] === "--record-passed") {
    const [runId, ...testNames] = args.slice(1);
    if (runId === undefined) {
      throw new Error(
        "Usage: gpui-functionality-census.ts --record-passed <run-id> <expected-test>...",
      );
    }
    recordExpectedTestExecution(testNames, runId);
    const stats = writeCensusArtifacts();
    checkCensusArtifacts();
    console.log(
      `gpui-functionality-census: recorded ${testNames.length} expected tests as ${runId}; ${stats.rows} rows, ${stats.admitted} admitted, ${stats.receipts} mounted receipts.`,
    );
    return;
  }
  const check = process.argv.includes("--check");
  if (check) {
    checkCensusArtifacts();
    console.log(
      "gpui-functionality-census: checked-in artifacts match the generator and all oracles hold.",
    );
  } else {
    const stats = writeCensusArtifacts();
    checkCensusArtifacts();
    console.log(
      `gpui-functionality-census: ${stats.rows} rows, ${stats.admitted} rows with admitted capabilities, ${stats.receipts} mounted receipts.`,
    );
  }
}

if (import.meta.main) {
  main();
}
