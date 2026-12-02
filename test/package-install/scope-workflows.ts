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
const SETUP_EFFIGY_VERSION_INPUT = /^version: "\d+\.\d+\.\d+"$/;
const SETUP_EFFIGY_USES = /^inflatable-cookie\/setup-effigy@[^/\s]+$/;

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

function setupEffigyVersionLines(lines: Array<string>): Set<number> {
  const eligible = new Set<number>();
  let setupEffigyStepIndent: number | null = null;
  let setupEffigyWithIndent: number | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined || line.trim() === "") {
      continue;
    }
    const indentation = line.length - line.trimStart().length;
    const step = line.match(/^(\s*)-\s+uses:\s*(\S+)/);
    if (step !== null) {
      setupEffigyStepIndent = null;
      setupEffigyWithIndent = null;
      if (SETUP_EFFIGY_USES.test(step[2] ?? "")) {
        setupEffigyStepIndent = step[1]?.length ?? 0;
      }
      continue;
    }

    if (setupEffigyStepIndent === null || indentation <= setupEffigyStepIndent) {
      setupEffigyStepIndent = null;
      setupEffigyWithIndent = null;
      continue;
    }

    if (/^with:\s*(?:#.*)?$/.test(line.trim()) && setupEffigyWithIndent === null) {
      setupEffigyWithIndent = indentation;
      continue;
    }
    if (setupEffigyWithIndent === null) {
      continue;
    }
    if (indentation <= setupEffigyWithIndent) {
      setupEffigyWithIndent = null;
      continue;
    }
    if (indentation === setupEffigyWithIndent + 2 && SETUP_EFFIGY_VERSION_INPUT.test(line.trim())) {
      eligible.add(index);
    }
  }

  return eligible;
}

export function isSetupEffigyVersionOnlyChange(before: string, after: string): boolean {
  const left = before.split("\n");
  const right = after.split("\n");
  if (left.length !== right.length) {
    return false;
  }
  const leftEligible = setupEffigyVersionLines(left);
  const rightEligible = setupEffigyVersionLines(right);
  let changed = 0;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] === right[index]) {
      continue;
    }
    if (!leftEligible.has(index) || !rightEligible.has(index)) {
      return false;
    }
    changed += 1;
  }
  return changed > 0;
}

export function isSetupActionVersionOnlyChange(before: string, after: string): boolean {
  const left = before.split("\n");
  const right = after.split("\n");
  if (left.length !== right.length) {
    return false;
  }
  const leftEffigyVersions = setupEffigyVersionLines(left);
  const rightEffigyVersions = setupEffigyVersionLines(right);
  let changed = 0;
  for (let index = 0; index < left.length; index += 1) {
    const oldLine = left[index];
    const newLine = right[index];
    if (oldLine === newLine) {
      continue;
    }
    if (oldLine === undefined || newLine === undefined) {
      return false;
    }
    const isSetupBunVersionInput =
      SETUP_BUN_VERSION_INPUT.test(oldLine) && SETUP_BUN_VERSION_INPUT.test(newLine);
    const isSetupEffigyVersionInput =
      leftEffigyVersions.has(index) && rightEffigyVersions.has(index);
    if (!isSetupBunVersionInput && !isSetupEffigyVersionInput) {
      return false;
    }
    changed += 1;
  }
  return changed > 0;
}

export async function withoutSetupActionVersionChanges(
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
      if (before !== null && after !== null && isSetupActionVersionOnlyChange(before, after)) {
        continue;
      }
    }
    kept.push(entry);
  }
  return kept;
}
