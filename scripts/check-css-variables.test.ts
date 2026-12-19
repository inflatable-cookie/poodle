/**
 * Planted coverage for the CSS custom property gate.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, test } from "bun:test";

import { runCssVariableGate } from "./check-css-variables.ts";

const tempRoots: Array<string> = [];

function fixtureRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "poodle-css-vars-"));
  tempRoots.push(root);
  return root;
}

function writeFile(root: string, relative: string, content: string): void {
  const full = path.join(root, relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

afterAll(() => {
  for (const root of tempRoots) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("fails on an undefined var(--poodle-*) even when it has a fallback", () => {
  const root = fixtureRepo();
  writeFile(
    root,
    "packages/core/src/styles/button.css",
    ".poodle-button { gap: var(--poodle-space-stack-xs, 0.25rem); }\n",
  );
  const result = runCssVariableGate(root);
  expect(result.status).not.toBe(0);
  expect(result.output).toContain("packages/core/src/styles/button.css:1");
  expect(result.output).toContain("--poodle-space-stack-xs");
  expect(result.output).toContain("no definition");
});

test("fails when an intentional override hook lacks a fallback", () => {
  const root = fixtureRepo();
  writeFile(
    root,
    "packages/core/src/styles/spinner.css",
    [
      ".poodle-spinner__dot {",
      "  width: var(--poodle-spinner-dot-size);",
      "  color: var(--poodle-recipe-spinner-color);",
      "}",
      "",
    ].join("\n"),
  );
  const result = runCssVariableGate(root);
  expect(result.status).not.toBe(0);
  expect(result.output).toContain("packages/core/src/styles/spinner.css:2");
  expect(result.output).toContain("--poodle-spinner-dot-size");
  expect(result.output).toContain("packages/core/src/styles/spinner.css:3");
  expect(result.output).toContain("--poodle-recipe-spinner-color");
  expect(result.output).toContain("override hook must specify a fallback");
});

test("accepts inline definitions from Svelte, React, and TypeScript and hooks with fallbacks", () => {
  const root = fixtureRepo();
  writeFile(
    root,
    "packages/core/src/styles/widget.css",
    [
      "/* var(--poodle-ignored-in-comment) */",
      ".poodle-widget {",
      "  --poodle-widget-base: 1rem;",
      "  gap: var(--poodle-widget-base);",
      "  width: var(--poodle-from-svelte);",
      "  height: var(--poodle-from-react);",
      "  padding: var(--poodle-from-set-property);",
      "  margin: var(--poodle-from-directive);",
      "  color: var(--poodle-recipe-widget-text, currentColor);",
      "  z-index: var(--poodle-tree-drop-depth, 0);",
      "}",
      "",
    ].join("\n"),
  );
  writeFile(
    root,
    "packages/svelte/components/src/Widget.svelte",
    `<div style="--poodle-from-svelte: 2rem" style:--poodle-from-directive="3rem"></div>\n`,
  );
  writeFile(
    root,
    "packages/react/components/src/Widget.tsx",
    `export const Widget = () => <div style={{ "--poodle-from-react": "2rem" }} />;\n`,
  );
  writeFile(
    root,
    "packages/core/src/widget.ts",
    `export function apply(el: HTMLElement) { el.style.setProperty("--poodle-from-set-property", "1rem"); }\n`,
  );
  const result = runCssVariableGate(root);
  expect(result.status).toBe(0);
});
