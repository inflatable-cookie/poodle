import { execFileSync } from "node:child_process";

export function sourceCommitIsValid(value: string): boolean {
  return /^[0-9a-f]{40}$/.test(value);
}

export function headCommit(root: string): string {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
}

/** A Git object lookup accepts only the commit identities recorded in evidence. */
export function sourceTextAtCommit(
  root: string,
  relativePath: string,
  commit: string,
): string | undefined {
  if (!sourceCommitIsValid(commit)) {
    return undefined;
  }
  try {
    return execFileSync("git", ["show", "--end-of-options", `${commit}:${relativePath}`, "--"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
}

export function commitsChangingText(
  root: string,
  relativePath: string,
  needle: string,
): Array<string> {
  return execFileSync("git", ["log", "--all", "--format=%H", "-S", needle, "--", relativePath], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  })
    .trim()
    .split("\n")
    .filter(sourceCommitIsValid)
    .reverse();
}

/** A pinned commit must exist locally and be an ancestor of the current HEAD. */
export function validatePinAncestry(sourceCommit: string, root: string): void {
  if (!sourceCommitIsValid(sourceCommit)) {
    throw new Error(
      `Execution record pins unknown commit ${sourceCommit}; re-run the expected tests.`,
    );
  }
  try {
    execFileSync("git", ["cat-file", "-e", `${sourceCommit}^{commit}`], {
      cwd: root,
      stdio: "ignore",
    });
  } catch {
    throw new Error(
      `Execution record pins unknown commit ${sourceCommit}; re-run the expected tests.`,
    );
  }

  try {
    execFileSync("git", ["merge-base", "--is-ancestor", sourceCommit, "HEAD"], {
      cwd: root,
      stdio: "ignore",
    });
  } catch {
    throw new Error(
      `Current HEAD does not descend from the recorded execution commit ${sourceCommit}; re-run the expected tests and regenerate the census.`,
    );
  }
}
