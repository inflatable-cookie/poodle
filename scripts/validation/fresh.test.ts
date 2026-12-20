import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { activatePinnedBun } from "../pinned-bun";
import { run, runCapture } from "../../test/package-install/command";
import { pathWithPinnedBun, pinnedBunVersion } from "./fresh";

const roots: Array<string> = [];
const version = "1.4.2";

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "poodle-fresh-test-"));
  roots.push(root);
  const bin = join(root, "bin");
  const scratch = join(root, "scratch");
  mkdirSync(bin);
  mkdirSync(scratch);
  writeFileSync(join(root, "package.json"), JSON.stringify({ packageManager: `bun@${version}` }));
  const env = { ...process.env, PATH: [bin, process.env.PATH].join(delimiter) };
  return { root, bin, scratch, env };
}

function executable(path: string, script: string): void {
  writeFileSync(path, `#!/bin/sh\nset -eu\n${script}\n`, { mode: 0o755 });
}

describe("ci:fresh pinned Bun", () => {
  test("reads an exact bun@x.y.z packageManager pin", () => {
    expect(pinnedBunVersion(JSON.stringify({ packageManager: "bun@1.4.2" }))).toBe("1.4.2");
  });

  test("refuses a missing, ranged or non-Bun pin", () => {
    for (const manager of [undefined, "bun@^1.4.2", "bun@1.4", "npm@10.0.0"]) {
      expect(() => pinnedBunVersion(JSON.stringify({ packageManager: manager }))).toThrow(
        /exact bun@x\.y\.z/,
      );
    }
  });

  test("the repository pins an exact Bun", () => {
    const root = join(import.meta.dir, "..", "..");
    expect(pinnedBunVersion(readFileSync(join(root, "package.json"), "utf8"))).toMatch(
      /^\d+\.\d+\.\d+$/,
    );
  });

  test("keeps PATH when its Bun already matches the pin", () => {
    const { bin, scratch, env } = fixture();
    executable(join(bin, "bun"), `test "$*" = "--version" && echo ${version}`);
    expect(pathWithPinnedBun(version, scratch, env)).toBe(env.PATH);
    expect(readdirSync(scratch)).toEqual([]);
  });

  test("resolves the pinned binary and places both Bun commands first on PATH", () => {
    const { bin, scratch, env } = fixture();
    const pinned = join(bin, "pinned-bun");
    executable(join(bin, "bun"), 'test "$*" = "--version" && echo 0.0.1');
    executable(pinned, `test "$*" = "--version" && echo ${version}`);
    executable(join(bin, "bunx"), `test "$1" = bun@${version} && echo "$PINNED_BUN_FIXTURE"`);
    const path = pathWithPinnedBun(version, scratch, { ...env, PINNED_BUN_FIXTURE: pinned });
    expect(path).toBe([scratch, env.PATH].join(delimiter));
    expect(readlinkSync(join(scratch, "bun"))).toBe(pinned);
    expect(readlinkSync(join(scratch, "bunx"))).toBe(pinned);
  });

  test("fetches the pinned Bun once for child processes and announces it", () => {
    const { root, bin, env } = fixture();
    const pinned = join(bin, "pinned-bun");
    executable(join(bin, "bun"), 'test "$*" = "--version" && echo 0.0.1');
    executable(pinned, `test "$*" = "--version" && echo ${version}`);
    executable(join(bin, "bunx"), `test "$1" = bun@${version} && echo "$PINNED_BUN_FIXTURE"`);
    const activeEnv = { ...env, PINNED_BUN_FIXTURE: pinned };
    const lines: Array<string> = [];
    const spy = spyOn(console, "log").mockImplementation((...args: Array<unknown>) => {
      lines.push(args.map(String).join(" "));
    });
    const activation = (() => {
      try {
        return activatePinnedBun({ label: "release:test", repoRoot: root, env: activeEnv });
      } finally {
        spy.mockRestore();
      }
    })();
    try {
      expect(activation.fetched).toBe(true);
      expect(activation.hostVersion).toBe("0.0.1");
      expect(activeEnv.PATH).toBe(activation.path);
      const scratch = activeEnv.PATH?.split(delimiter)[0] ?? "";
      expect(readlinkSync(join(scratch, "bun"))).toBe(pinned);
      expect(readlinkSync(join(scratch, "bunx"))).toBe(pinned);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(`using pinned Bun ${version}`);
      expect(lines[0]).toContain("0.0.1");
    } finally {
      const scratch = activeEnv.PATH?.split(delimiter)[0] ?? "";
      activation.cleanup();
      expect(existsSync(scratch)).toBe(false);
    }
  });

  test("uses a matching PATH Bun without downloading and announces it", () => {
    const { root, bin, env } = fixture();
    executable(join(bin, "bun"), `test "$*" = "--version" && echo ${version}`);
    executable(join(bin, "bunx"), "exit 1");
    const activeEnv = { ...env };
    const lines: Array<string> = [];
    const spy = spyOn(console, "log").mockImplementation((...args: Array<unknown>) => {
      lines.push(args.map(String).join(" "));
    });
    const activation = (() => {
      try {
        return activatePinnedBun({ label: "release:test", repoRoot: root, env: activeEnv });
      } finally {
        spy.mockRestore();
      }
    })();
    try {
      expect(activation.fetched).toBe(false);
      expect(activation.hostVersion).toBe(version);
      expect(activeEnv.PATH).toBe(env.PATH);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(`using pinned Bun ${version}`);
    } finally {
      activation.cleanup();
    }
  });

  test("fails clearly instead of falling back when the pinned Bun cannot be fetched", () => {
    const { root, bin, env } = fixture();
    executable(join(bin, "bun"), 'test "$*" = "--version" && echo 0.0.1');
    executable(join(bin, "bunx"), 'echo "network unavailable" >&2; exit 1');
    const activeEnv = { ...env };
    expect(() =>
      activatePinnedBun({ label: "release:test", repoRoot: root, env: activeEnv }),
    ).toThrow(
      new RegExp(
        `could not fetch pinned Bun ${version.replaceAll(".", "\\.")}.*refusing to fall back to PATH`,
      ),
    );
    expect(activeEnv.PATH).toBe(env.PATH);
  });

  test("children spawned via command helpers inherit the pinned Bun PATH", async () => {
    const { root, bin, env } = fixture();
    const pinned = join(bin, "pinned-bun");
    const log = join(root, "bun-log.txt");
    executable(join(bin, "bun"), 'test "$*" = "--version" && echo 0.0.1');
    executable(
      pinned,
      `if [ "$1" = "--version" ]; then echo ${version}; else echo "$*" > '${log}'; fi`,
    );
    executable(join(bin, "bunx"), `test "$1" = bun@${version} && echo "$PINNED_BUN_FIXTURE"`);
    const previousPath = process.env.PATH;
    const previousPinned = process.env.PINNED_BUN_FIXTURE;
    const previousMarker = process.env.POODLE_PINNED_BUN_ACTIVE;
    process.env.PATH = env.PATH;
    process.env.PINNED_BUN_FIXTURE = pinned;
    delete process.env.POODLE_PINNED_BUN_ACTIVE;
    const spy = spyOn(console, "log").mockImplementation(() => {});
    let activation: ReturnType<typeof activatePinnedBun> | undefined;
    try {
      activation = activatePinnedBun({ label: "release:test", repoRoot: root });
      expect((await runCapture(["bun", "--version"], root)).trim()).toBe(version);
      await run(["bun", "record"], root);
      expect(readFileSync(log, "utf8")).toContain("record");
    } finally {
      activation?.cleanup();
      spy.mockRestore();
      if (previousPath === undefined) {
        delete process.env.PATH;
      } else {
        process.env.PATH = previousPath;
      }
      if (previousPinned === undefined) {
        delete process.env.PINNED_BUN_FIXTURE;
      } else {
        process.env.PINNED_BUN_FIXTURE = previousPinned;
      }
      if (previousMarker === undefined) {
        delete process.env.POODLE_PINNED_BUN_ACTIVE;
      } else {
        process.env.POODLE_PINNED_BUN_ACTIVE = previousMarker;
      }
    }
  });
});

test.each([false, true])("ci:fresh checks Git status after CI (dirties tree: %s)", (dirty) => {
  const { root, bin, env } = fixture();
  const repo = join(root, "repo");
  mkdirSync(repo);
  const git = (...args: Array<string>) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
  writeFileSync(join(repo, "package.json"), JSON.stringify({ packageManager: `bun@${version}` }));
  git("init", "-q");
  git("add", "package.json");
  git("-c", "user.name=fixture", "-c", "user.email=fixture@example.com", "commit", "-qm", "init");
  executable(
    join(bin, "bun"),
    `if [ "$*" = "--version" ]; then echo ${version}; else test "$*" = "install --frozen-lockfile"; fi`,
  );
  executable(join(bin, "effigy"), `test "$*" = "ci"\n${dirty ? "touch generated.txt" : ":"}`);
  const result = spawnSync(process.execPath, [join(import.meta.dir, "fresh.ts")], {
    cwd: repo,
    env,
    encoding: "utf8",
  });
  expect(result.status, result.stderr).toBe(dirty ? 1 : 0);
  if (dirty) {
    expect(result.stderr).toContain("?? generated.txt");
  }
});
