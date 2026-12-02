// g18.032 / spec 071: focused laws for the bounded, observable validation
// runner. A planted hang must name the child, be killed with its descendants
// and be reported as a process failure instead of waiting.

import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expand } from "../../test/browser-probe/run-all";

import { collectUnits, parseTaskGraph, readBounds, runBoard } from "./run-board";
import type { ValidationBounds } from "./run-board";

const roots: Array<string> = [];

afterAll(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "poodle-validation-runner-test-"));
  roots.push(root);
  return root;
}

const bounds = (overrides: Partial<ValidationBounds> = {}): ValidationBounds => ({
  boardTimeoutMs: 15 * 60 * 1000,
  childTimeoutMs: 5 * 60 * 1000,
  tasks: {},
  readyFiles: {},
  ...overrides,
});

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("validation board repository inventory", () => {
  const repoRoot = new URL("../..", import.meta.url).pathname;
  const nodes = parseTaskGraph(readFileSync(join(repoRoot, "tasks/effigy.tasks.toml"), "utf8"));
  const policy = readBounds(join(repoRoot, "quality/validation-bounds.json"));

  test("every owned unit executes exactly once and stays bounded", () => {
    const { units } = collectUnits(nodes, "qa:board", repoRoot, policy);
    const labels = units.map((unit) => unit.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const required of [
      "test:core",
      "test:core-build",
      "regressions:native",
      "test:web-pack-install",
    ]) {
      expect(
        units.some((unit) => unit.name === required),
        required,
      ).toBe(true);
    }
    for (const unit of units) {
      expect(unit.timeoutMs).toBeLessThanOrEqual(policy.childTimeoutMs);
      expect(unit.timeoutMs).toBeGreaterThan(0);
    }
  });

  test("expands every repository task and leaves no Effigy arguments in board commands", () => {
    for (const name of nodes.keys()) {
      const { units } = collectUnits(nodes, name, repoRoot, policy);
      for (const { command, env } of units) {
        for (const value of [command, ...Object.values(env)]) {
          expect(value, name).not.toMatch(/(?<!\$)\{[A-Za-z_][\w:-]*\}/);
        }
      }
    }
    const { units } = collectUnits(nodes, "qa:board", repoRoot, policy);
    const native = units.find((unit) => unit.name === "regressions:native");
    expect(native?.command.trimEnd()).toEndWith("--test headless_regressions");
  });

  test("browser probe inventory expands both engines", () => {
    const selectors = expand(nodes, "probes:browser:members");
    expect(selectors).toContain("test:drag-drop-browser-chromium");
    expect(selectors).toContain("test:drag-drop-browser-webkit");
    expect(selectors).not.toContain("test:drag-drop-browser");
  });

  test("the npm release gate is not the aggregate board", () => {
    const release = collectUnits(nodes, "release:web-certificate", repoRoot, policy);
    const labels = release.units.map((unit) => unit.label);
    expect(labels).toEqual(["release:web-admission", "release:web-archive"]);
  });

  test("ci:fresh delegates to the pinned-Bun runner for the required PR lanes", () => {
    const fresh = collectUnits(nodes, "ci:fresh", repoRoot, policy);
    expect(fresh.units.map((unit) => unit.command)).toEqual(["bun scripts/validation/fresh.ts"]);
    const ci = collectUnits(nodes, "ci", repoRoot, policy).units.map((unit) => unit.label);
    expect(ci).toContain("test:core");
  });
});

describe("validation board graph", () => {
  test("parses quoted keys, bare keys, string, array and inline-table shapes", () => {
    const nodes = parseTaskGraph(`
[tasks]
# comment
"a:one" = "echo one"
b = [
  { task = "a:one" },
  { run = 'echo two', env = { FOO = "{repo}/foo" } },
  "echo three", # String steps are run commands too.
]
"c:three" = { run = "echo three", env = { BAR = "baz" } }
`);
    expect(nodes.get("a:one")).toMatchObject({ kind: "command", command: "echo one" });
    expect(nodes.get("b")).toMatchObject({ kind: "composite" });
    expect(nodes.get("c:three")).toMatchObject({
      kind: "command",
      command: "echo three",
      env: { BAR: "baz" },
    });
    const composite = nodes.get("b");
    expect(composite?.kind === "composite" && composite.steps.length).toBe(3);
  });

  test("expands dotted composite tasks with discovery metadata", () => {
    const nodes = parseTaskGraph(`
[tasks]
leaf = "echo leaf"
"board".visibility = "public"
"board".group = "Validation"
"board".description = "Run the board"
"board".run = [{ task = "leaf" }, { run = "echo inline" }]
`);
    const { units } = collectUnits(nodes, "board", "/repo", bounds());
    expect(units.map((unit) => unit.command)).toEqual(["echo leaf", "echo inline"]);
  });

  test("expands browser probe lists with metadata into every leaf", () => {
    const nodes = parseTaskGraph(`
[tasks]
first = "echo first"
second = "echo second"
"group".visibility = "internal"
"group".run = [{ task = "first" }, { task = "second" }]
board = [{ task = "group" }]
`);
    expect(expand(nodes, "board")).toEqual(["first", "second"]);
    expect(() => expand(parseTaskGraph('[tasks]\nboard = [{ run = "true" }]'), "board")).toThrow(
      "every member must be a task reference",
    );
  });

  test("deduplicates transitive repeats and keeps first-occurrence order", () => {
    const nodes = parseTaskGraph(`
[tasks]
"leaf" = "echo leaf"
"left" = [{ task = "leaf" }, { run = "echo left" }]
"right" = [{ task = "leaf" }, { run = "echo right" }]
"board" = [{ task = "left" }, { task = "right" }]
`);
    const { units, reused } = collectUnits(nodes, "board", "/repo", bounds());
    const labels = units.map((unit) => unit.label);
    expect(labels).toEqual(["leaf", "left::echo left", "right::echo right"]);
    expect(reused).toEqual(["leaf"]);
  });

  test("fails rather than dropping unsupported steps", () => {
    for (const step of ['{ script = "skip me" }', "42", '{ run = "true", task = "other" }']) {
      const source = `[tasks]\nboard = [{ run = "true" }, ${step}]\n`;
      expect(() => parseTaskGraph(source)).toThrow(/board step 2.*run command or a task reference/);
    }
  });

  test("rejects unknown placeholders in commands and env, while preserving shell expansions", () => {
    const shell = 'echo "${USER}" {1..3}';
    const nodes = parseTaskGraph(`
[tasks]
shell = '${shell}'
command = 'echo {unexpected}'
environment = { run = 'true', env = { VALUE = '{unexpected}' } }
`);
    expect(collectUnits(nodes, "shell", "/repo", bounds()).units[0]?.command).toBe(shell);
    for (const task of ["command", "environment"]) {
      expect(() => collectUnits(nodes, task, "/repo", bounds())).toThrow(/unknown.*\{unexpected\}/);
    }
  });

  test("deduplicates inline commands only when their effective environments match", () => {
    const nodes = parseTaskGraph(`
[tasks]
board = [
  { run = "echo", env = { VALUE = "{repo}", OTHER = "ignored" } },
  { run = "echo", env = { VALUE = "different", OTHER = "ignored" } },
  { run = "echo", env = { OTHER = "ignored", VALUE = "/repo" } },
]
`);
    const { units, reused } = collectUnits(nodes, "board", "/repo", bounds());
    expect(units.map(({ env }) => env.VALUE)).toEqual(["/repo", "different"]);
    expect(reused).toHaveLength(1);
  });

  test("bounds come from policy per owned unit", () => {
    const nodes = parseTaskGraph('[tasks]\n"slow" = "echo slow"\n"board" = [{ task = "slow" }]\n');
    const { units } = collectUnits(
      nodes,
      "board",
      "/repo",
      bounds({ childTimeoutMs: 1000, tasks: { slow: 42 } }),
    );
    expect(units[0]?.timeoutMs).toBe(42);
  });

  test("keeps every env entry and substitutes {repo}", () => {
    const nodes = parseTaskGraph(
      '[tasks]\n"leaf" = { run = "true", env = { FIRST = "1", SECOND = "{repo}/out" } }\n"board" = [{ task = "leaf" }]\n',
    );
    const { units } = collectUnits(nodes, "board", "/repo", bounds());
    expect(units[0]?.env).toEqual({ FIRST: "1", SECOND: "/repo/out" });
  });
});

function killProcessGroupBestEffort(pid: number): void {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ESRCH") {
      throw error;
    }
  }
}

describe("validation board process lifecycle", () => {
  test.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const)(
    "%s kills the active child's group before exiting the runner",
    async (signal, expectedExit) => {
      const root = tempRoot();
      const pidsPath = join(root, "pids");
      const tasksPath = join(root, "tasks.toml");
      const command = `sleep 30 & echo "$$ $!" > "${pidsPath}"; wait`;
      await Bun.write(tasksPath, `[tasks]\nboard = ${JSON.stringify(command)}\n`);
      const runner = Bun.spawn(
        [
          process.execPath,
          join(import.meta.dir, "run-board.ts"),
          "--root",
          root,
          "--tasks",
          tasksPath,
          "board",
        ],
        { stdout: "ignore", stderr: "ignore" },
      );
      let groupPid: number | undefined;
      try {
        const startupDeadline = Date.now() + 8000;
        while (!existsSync(pidsPath) && runner.exitCode === null && Date.now() < startupDeadline) {
          await Bun.sleep(20);
        }
        const [shell, descendant] = readFileSync(pidsPath, "utf8").trim().split(" ").map(Number);
        if (shell === undefined || descendant === undefined || !(shell > 0 && descendant > 0)) {
          throw new Error("fixture did not report both process IDs");
        }
        groupPid = shell;
        runner.kill(signal);
        expect(await runner.exited).toBe(expectedExit);
        const exitDeadline = Date.now() + 2000;
        while (alive(descendant) && Date.now() < exitDeadline) {
          await Bun.sleep(20);
        }
        expect(alive(descendant)).toBe(false);
        groupPid = undefined;
      } finally {
        if (runner.exitCode === null) {
          runner.kill("SIGKILL");
        }
        if (groupPid !== undefined) {
          killProcessGroupBestEffort(groupPid);
        }
        await runner.exited;
      }
    },
    12_000,
  );

  test("a planted hang names the child and is killed with its descendants", async () => {
    const root = tempRoot();
    const pidFile = join(root, "hang.pid");
    const tasksPath = join(root, "tasks.toml");
    const boundsPath = join(root, "bounds.json");
    await Bun.write(
      tasksPath,
      [
        "[tasks]",
        `"hang" = "sleep 30 & echo $! > ${pidFile}; wait"`,
        `"board" = [{ task = "hang" }]`,
        "",
      ].join("\n"),
    );
    await Bun.write(
      boundsPath,
      JSON.stringify({
        boardTimeoutMs: 10_000,
        childTimeoutMs: 1500,
        tasks: {},
        // Arm the 1500ms child bound only once the planted shell has written
        // its pid file. On a loaded host `bash -lc` can still be starting when
        // the bound fires, which measured process start instead of the hang.
        readyFiles: { hang: pidFile },
      }),
    );
    const child = Bun.spawn(
      [
        "bun",
        "scripts/validation/run-board.ts",
        "--root",
        root,
        "--tasks",
        tasksPath,
        "--bounds",
        boundsPath,
        "--json",
        "board",
      ],
      { cwd: process.cwd(), stdout: "pipe", stderr: "pipe" },
    );
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(exitCode).toBe(1);
    expect(stderr).toContain("hang");
    expect(stderr).toContain("killed after");
    expect(stderr).toContain("child bound");
    expect(existsSync(pidFile)).toBe(true);
    const grandchildPid = Number(readFileSync(pidFile, "utf8").trim());
    expect(Number.isSafeInteger(grandchildPid)).toBe(true);
    expect(alive(grandchildPid)).toBe(false);
    const summary = JSON.parse(stdout);
    expect(summary.schema).toBe("poodle.validation-board.v1");
    expect(summary.ok).toBe(false);
    expect(summary.failure).toContain("hang");
    expect(summary.units[0]?.status).toBe("timeout");
  });

  test("a task that never signals readiness is still killed and named", async () => {
    const root = tempRoot();
    const neverReady = join(root, "never.ready");
    const tasksPath = join(root, "tasks.toml");
    const boundsPath = join(root, "bounds.json");
    await Bun.write(
      tasksPath,
      ["[tasks]", `"hang" = "sleep 30"`, `"board" = [{ task = "hang" }]`, ""].join("\n"),
    );
    await Bun.write(
      boundsPath,
      JSON.stringify({
        boardTimeoutMs: 1500,
        childTimeoutMs: 60_000,
        tasks: {},
        readyFiles: { hang: neverReady },
      }),
    );
    const child = Bun.spawn(
      [
        "bun",
        "scripts/validation/run-board.ts",
        "--root",
        root,
        "--tasks",
        tasksPath,
        "--bounds",
        boundsPath,
        "--json",
        "board",
      ],
      { cwd: process.cwd(), stdout: "pipe", stderr: "pipe" },
    );
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(exitCode).toBe(1);
    expect(stderr).toContain("hang");
    expect(stderr).toContain("signalled readiness");
    expect(existsSync(neverReady)).toBe(false);
    const summary = JSON.parse(stdout);
    expect(summary.ok).toBe(false);
    expect(summary.failure).toContain("hang");
    expect(summary.units[0]?.status).toBe("board-timeout");
  });

  test("the board cap stops the run and reports the ceiling", async () => {
    const nodes = parseTaskGraph('[tasks]\n"hang" = "sleep 30"\n"board" = [{ task = "hang" }]\n');
    const summary = await runBoard({
      nodes,
      selector: "board",
      root: process.cwd(),
      bounds: bounds({ boardTimeoutMs: 800, childTimeoutMs: 60_000 }),
      log: () => {},
    });
    expect(summary.ok).toBe(false);
    expect(summary.failure).toContain("hang");
    expect(summary.units[0]?.status).toBe("board-timeout");
    expect(summary.elapsedMs).toBeLessThan(10_000);
  });

  test("a passing board reports reused work and the slowest leaves", async () => {
    const nodes = parseTaskGraph(`
[tasks]
"shared" = "true"
"board" = [{ task = "shared" }, { run = "true" }, { task = "shared" }]
`);
    const summary = await runBoard({
      nodes,
      selector: "board",
      root: process.cwd(),
      bounds: bounds({ boardTimeoutMs: 10_000, childTimeoutMs: 5000 }),
      log: () => {},
    });
    expect(summary.ok).toBe(true);
    expect(summary.reused).toEqual(["shared"]);
    expect(summary.slowest.length).toBeGreaterThan(0);
    expect(summary.schema).toBe("poodle.validation-board.v1");
  });
});

test("rejects cycles while allowing shared composites", () => {
  const cyclic = parseTaskGraph('[tasks]\na = [{ task = "b" }]\nb = [{ task = "a" }]');
  expect(() => collectUnits(cyclic, "a", "/repo", bounds())).toThrow("a -> b -> a");
  const shared = parseTaskGraph(
    '[tasks]\nleaf = "true"\ngroup = [{ task = "leaf" }]\nboard = [{ task = "group" }, { task = "group" }]',
  );
  expect(collectUnits(shared, "board", "/repo", bounds()).reused).toEqual(["leaf"]);
});

test("rejects malformed policy entries", async () => {
  const path = join(tempRoot(), "bounds.json");
  for (const value of [
    null,
    [],
    { boardTimeoutMs: 0 },
    { childTimeoutMs: "1" },
    { tasks: { x: -1 } },
    { tasks: [] },
    { readyFiles: { x: "" } },
    { typo: 1 },
  ]) {
    await Bun.write(path, JSON.stringify(value));
    expect(() => readBounds(path)).toThrow();
  }
  await Bun.write(path, JSON.stringify({ tasks: { x: 10 }, readyFiles: { x: "/tmp/ready" } }));
  expect(readBounds(path).tasks.x).toBe(10);
});

test("CLI rejects unknown flags, missing option values and extra selectors", async () => {
  for (const args of [
    ["--bogus", "board"],
    ["--root", "--json", "board"],
    ["one", "two"],
  ]) {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "run-board.ts"), ...args], {
      stdout: "ignore",
      stderr: "pipe",
    });
    const stderr = await new Response(child.stderr).text();
    expect(await child.exited).not.toBe(0);
    expect(stderr).toMatch(/unknown option|requires a value|exactly one/);
  }
});
