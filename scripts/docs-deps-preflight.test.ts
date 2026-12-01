import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  DOCS_DEPS_HINT,
  docsDepsInstalled,
  runDocsDepsPreflight,
} from "./docs-deps-preflight.ts";

const plantRoots: string[] = [];

afterAll(() => {
  for (const root of plantRoots) {
    rmSync(root, { recursive: true, force: true });
  }
});

function initPlant(): string {
  const root = mkdtempSync(join(tmpdir(), "poodle-docs-deps-"));
  plantRoots.push(root);
  writeFileSync(join(root, "bun.lock"), "{}\n");
  return root;
}

describe("docs:check missing-deps preflight", () => {
  test("a checkout with the core package linked passes", () => {
    const root = initPlant();
    mkdirSync(join(root, "node_modules", "@inflatable-cookie", "poodle-core"), {
      recursive: true,
    });
    writeFileSync(
      join(root, "node_modules", "@inflatable-cookie", "poodle-core", "package.json"),
      '{"name":"@inflatable-cookie/poodle-core"}\n',
    );
    expect(docsDepsInstalled(root)).toBe(true);
    const result = runDocsDepsPreflight(root);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain(DOCS_DEPS_HINT);
  });

  test("a worktree without node_modules fails with the install hint", () => {
    const root = initPlant();
    expect(docsDepsInstalled(root)).toBe(false);

    const result = runDocsDepsPreflight(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(DOCS_DEPS_HINT);
    expect(result.stderr).toContain("bun install");
  });
});
