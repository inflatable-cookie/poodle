import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { requireExactCommit } from "./scope";

const plantRoots: Array<string> = [];

export function cleanScopePlants(): void {
  for (const root of plantRoots) {
    rmSync(root, { recursive: true, force: true });
  }
}

export async function runGit(root: string, args: Array<string>): Promise<string> {
  const child = Bun.spawn(["git", "-C", root, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${stderr.trim()}`);
  }
  return stdout;
}

export async function writeFiles(root: string, files: Record<string, string>): Promise<void> {
  for (const [path, contents] of Object.entries(files)) {
    const parts = path.split("/");
    if (parts.length > 1) {
      mkdirSync(join(root, ...parts.slice(0, -1)), { recursive: true });
    }
    await Bun.write(join(root, path), contents);
  }
}

export async function commitAll(root: string, message: string): Promise<string> {
  await runGit(root, ["add", "--all"]);
  await runGit(root, ["commit", "--quiet", "-m", message]);
  return requireExactCommit((await runGit(root, ["rev-parse", "HEAD"])).trim(), "plant commit");
}

export async function initPlant(): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), "poodle-scope-test-"));
  plantRoots.push(root);
  await runGit(root, ["init", "--quiet"]);
  await runGit(root, ["config", "user.email", "poodle-certification@example.invalid"]);
  await runGit(root, ["config", "user.name", "Poodle Certification"]);
  return root;
}
