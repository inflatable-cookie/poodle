import { gitShowFile } from "./scope-git";

/**
 * Toolchain pin: a workflow whose only changed lines are setup-bun's version
 * inputs (`bun-version` or `bun-version-file`). The Bun runtime is pinned by
 * package.json `packageManager`, and workflows read it through
 * `bun-version-file`, so this is how CI follows the pin. Every other line,
 * including the pinned `uses:` action, must stay byte-identical, and no line
 * may be added or removed.
 */
const SETUP_BUN_VERSION_INPUT = /^\s*bun-version(?:-file)?:\s*\S.*$/;

export function isSetupBunVersionOnlyChange(before: string, after: string): boolean {
  const left = before.split("\n");
  const right = after.split("\n");
  if (left.length !== right.length) {
    return false;
  }
  let changed = 0;
  for (let index = 0; index < left.length; index += 1) {
    const oldLine = left[index];
    const newLine = right[index];
    if (oldLine === newLine) {
      continue;
    }
    if (
      oldLine === undefined ||
      newLine === undefined ||
      !SETUP_BUN_VERSION_INPUT.test(oldLine) ||
      !SETUP_BUN_VERSION_INPUT.test(newLine)
    ) {
      return false;
    }
    changed += 1;
  }
  return changed > 0;
}

export async function withoutSetupBunVersionChanges(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  forbidden: Array<{ path: string; surface: string }>,
): Promise<Array<{ path: string; surface: string }>> {
  const kept: Array<{ path: string; surface: string }> = [];
  for (const entry of forbidden) {
    if (entry.surface === "workflow" && entry.path.startsWith(".github/workflows/")) {
      const before = await gitShowFile(checkoutRoot, requiredBaseCommit, entry.path);
      const after = await gitShowFile(checkoutRoot, sourceCommit, entry.path);
      if (before !== null && after !== null && isSetupBunVersionOnlyChange(before, after)) {
        continue;
      }
    }
    kept.push(entry);
  }
  return kept;
}
