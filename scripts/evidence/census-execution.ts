import {
  EXECUTION_RECORD_PATH,
  EXECUTION_SCHEMA,
  GPUI_LOCKFILE,
  GPUI_PREVIEW_CARGO_MANIFEST,
  NATIVE_SELECTOR,
} from "./census-schema";
import type { ExecutionRecord } from "./census-schema";
import {
  commitsChangingText,
  headCommit,
  sourceCommitIsValid,
  sourceTextAtCommit,
  validatePinAncestry,
} from "./git";
import { EXPECTED_MOUNTED_BEHAVIOUR_TESTS, HEADLESS_TEST_FILE } from "./mounted-tests";
import { read, readJson, ROOT, sha256Hex, writeFile } from "./repository";
import {
  extractLegacyTestBody,
  extractTestBody,
  extractTestBodyFromSource,
  testBodySha256,
  testIsIgnored,
} from "./rust-source";
import { isJsonObject } from "./schema";

const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

/** Read the literal preview version and let TOML reject duplicate declarations. */
export function parsePreviewPackageVersion(source: string): string {
  let manifest: unknown;
  try {
    manifest = Bun.TOML.parse(source);
  } catch (error) {
    throw new Error(
      "GPUI preview manifest must be valid TOML with one [package] table and one version key.",
      { cause: error },
    );
  }
  if (!isJsonObject(manifest) || !isJsonObject(manifest.package)) {
    throw new Error("GPUI preview manifest must declare exactly one [package] table.");
  }
  if (!Object.hasOwn(manifest.package, "version")) {
    throw new Error("GPUI preview [package] must declare exactly one version key.");
  }
  const version = manifest.package.version;
  if (typeof version !== "string" || !SEMVER_RE.test(version)) {
    throw new Error(
      `GPUI preview package version must be one quoted semver string; found ${String(version)}.`,
    );
  }
  return version;
}

/** The live preview package version from the checked-in manifest. */
export function loadPreviewPackageVersion(root = ROOT): string {
  return parsePreviewPackageVersion(read(root, GPUI_PREVIEW_CARGO_MANIFEST));
}

/** A mounted receipt's recorded package version must equal the live manifest.
 * Returns the live version so callers can keep using it after validating. */
export function validateReceiptPackageVersion(
  recorded: unknown,
  live: string,
  component: string,
): string {
  if (recorded !== live) {
    const found = typeof recorded === "string" && recorded.length > 0 ? recorded : "none";
    throw new Error(
      `Mounted receipt for ${component} records package version ${found} but the preview manifest is ${live}; regenerate.`,
    );
  }
  return live;
}

export function executionBodyHashMatches(
  root: string,
  testName: string,
  expectedHash: string,
  baselineSource: string | undefined,
): boolean {
  const currentBody = extractTestBody(root, testName);
  if (currentBody === undefined) {
    return false;
  }
  const currentHash = sha256Hex(currentBody);
  if (currentHash === expectedHash) {
    return true;
  }
  if (baselineSource === undefined) {
    return false;
  }
  const legacyBaseline = extractLegacyTestBody(baselineSource, testName);
  const canonicalBaseline = extractTestBodyFromSource(baselineSource, testName);
  return (
    legacyBaseline !== undefined &&
    canonicalBaseline !== undefined &&
    sha256Hex(legacyBaseline) === expectedHash &&
    sha256Hex(canonicalBaseline) === currentHash
  );
}

function isExecutionOutcome(value: unknown): value is "passed" | "failed" | "not-run" {
  return value === "passed" || value === "failed" || value === "not-run";
}

function parseExecutionRecord(raw: unknown): ExecutionRecord {
  if (!isJsonObject(raw)) {
    throw new Error("Execution record must be a JSON object.");
  }
  const schema = raw.schema;
  const command = raw.command;
  const sourceCommit = raw.source_commit;
  const bodyHashBaselineCommit = raw.body_hash_baseline_commit;
  const lockfile = raw.lockfile;
  const lockfileSha256 = raw.lockfile_sha256;
  const runId = raw.run_id;
  const selectorOutcome = raw.selector_outcome;
  const selectorSummary = raw.selector_summary;
  const rawResults = raw.results;
  if (
    typeof schema !== "string" ||
    typeof command !== "string" ||
    typeof sourceCommit !== "string" ||
    typeof lockfile !== "string" ||
    typeof lockfileSha256 !== "string" ||
    typeof runId !== "string" ||
    !isExecutionOutcome(selectorOutcome) ||
    !isJsonObject(rawResults)
  ) {
    throw new Error("Execution record is malformed.");
  }
  const resultEntries: Array<[string, ExecutionRecord["results"][string]]> = [];
  for (const [testName, rawEntry] of Object.entries(rawResults)) {
    if (!isJsonObject(rawEntry)) {
      continue;
    }
    const outcome = rawEntry.outcome;
    const bodySha256 = rawEntry.body_sha256;
    if (!isExecutionOutcome(outcome) || typeof bodySha256 !== "string") {
      continue;
    }
    const parsedEntry: ExecutionRecord["results"][string] = {
      outcome,
      body_sha256: bodySha256,
    };
    const entryRunId = rawEntry.run_id;
    if (typeof entryRunId === "string") {
      parsedEntry.run_id = entryRunId;
    }
    const entryCommand = rawEntry.command;
    if (typeof entryCommand === "string") {
      parsedEntry.command = entryCommand;
    }
    const entrySourceCommit = rawEntry.source_commit;
    if (typeof entrySourceCommit === "string") {
      parsedEntry.source_commit = entrySourceCommit;
    }
    const entryLockfileSha = rawEntry.lockfile_sha256;
    if (typeof entryLockfileSha === "string") {
      parsedEntry.lockfile_sha256 = entryLockfileSha;
    }
    resultEntries.push([testName, parsedEntry]);
  }
  const parsed: ExecutionRecord = {
    schema,
    command,
    source_commit: sourceCommit,
    lockfile,
    lockfile_sha256: lockfileSha256,
    run_id: runId,
    selector_outcome: selectorOutcome,
    results: Object.fromEntries(resultEntries),
  };
  if (typeof bodyHashBaselineCommit === "string") {
    parsed.body_hash_baseline_commit = bodyHashBaselineCommit;
  }
  if (typeof selectorSummary === "string") {
    parsed.selector_summary = selectorSummary;
  }
  return parsed;
}

export function loadExecutionRecord(root = ROOT): ExecutionRecord {
  return readJson(root, EXECUTION_RECORD_PATH, parseExecutionRecord);
}

export function namedRegressionCommand(test: string): string {
  return `${NATIVE_SELECTOR} ${test} -- --exact`;
}

export function validateRecordedIdentity(
  sourceCommit: string,
  lockfileSha256: string,
  lockfile: string,
  root: string,
  test: string,
): void {
  const identity = `${root}\n${sourceCommit}\n${lockfile}\n${lockfileSha256}`;
  if (VALIDATED_EXECUTION_IDENTITIES.has(identity)) {
    return;
  }
  if (!sourceCommitIsValid(sourceCommit)) {
    throw new Error(`Execution record for ${test} needs a 40-hex source commit.`);
  }
  validatePinAncestry(sourceCommit, root);
  const lockText = sourceTextAtCommit(root, lockfile, sourceCommit);
  if (lockText === undefined || sha256Hex(lockText) !== lockfileSha256) {
    throw new Error(`Execution record for ${test} does not match the lockfile at ${sourceCommit}.`);
  }
  VALIDATED_EXECUTION_IDENTITIES.add(identity);
}

const VALIDATED_EXECUTION_IDENTITIES = new Set<string>();

/** Old v1 records stored one shared source/lock identity even for named runs.
 * Recover each differing run's identity from the evidence commit that first
 * recorded its run id, then persist it on that test before validation. */
function migrateNamedRunIdentities(record: ExecutionRecord, root: string): void {
  for (const [test, result] of Object.entries(record.results)) {
    if (
      result.run_id === undefined ||
      result.run_id === record.run_id ||
      result.source_commit !== undefined
    ) {
      continue;
    }
    const needle = `"run_id": ${JSON.stringify(result.run_id)}`;
    const commits = commitsChangingText(root, EXECUTION_RECORD_PATH, needle);
    let recovered: { source_commit: string; lockfile_sha256: string } | undefined;
    for (const commit of commits) {
      const snapshotText = sourceTextAtCommit(root, EXECUTION_RECORD_PATH, commit);
      if (snapshotText === undefined) {
        continue;
      }
      const snapshot = parseExecutionRecord(JSON.parse(snapshotText));
      if (snapshot.results[test]?.run_id !== result.run_id) {
        continue;
      }
      recovered = {
        source_commit: snapshot.source_commit,
        lockfile_sha256: snapshot.lockfile_sha256,
      };
      break;
    }
    if (recovered === undefined) {
      throw new Error(`Cannot recover named execution identity for ${test} (${result.run_id}).`);
    }
    result.command = namedRegressionCommand(test);
    result.source_commit = recovered.source_commit;
    result.lockfile_sha256 = recovered.lockfile_sha256;
  }
}

export function validateExecutionRecord(record: ExecutionRecord, root: string): void {
  if (record.schema !== EXECUTION_SCHEMA) {
    throw new Error(`Execution record schema is ${record.schema}.`);
  }
  if (!sourceCommitIsValid(record.source_commit)) {
    throw new Error("Execution record needs a 40-hex source commit.");
  }
  if (record.command !== NATIVE_SELECTOR) {
    throw new Error(`Execution record must cite ${NATIVE_SELECTOR}.`);
  }
  if (!["passed", "failed", "not-run"].includes(record.selector_outcome)) {
    throw new Error("Execution record needs an explicit full-selector outcome.");
  }
  if (record.selector_outcome !== "passed" && !record.selector_summary?.trim()) {
    throw new Error("A failed or unrun full selector needs a summary.");
  }
  validateRecordedIdentity(
    record.source_commit,
    record.lockfile_sha256,
    record.lockfile,
    root,
    "default selector",
  );
  const bodyHashBaselineCommit = record.body_hash_baseline_commit ?? record.source_commit;
  if (!sourceCommitIsValid(bodyHashBaselineCommit)) {
    throw new Error("Execution record needs a 40-hex body-hash baseline commit.");
  }
  validatePinAncestry(bodyHashBaselineCommit, root);
  const baselineSource = sourceTextAtCommit(root, HEADLESS_TEST_FILE, bodyHashBaselineCommit);
  const expectedTests = Object.values(EXPECTED_MOUNTED_BEHAVIOUR_TESTS).flatMap((tests) =>
    Array.isArray(tests) ? tests : [tests],
  );
  for (const test of expectedTests) {
    const entry = record.results[test];
    if (entry === undefined) {
      throw new Error(`Execution record has no result for expected test ${test}.`);
    }
    if (entry.outcome !== "passed") {
      throw new Error(`Expected test ${test} did not pass in the recorded execution.`);
    }
    const named = entry.run_id !== undefined && entry.run_id !== record.run_id;
    if (
      named &&
      (entry.command === undefined ||
        entry.source_commit === undefined ||
        entry.lockfile_sha256 === undefined)
    ) {
      throw new Error(
        `Named execution for ${test} has no independent command/source/lockfile identity.`,
      );
    }
    const command: string = entry.command ?? record.command;
    if (command !== record.command && command !== namedRegressionCommand(test)) {
      throw new Error(
        `Execution command for ${test} is not its full selector or exact named selector.`,
      );
    }
    validateRecordedIdentity(
      entry.source_commit ?? record.source_commit,
      entry.lockfile_sha256 ?? record.lockfile_sha256,
      record.lockfile,
      root,
      test,
    );
    const current = testBodySha256(root, test);
    if (current === undefined) {
      throw new Error(
        `Expected test ${test} is stale: it no longer exists in ${HEADLESS_TEST_FILE}.`,
      );
    }
    if (testIsIgnored(root, test)) {
      throw new Error(`Expected test ${test} is ignored and never executes.`);
    }
    if (!executionBodyHashMatches(root, test, entry.body_sha256, baselineSource)) {
      throw new Error(
        `Expected test ${test} changed since the recorded execution; re-run it before admitting claims.`,
      );
    }
  }
}

/** Refresh provenance for retained mounted regressions after their named
 * Effigy runs passed. The selected names must already be expected census
 * tests; this writer never launches tests or edits execution evidence by hand
 * outside the census tool. The complete record is validated before any write. */
export function recordExpectedTestExecution(
  testNames: Array<string>,
  runId: string,
  root = ROOT,
): ExecutionRecord {
  if (runId.trim().length === 0) {
    throw new Error("Execution recording needs a non-empty run id.");
  }
  if (testNames.length === 0) {
    throw new Error("Execution recording needs at least one expected test.");
  }
  if (new Set(testNames).size !== testNames.length) {
    throw new Error("Execution recording contains a duplicate test name.");
  }

  const expectedTests = new Set(
    Object.values(EXPECTED_MOUNTED_BEHAVIOUR_TESTS).flatMap((tests) =>
      Array.isArray(tests) ? tests : [tests],
    ),
  );
  for (const test of testNames) {
    if (!/^[A-Za-z0-9_]+$/.test(test) || !expectedTests.has(test)) {
      throw new Error(`Execution recording refuses non-retained expected test ${test}.`);
    }
    if (extractTestBody(root, test) === undefined || testIsIgnored(root, test)) {
      throw new Error(`Execution recording refuses stale or ignored expected test ${test}.`);
    }
  }

  const record = loadExecutionRecord(root);
  record.schema = EXECUTION_SCHEMA;
  migrateNamedRunIdentities(record, root);
  const sourceCommit = headCommit(root);
  const lockfile = read(root, GPUI_LOCKFILE);
  record.body_hash_baseline_commit ??= record.source_commit;
  for (const test of testNames) {
    const bodySha = testBodySha256(root, test);
    if (bodySha === undefined) {
      throw new Error(`Expected test ${test} disappeared after execution.`);
    }
    record.results[test] = {
      outcome: "passed",
      body_sha256: bodySha,
      run_id: runId,
      command: namedRegressionCommand(test),
      source_commit: sourceCommit,
      lockfile_sha256: sha256Hex(lockfile),
    };
  }
  validateExecutionRecord(record, root);
  writeFile(root, EXECUTION_RECORD_PATH, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

/** Record one full-selector result without allowing a named run to be confused
 * with it. The expected census tests inherit that selector result only when
 * they were among its passing tests. */
export function recordSelectorResult(
  sourceCommit: string,
  selectorRunId: string,
  selectorOutcome: "passed" | "failed" | "not-run",
  selectorSummary: string,
  failedTests: Array<string>,
  root = ROOT,
): ExecutionRecord {
  if (selectorRunId.trim().length === 0) {
    throw new Error("Execution recording needs a non-empty run id.");
  }
  if (selectorOutcome !== "passed" && selectorSummary.trim().length === 0) {
    throw new Error("A failed or unrun full selector needs a summary.");
  }
  const record = loadExecutionRecord(root);
  const expectedTests = new Set(
    Object.values(EXPECTED_MOUNTED_BEHAVIOUR_TESTS).flatMap((tests) =>
      Array.isArray(tests) ? tests : [tests],
    ),
  );
  const sourceLock = sourceTextAtCommit(root, record.lockfile, sourceCommit);
  if (sourceLock === undefined) {
    throw new Error(`Cannot read ${record.lockfile} at ${sourceCommit}.`);
  }
  const sourceTests = sourceTextAtCommit(root, HEADLESS_TEST_FILE, sourceCommit);
  if (sourceTests === undefined) {
    throw new Error(`Cannot read ${HEADLESS_TEST_FILE} at ${sourceCommit}.`);
  }
  const failed = new Set(failedTests);
  if (failed.size !== failedTests.length) {
    throw new Error("Execution recording contains duplicate failed tests.");
  }
  for (const test of failedTests) {
    if (!/^[A-Za-z0-9_]+$/.test(test)) {
      throw new Error(`Execution recording has an invalid failed test name ${test}.`);
    }
    if (!sourceTests.includes(`fn ${test}(`)) {
      throw new Error(`Failed test ${test} is absent at ${sourceCommit}.`);
    }
  }
  record.schema = EXECUTION_SCHEMA;
  record.source_commit = sourceCommit;
  record.lockfile_sha256 = sha256Hex(sourceLock);
  record.run_id = selectorRunId;
  record.command = NATIVE_SELECTOR;
  record.selector_outcome = selectorOutcome;
  record.selector_summary = selectorSummary;
  for (const test of expectedTests) {
    const sourceBody = extractTestBodyFromSource(sourceTests, test);
    if (sourceBody === undefined) {
      throw new Error(`Expected test ${test} is absent at ${sourceCommit}.`);
    }
    record.results[test] = {
      outcome: failed.has(test) ? "failed" : "passed",
      body_sha256: sha256Hex(sourceBody),
    };
  }
  validateExecutionRecord(record, root);
  writeFile(root, EXECUTION_RECORD_PATH, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}
