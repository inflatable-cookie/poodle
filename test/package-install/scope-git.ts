import { runCapture } from "./command";

export async function runResult(
  command: Array<string>,
  cwd: string,
): Promise<{ exitCode: number }> {
  const child = Bun.spawn(command, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const exitCode = await child.exited;
  return { exitCode };
}

export async function gitShowFile(
  checkoutRoot: string,
  commit: string,
  path: string,
): Promise<string | null> {
  const exists = await runResult(["git", "cat-file", "-e", `${commit}:${path}`], checkoutRoot);
  if (exists.exitCode !== 0) {
    return null;
  }
  return runCapture(["git", "show", `${commit}:${path}`], checkoutRoot);
}

export function sortedUnique(values: Iterable<string>): Array<string> {
  return [...new Set(values)].sort();
}

export function requireExactCommit(value: string, label: string): string {
  if (!/^[0-9a-f]{40}$/.test(value)) {
    throw new Error(`${label} is not an exact Git SHA: ${value}`);
  }
  return value;
}

/**
 * The commit the installed-package harness must certify.
 *
 * `actions/checkout` on a `pull_request` event checks out GitHub's synthetic
 * merge commit: first parent the base branch head, second parent the real
 * candidate head. The certification range, the frozen release-input commit and
 * every evidence binding name that candidate head, so certifying the synthetic
 * merge would name a commit the branch never had and reject a correct
 * candidate. Resolve the head deterministically and fail closed:
 *
 * - a head already contained in `origin/main` certifies itself (an empty
 *   range, which is what a `push` lane to `main` sees);
 * - an ordinary single-parent branch head certifies itself;
 * - exactly one two-parent shape - first parent the merge base with
 *   `origin/main` - unwraps to its second parent, the candidate head;
 * - every other merge (octopus, reversed parents, a branch that merged main
 *   into itself, or an unrelated merge) is refused rather than guessed at.
 */
export async function resolveCertificationHead(
  checkoutRoot: string,
  checkedOutCommit: string,
): Promise<string> {
  requireExactCommit(checkedOutCommit, "checked-out commit");
  const base = requireExactCommit(
    (await runCapture(["git", "merge-base", checkedOutCommit, "origin/main"], checkoutRoot)).trim(),
    "required base commit",
  );
  if (base === checkedOutCommit) {
    return checkedOutCommit;
  }
  const parents = (
    await runCapture(["git", "rev-list", "--parents", "-n", "1", checkedOutCommit], checkoutRoot)
  )
    .trim()
    .split(/\s+/);
  if (parents.length === 2) {
    return checkedOutCommit;
  }
  const [, firstParent, secondParent] = parents;
  if (
    parents.length === 3 &&
    firstParent !== undefined &&
    secondParent !== undefined &&
    firstParent === base &&
    secondParent !== base
  ) {
    return secondParent;
  }
  throw new Error(
    `certification head ${checkedOutCommit} is a merge that is not GitHub's synthetic pull_request merge (parents ${parents.slice(1).join(", ")}, merge base ${base}); refusing to guess the candidate head`,
  );
}

export async function changedPathsForCommitRange(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
): Promise<Array<string>> {
  const ancestor = await runResult(
    ["git", "merge-base", "--is-ancestor", requiredBaseCommit, sourceCommit],
    checkoutRoot,
  );
  if (ancestor.exitCode !== 0) {
    throw new Error(
      `certification source ${sourceCommit} is not descended from required base ${requiredBaseCommit}`,
    );
  }
  const changedPaths = await runCapture(
    [
      "git",
      "diff",
      "--name-only",
      "--no-renames",
      "--diff-filter=ACDMRTUXB",
      "-z",
      requiredBaseCommit,
      sourceCommit,
    ],
    checkoutRoot,
  );
  return sortedUnique(changedPaths.split("\0").filter(Boolean));
}

export async function commitChangedPaths(
  checkoutRoot: string,
  commit: string,
): Promise<Array<string>> {
  const output = await runCapture(
    [
      "git",
      "diff-tree",
      "-r",
      "--name-only",
      "--no-commit-id",
      "--first-parent",
      "-m",
      "--no-renames",
      "-z",
      commit,
    ],
    checkoutRoot,
  );
  return sortedUnique(output.split("\0").filter(Boolean));
}
