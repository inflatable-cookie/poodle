import { afterAll, describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { findRepoRoot } from "./core-build";
import { parseTaskGraph } from "../validation/run-board";

const repoRoot = findRepoRoot();

const COLD_SUITES = [
  "packages/react/preview/test/catalogue-nav.test.tsx",
  "packages/react/preview/test/g15-031-foundation-content-status.test.tsx",
  "packages/react/preview/test/g15-033-composition-forms-data-media.test.tsx",
] as const;

// Checkout is a detached worktree, copies of the small workspace node_modules
// symlink farms, and a core dist copy — not a recursive `find`+`cp -a` of
// every package store, and not a directory symlink into the parent. Relative
// `@inflatable-cookie/*` links must resolve inside the checkout; a parent-dir
// symlink lets them follow the parent's `packages/react/components/dist`
// after `react:package`. Vitest runs in its own process group so a timeout
// SIGKILLs workers instead of spending minutes unwinding them.
// Measured 2026-09-28 at load 141/143/130: checkout 2.9s, passing suites
// 15.5s. The vitest child cap is 120s
// (~8x the loaded passing run). Each bun:test wrapper is also 120s: checkout
// is now ~3s, so that budget is almost entirely vitest. A genuine hang still
// dies inside ci:web's 5-minute child bound.
const CHECKOUT_STEP_MS = 60_000;
const CORE_DIST_COPY_MS = 30_000;
const VITEST_CHILD_MS = 120_000;
const COLD_PASS_TEST_MS = 120_000;
const CLEANUP_MS = 30_000;

const childEnv = { ...process.env };
delete childEnv.FORCE_COLOR;

const coldRoots: Array<string> = [];

function run(
  command: string,
  args: Array<string>,
  cwd: string,
  timeout = CHECKOUT_STEP_MS,
): ReturnType<typeof spawnSync> {
  return spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: childEnv,
    timeout,
  });
}

function runProcessGroup(
  command: string,
  args: Array<string>,
  cwd: string,
  timeout: number,
): Promise<{ status: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let stdout = "";
    let stderr = "";
    const child = spawn(command, args, {
      cwd,
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    const finish = (status: number | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({ status, stdout, stderr, timedOut });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid !== undefined) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          try {
            child.kill("SIGKILL");
          } catch {
            /* already gone */
          }
        }
      }
      setTimeout(() => finish(null), 2000);
    }, timeout);
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("close", (status) => finish(status));
    child.on("error", (error) => {
      stderr += `${error.message}\n`;
      finish(null);
    });
  });
}

function copyWorkspaceNodeModules(fromRoot: string, toRoot: string): void {
  const manifest: unknown = JSON.parse(readFileSync(join(fromRoot, "package.json"), "utf8"));
  const workspaces =
    typeof manifest === "object" &&
    manifest !== null &&
    "workspaces" in manifest &&
    Array.isArray(manifest.workspaces)
      ? manifest.workspaces.filter((item): item is string => typeof item === "string")
      : [];
  for (const rel of workspaces) {
    const source = join(fromRoot, rel, "node_modules");
    if (!existsSync(source)) {
      continue;
    }
    const dest = join(toRoot, rel, "node_modules");
    mkdirSync(dirname(dest), { recursive: true });
    // `cp -a` keeps relative workspace links (e.g. poodle-react ->
    // ../../../components) inside the checkout. Symlinking this directory
    // would resolve those links against the parent, including its dist.
    const copied = run("cp", ["-a", source, dest], fromRoot, CORE_DIST_COPY_MS);
    if (copied.status !== 0) {
      throw new Error(`cp ${rel}/node_modules failed: ${copied.stderr}`);
    }
  }
}

function createColdCheckout(options?: { afterWorktreeAdd?: (root: string) => void }): string {
  const parent = mkdtempSync(join(tmpdir(), "poodle-cold-web-"));
  const root = join(parent, "checkout");
  // Register immediately so afterAll always cleans up the temp dir and any
  // created worktree even if a later setup step throws.
  coldRoots.push(root);
  const added = run(
    "git",
    ["worktree", "add", "--detach", root, "HEAD"],
    repoRoot,
    CHECKOUT_STEP_MS,
  );
  if (added.status !== 0) {
    throw new Error(`git worktree add failed: ${added.stderr}${added.stdout}`);
  }
  options?.afterWorktreeAdd?.(root);
  copyFileSync(join(repoRoot, "vitest.config.ts"), join(root, "vitest.config.ts"));
  symlinkSync(join(repoRoot, "node_modules"), join(root, "node_modules"));
  copyWorkspaceNodeModules(repoRoot, root);
  const coreDist = join(repoRoot, "packages/core/dist");
  if (!existsSync(coreDist)) {
    throw new Error("packages/core/dist missing; run core:build before this proof");
  }
  const copiedCore = run(
    "cp",
    ["-a", coreDist, join(root, "packages/core/dist")],
    repoRoot,
    CORE_DIST_COPY_MS,
  );
  if (copiedCore.status !== 0) {
    throw new Error(`cp core dist failed: ${copiedCore.stderr}`);
  }
  return root;
}

function removeColdCheckout(root: string): void {
  run("git", ["worktree", "remove", "--force", root], repoRoot, CHECKOUT_STEP_MS);
  run("git", ["worktree", "prune"], repoRoot, 30_000);
  rmSync(dirname(root), { recursive: true, force: true });
}

function ciWebSequence(toml: string): Array<string> {
  const node = parseTaskGraph(toml).get("ci:web");
  if (node?.kind !== "composite") {
    throw new Error("ci:web sequence missing");
  }
  return node.steps.flatMap((step) => (step.kind === "task" ? [step.task] : []));
}

async function runColdSuites(cwd: string): Promise<{ status: number | null; output: string }> {
  // Call the checkout's vitest binary. `bunx vitest … -- <files>` lets bunx
  // swallow the `--` and drop the file filters, so the whole react-preview
  // include runs — including suites that import `lucide-static/icon-nodes.json`
  // through the root `node_modules` symlink.
  const vitest = join(cwd, "node_modules", ".bin", "vitest");
  const result = await runProcessGroup(
    vitest,
    ["run", "--project", "react-preview", ...COLD_SUITES],
    cwd,
    VITEST_CHILD_MS,
  );
  const output = `${result.stdout}\n${result.stderr}`;
  if (result.timedOut) {
    throw new Error(
      `vitest exceeded ${VITEST_CHILD_MS}ms and was killed with its process group\n${output}`,
    );
  }
  return {
    status: result.status,
    output,
  };
}

function cleanupRegisteredCheckouts(): void {
  while (coldRoots.length > 0) {
    const root = coldRoots.pop();
    if (root !== undefined) {
      removeColdCheckout(root);
    }
  }
}

afterAll(() => {
  cleanupRegisteredCheckouts();
}, CLEANUP_MS);

describe("g16.098 cold-checkout react-preview", () => {
  test("ci:web includes the cheap docs:check leaves that need no Rust toolchain", () => {
    const sequence = ciWebSequence(readFileSync(join(repoRoot, "tasks/effigy.tasks.toml"), "utf8"));
    expect(sequence).toContain("check:gpui-census");
    expect(sequence).toContain("docs:react-prop-drift");
    expect(sequence).toContain("docs:value-domain-drift");
    expect(sequence).not.toContain("docs:snippet-check");
    expect(sequence).not.toContain("docs:build");
  });

  test("ci:web builds shell packages before test:components and keeps pack-install after them", () => {
    const sequence = ciWebSequence(readFileSync(join(repoRoot, "tasks/effigy.tasks.toml"), "utf8"));
    const svelte = sequence.indexOf("svelte:package");
    const react = sequence.indexOf("react:package");
    const components = sequence.indexOf("test:components");
    const pack = sequence.indexOf("test:web-pack-install");
    expect(svelte).toBeGreaterThan(-1);
    expect(react).toBeGreaterThan(-1);
    expect(components).toBeGreaterThan(-1);
    expect(pack).toBeGreaterThan(-1);
    expect(svelte).toBeLessThan(components);
    expect(react).toBeLessThan(components);
    expect(pack).toBeGreaterThan(Math.max(svelte, react));
  });

  test(
    "the three react-preview suites pass in a detached worktree with no shell dist",
    async () => {
      const coldRoot = createColdCheckout();
      expect(existsSync(join(coldRoot, "packages/react/components/dist"))).toBe(false);
      expect(existsSync(join(coldRoot, "packages/svelte/components/dist"))).toBe(false);
      expect(
        realpathSync(
          join(coldRoot, "packages/react/preview/node_modules/@inflatable-cookie/poodle-react"),
        ),
      ).toBe(realpathSync(join(coldRoot, "packages/react/components")));
      const result = await runColdSuites(coldRoot);
      expect(result.status, result.output).toBe(0);
    },
    COLD_PASS_TEST_MS,
  );

  test(
    "cleans up the worktree and temp dir when setup throws after git worktree add",
    () => {
      let createdRoot: string | undefined;
      let realCreatedRoot: string | undefined;
      try {
        expect(() =>
          createColdCheckout({
            afterWorktreeAdd: (root) => {
              createdRoot = root;
              throw new Error("planted setup failure");
            },
          }),
        ).toThrow("planted setup failure");
        expect(createdRoot).toBeDefined();
        if (createdRoot !== undefined) {
          expect(existsSync(createdRoot)).toBe(true);
          realCreatedRoot = realpathSync(createdRoot);
          expect(coldRoots).toContain(createdRoot);
        }
      } finally {
        cleanupRegisteredCheckouts();
      }
      if (createdRoot !== undefined) {
        expect(existsSync(dirname(createdRoot))).toBe(false);
        const worktrees = run("git", ["worktree", "list", "--porcelain"], repoRoot);
        expect(worktrees.status).toBe(0);
        expect(worktrees.stdout).not.toContain(createdRoot);
        if (realCreatedRoot !== undefined) {
          expect(worktrees.stdout).not.toContain(realCreatedRoot);
        }
      }
    },
    CLEANUP_MS,
  );
});
