import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { parseTaskGraph } from "../../scripts/validation/run-board";
import { check, deadline, failureCount, rewindFailures, selectedEngines } from "./index";
import { requireMountElement } from "./mount-element";
import { expand } from "./run-all";
import { createProbeViteConfig } from "./vite-config";

const graph = (lines: string) => parseTaskGraph(`[tasks]\n${lines}`);

/**
 * Installs `value` as a global for one test. The returned function puts back
 * whatever the global was, or removes it if there was none.
 */
function stubGlobal(name: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return () => {
    if (original) {
      Object.defineProperty(globalThis, name, original);
    } else {
      Reflect.deleteProperty(globalThis, name);
    }
  };
}

/** The message a rejected promise carries, or a marker when it resolved. */
function rejectionMessage(work: Promise<unknown>): Promise<string> {
  return work.then(
    () => "resolved",
    (error: unknown) => (error instanceof Error ? error.message : "not an Error"),
  );
}

describe("expand: cycle detection", () => {
  test("flattens nested lists into their command leaves, in order", () => {
    const nodes = graph(`
leaf-a = "echo a"
leaf-b = "echo b"
"inner".run = [{ task = "leaf-a" }, { task = "leaf-b" }]
"outer".run = [{ task = "inner" }, { task = "leaf-a" }]
`);
    expect(expand(nodes, "outer")).toEqual(["leaf-a", "leaf-b", "leaf-a"]);
  });

  test("a shared member is repeated, not reported as a cycle", () => {
    const nodes = graph(`
shared = "echo shared"
"left".run = [{ task = "shared" }]
"right".run = [{ task = "shared" }]
"both".run = [{ task = "left" }, { task = "right" }]
`);
    expect(expand(nodes, "both")).toEqual(["shared", "shared"]);
  });

  test("a list that names itself fails with the loop it closes", () => {
    const nodes = graph(`"loop".run = [{ task = "loop" }]`);
    expect(() => expand(nodes, "loop")).toThrow("Task list cycle: loop -> loop");
  });

  test("a two-list loop names every list in the chain", () => {
    const nodes = graph(`
"a".run = [{ task = "b" }]
"b".run = [{ task = "a" }]
`);
    expect(() => expand(nodes, "a")).toThrow("Task list cycle: a -> b -> a");
  });

  test("a loop entered part way down names the chain from the entry point", () => {
    const nodes = graph(`
"a".run = [{ task = "b" }]
"b".run = [{ task = "c" }]
"c".run = [{ task = "b" }]
`);
    expect(() => expand(nodes, "a")).toThrow("Task list cycle: a -> b -> c -> b");
  });

  test("an unknown member still fails by name", () => {
    const nodes = graph(`"a".run = [{ task = "missing" }]`);
    expect(() => expand(nodes, "a")).toThrow("Unknown task missing");
  });
});

describe("selectedEngines", () => {
  const originalArgv = process.argv;

  /** Replaces any `--browser=` flag the test runner was given with `extra`. */
  function withArgs(...extra: Array<string>): void {
    process.argv = [...originalArgv.filter((arg) => !arg.startsWith("--browser=")), ...extra];
  }

  afterEach(() => {
    process.argv = originalArgv;
  });

  test("selects both engines without the flag", () => {
    withArgs();
    expect(selectedEngines().map(([name]) => name)).toEqual(["chromium", "webkit"]);
  });

  test("selects only the engine the flag names", () => {
    withArgs("--browser=webkit");
    expect(selectedEngines().map(([name]) => name)).toEqual(["webkit"]);
  });

  test("rejects an engine it does not know", () => {
    withArgs("--browser=firefox");
    expect(() => selectedEngines()).toThrow("Unknown --browser=firefox");
  });
});

describe("failure counting", () => {
  beforeEach(() => {
    spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    mock.restore();
  });

  test("counts only failed checks and rewinds to an earlier count", () => {
    const before = failureCount();
    check("passes", true);
    expect(failureCount()).toBe(before);

    check("fails", false, "with detail");
    check("fails again", false);
    expect(failureCount()).toBe(before + 2);

    rewindFailures(before);
    expect(failureCount()).toBe(before);
  });
});

describe("deadline", () => {
  test("resolves with the work's value when it settles in time", async () => {
    expect(await deadline(1000, "too slow", Promise.resolve(7))).toBe(7);
  });

  test("rejects with its message when the work outlives the deadline", async () => {
    const message = await rejectionMessage(deadline(10, "too slow", new Promise(() => {})));
    expect(message).toBe("too slow");
  });

  test("passes the work's own rejection through", async () => {
    const message = await rejectionMessage(
      deadline(1000, "too slow", Promise.reject(new Error("boom"))),
    );
    expect(message).toBe("boom");
  });
});

describe("requireMountElement", () => {
  const restores: Array<() => void> = [];

  afterEach(() => {
    for (const restore of restores.splice(0)) {
      restore();
    }
  });

  test("returns the mount element when the fixture has it", () => {
    restores.push(
      stubGlobal("document", {
        getElementById: (id: string) => (id === "present" ? { id } : null),
      }),
    );
    expect(requireMountElement("present").id).toBe("present");
  });

  test("names the missing mount element", () => {
    restores.push(stubGlobal("document", { getElementById: () => null }));
    expect(() => requireMountElement("missing")).toThrow("#missing mount element");
  });
});

const CORE_STYLES = "@inflatable-cookie/poodle-core/styles";
const CORE_INDEX = String(/^@inflatable-cookie\/poodle-core$/);
const CORE_INTERNAL = String(/^@inflatable-cookie\/poodle-core\/internal$/);
const TOKEN_STYLES = "@inflatable-cookie/poodle-core/tokens/styles.css";

/** The `find` keys of the aliases a fixture config would apply, in order. */
function aliasKeys(options?: Parameters<typeof createProbeViteConfig>[1]): Array<string> {
  return createProbeViteConfig(import.meta.url, options).resolve.alias.map(({ find }) =>
    String(find),
  );
}

describe("createProbeViteConfig", () => {
  test("serves the calling fixture's own directory, on a fixed loopback host", () => {
    const config = createProbeViteConfig(import.meta.url);
    expect(config.root).toBe(fileURLToPath(new URL(".", import.meta.url)));
    expect(config.server).toEqual({ host: "127.0.0.1", strictPort: true });
  });

  test("aliases only the core package by default", () => {
    expect(aliasKeys()).toEqual([CORE_STYLES, CORE_INDEX, CORE_INTERNAL]);
  });

  test("token styles come first, and fixture aliases follow the core ones", () => {
    const { alias } = createProbeViteConfig(import.meta.url, {
      tokenStyles: true,
      aliases: [{ find: "fixture-only", replacement: "/fixture/path" }],
    }).resolve;
    expect(alias.map(({ find }) => String(find))).toEqual([
      TOKEN_STYLES,
      CORE_STYLES,
      CORE_INDEX,
      CORE_INTERNAL,
      "fixture-only",
    ]);
    expect(alias[0]?.replacement).toEndWith("generated/css/poodle-tokens.css");
    expect(alias[3]?.replacement).toBe(
      fileURLToPath(new URL("../../packages/core/src/internal.ts", import.meta.url)),
    );
    expect(alias[4]?.replacement).toBe("/fixture/path");
  });
});
