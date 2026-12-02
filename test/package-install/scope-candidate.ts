import { findOwn } from "../fixtures/require-value";

import { runCapture } from "./command";
import {
  G18_006_TEST_MODULE_MARKER,
  G18_006_TEST_MODULE_NAME,
  G18_006_TEST_REPAIR_GUARD_ADDED_LINE_LIMIT,
  G18_006_TEST_REPAIR_GUARD_PATHS,
  G18_006_TEST_REPAIR_HARNESS_ANCHORS,
  G18_006_TEST_REPAIR_HARNESS_CHANGED_LINE_LIMIT,
  G18_006_TEST_REPAIR_HARNESS_PATHS,
  G18_006_TEST_REPAIR_SOURCE_PATH,
} from "./historical-scope";
import type { CandidatePolicy } from "./historical-scope";
import { commitChangedPaths, gitShowFile, requireExactCommit, sortedUnique } from "./scope-git";
import { matchesScopePattern } from "./scope-policy";

export async function assertDirectCandidateSource(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
): Promise<void> {
  const firstParent = requireExactCommit(
    (await runCapture(["git", "rev-parse", `${sourceCommit}^`], checkoutRoot)).trim(),
    "candidate source parent",
  );
  const commitDistance = Number(
    (
      await runCapture(
        ["git", "rev-list", "--count", `${requiredBaseCommit}..${sourceCommit}`],
        checkoutRoot,
      )
    ).trim(),
  );
  if (firstParent !== requiredBaseCommit || commitDistance !== 1) {
    throw new Error(
      `candidate scope requires the certified source to be the direct one-commit child of ${requiredBaseCommit}; evidence heads or hidden prior candidate commits are rejected (source ${sourceCommit}, first parent ${firstParent}, distance ${commitDistance})`,
    );
  }
}

export function recordedSourceCommits(text: string): Array<string> {
  return [...text.matchAll(/"source_commit"\s*:\s*"([0-9a-f]{40})"/g)].flatMap(([, sourceCommit]) =>
    sourceCommit === undefined ? [] : [sourceCommit],
  );
}

function isClosedCandidateEvidencePath(path: string, policy: CandidatePolicy): boolean {
  return policy.evidencePaths.some((pattern) => matchesScopePattern(path, pattern));
}

/**
 * Validate the frozen candidate identity: exactly one commit changes the
 * complete release-input set, every later change is generated evidence or the
 * fixed execution record, and the changed evidence binds its `source_commit`
 * to that frozen release-input commit. Because the release-input commit is
 * unique, the final inputs are byte-identical to it by construction.
 */
export async function assertFrozenCandidateRange(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
  policy: CandidatePolicy,
): Promise<void> {
  const missingInputs = policy.releaseInputPaths.filter((path) => !changedPaths.includes(path));
  if (missingInputs.length > 0) {
    throw new Error(
      `closed candidate scope requires the complete ${policy.targetVersion} release-input set; missing: ${missingInputs.join(", ")}`,
    );
  }
  const commits = (
    await runCapture(
      ["git", "rev-list", "--first-parent", "--reverse", `${requiredBaseCommit}..${sourceCommit}`],
      checkoutRoot,
    )
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const frozenCommits: Array<string> = [];
  const rangePaths = new Set<string>();
  for (const commit of commits) {
    const paths = await commitChangedPaths(checkoutRoot, commit);
    for (const path of paths) {
      rangePaths.add(path);
    }
    if (paths.some((path) => policy.releaseInputPaths.includes(path))) {
      frozenCommits.push(commit);
    }
  }
  if (frozenCommits.length !== 1) {
    throw new Error(
      `closed candidate scope requires exactly one frozen ${policy.targetVersion} release-input commit; found ${frozenCommits.length}: ${frozenCommits.join(", ")}`,
    );
  }
  const frozenCommit = frozenCommits[0];
  let bound = false;
  for (const path of sortedUnique(
    [...rangePaths].filter((candidate) => isClosedCandidateEvidencePath(candidate, policy)),
  )) {
    const text = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (text === null) {
      throw new Error(`closed candidate scope rejected removed candidate evidence: ${path}`);
    }
    for (const recorded of recordedSourceCommits(text)) {
      if (recorded !== frozenCommit) {
        throw new Error(
          `closed candidate scope rejected evidence ${path} bound to ${recorded} instead of the frozen release-input commit ${frozenCommit}`,
        );
      }
      bound = true;
    }
  }
  if (!bound) {
    throw new Error(
      `closed candidate scope requires generated evidence whose source_commit names the frozen release-input commit ${frozenCommit}`,
    );
  }
}

/**
 * `before` must survive intact and in order inside `after`: no closed-admission
 * law may be rewritten or deleted by the candidate that it admits.
 */
export function lineSubsequenceHolds(before: string, after: string): boolean {
  const head = after.split("\n");
  let index = 0;
  for (const line of before.split("\n")) {
    while (index < head.length && head[index] !== line) {
      index += 1;
    }
    if (index === head.length) {
      return false;
    }
    index += 1;
  }
  return true;
}

/**
 * The in-lane test repair is content-bound. The emitter's production source
 * (everything before the `#[cfg(test)]` marker) must be byte-identical, the
 * head must still declare the receipt-lock module, and the module itself must
 * change. The guard and its laws may only grow, inside a bounded allowance.
 * A production-line edit, a deleted module, a rewritten guard law or any other
 * preview source path stays rejected.
 */
export async function assertCandidateTestRepairHonesty(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
): Promise<void> {
  for (const path of G18_006_TEST_REPAIR_GUARD_PATHS) {
    if (!changedPaths.includes(path)) {
      continue;
    }
    const before = await gitShowFile(checkoutRoot, requiredBaseCommit, path);
    const after = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (before === null || after === null) {
      throw new Error(
        `certification scope rejected added or removed candidate test-repair path ${path}`,
      );
    }
    if (!lineSubsequenceHolds(before, after)) {
      throw new Error(
        `certification scope rejected rewritten or deleted guard content in ${path}; the closed admission may only grow`,
      );
    }
    const added = after.split("\n").length - before.split("\n").length;
    if (added > G18_006_TEST_REPAIR_GUARD_ADDED_LINE_LIMIT) {
      throw new Error(
        `certification scope rejected ${path} growth of ${added} lines beyond the ${G18_006_TEST_REPAIR_GUARD_ADDED_LINE_LIMIT} line allowance`,
      );
    }
  }
  for (const path of G18_006_TEST_REPAIR_HARNESS_PATHS) {
    if (!changedPaths.includes(path)) {
      continue;
    }
    const before = await gitShowFile(checkoutRoot, requiredBaseCommit, path);
    const after = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (before === null || after === null) {
      throw new Error(
        `certification scope rejected added or removed candidate test-repair path ${path}`,
      );
    }
    const numstat = (
      await runCapture(
        ["git", "diff", "--numstat", requiredBaseCommit, sourceCommit, "--", path],
        checkoutRoot,
      )
    ).trim();
    const [addedField, removedField] = numstat.split(/\s+/);
    const changed = Number(addedField) + Number(removedField);
    if (
      !Number.isSafeInteger(changed) ||
      changed > G18_006_TEST_REPAIR_HARNESS_CHANGED_LINE_LIMIT
    ) {
      throw new Error(
        `certification scope rejected ${path} with ${addedField}+${removedField} changed lines; the harness repair budget is ${G18_006_TEST_REPAIR_HARNESS_CHANGED_LINE_LIMIT}`,
      );
    }
    for (const anchor of findOwn(G18_006_TEST_REPAIR_HARNESS_ANCHORS, path) ?? []) {
      if (!after.includes(anchor)) {
        throw new Error(
          `certification scope rejected ${path} without the retained safety anchor ${anchor}`,
        );
      }
    }
  }
  if (!changedPaths.includes(G18_006_TEST_REPAIR_SOURCE_PATH)) {
    return;
  }
  const before = await gitShowFile(
    checkoutRoot,
    requiredBaseCommit,
    G18_006_TEST_REPAIR_SOURCE_PATH,
  );
  const after = await gitShowFile(checkoutRoot, sourceCommit, G18_006_TEST_REPAIR_SOURCE_PATH);
  if (before === null || after === null) {
    throw new Error(
      `certification scope rejected added or removed candidate test-repair path ${G18_006_TEST_REPAIR_SOURCE_PATH}`,
    );
  }
  const beforeMarker = before.indexOf(G18_006_TEST_MODULE_MARKER);
  const afterMarker = after.indexOf(G18_006_TEST_MODULE_MARKER);
  if (beforeMarker < 0 || afterMarker < 0) {
    throw new Error(
      `certification scope rejected ${G18_006_TEST_REPAIR_SOURCE_PATH} without a ${G18_006_TEST_MODULE_MARKER} module`,
    );
  }
  if (before.slice(0, beforeMarker) !== after.slice(0, afterMarker)) {
    throw new Error(
      `certification scope rejected production source changes in ${G18_006_TEST_REPAIR_SOURCE_PATH}; only the ${G18_006_TEST_MODULE_MARKER} module may move`,
    );
  }
  if (!after.includes(G18_006_TEST_MODULE_NAME)) {
    throw new Error(
      `certification scope rejected ${G18_006_TEST_REPAIR_SOURCE_PATH} without the ${G18_006_TEST_MODULE_NAME} module`,
    );
  }
  if (before.slice(beforeMarker) === after.slice(afterMarker)) {
    throw new Error(
      `certification scope rejected ${G18_006_TEST_REPAIR_SOURCE_PATH} without a ${G18_006_TEST_MODULE_MARKER} change`,
    );
  }
}
