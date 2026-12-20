/**
 * `effigy ci:fresh`: validate a fresh disposable checkout with the repository's
 * pinned Bun, whatever Bun the host PATH provides.
 *
 * Queue runs the repository's validation command with the host PATH. A host Bun
 * that differs from `packageManager` installs a different node_modules layout,
 * which changes TypeScript declaration emit and fails `ci:web` for reasons the
 * candidate never introduced. So this script resolves the pinned Bun, puts it
 * first on PATH through a temporary directory outside the checkout, then runs
 * the frozen install and the required PR lanes (`effigy ci`) with it.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { pathWithPinnedBun, pinnedBunVersion } from "../pinned-bun";

export { pathWithPinnedBun, pinnedBunVersion } from "../pinned-bun";

function capture(
  command: string,
  args: Array<string>,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const result = spawnSync(command, args, { encoding: "utf8", env });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.status}): ${result.stderr.trim()}`,
    );
  }
  return result.stdout.trimEnd();
}

function run(command: string, args: Array<string>, path: string): number {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, PATH: path },
  });
  return result.status ?? 1;
}

if (import.meta.main) {
  const version = pinnedBunVersion(readFileSync(join(process.cwd(), "package.json"), "utf8"));
  const scratch = mkdtempSync(join(tmpdir(), "poodle-ci-fresh-bun-"));
  let status = 1;
  try {
    const path = pathWithPinnedBun(version, scratch);
    console.log(`ci:fresh: bun ${version}`);
    status = run("bun", ["install", "--frozen-lockfile"], path);
    if (status === 0) {
      status = run("effigy", ["ci"], path);
      const dirty = capture("git", ["status", "--porcelain"]);
      if (dirty !== "") {
        console.error(`ci:fresh: working tree is dirty after effigy ci:\n${dirty}`);
        if (status === 0) {
          status = 1;
        }
      }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  process.exit(status);
}
