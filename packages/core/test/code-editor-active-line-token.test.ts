import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

const editorCss = readFileSync(new URL("../src/styles/code-editor.css", import.meta.url), "utf8");
const tokenCss = readFileSync(
  new URL("../src/tokens/generated/css/poodle-tokens.css", import.meta.url),
  "utf8",
);

function backgroundRoleForSelector(css: string, selector: string): string | undefined {
  const stripped = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^@import\s+[^;]+;\s*$/gm, "");
  let resolved: string | undefined;
  for (const block of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (block[1] ?? "")
      .split(",")
      .map((entry) => entry.trim().replace(/\s+/g, " "));
    if (!selectors.includes(selector)) continue;
    const match = (block[2] ?? "").match(/(?:^|;)\s*background\s*:\s*([^;]+)/);
    if (match?.[1]) resolved = match[1].trim();
  }
  return resolved;
}

describe("code-editor active line token", () => {
  test("active line and gutter use the same selection role", () => {
    const gutterBg = backgroundRoleForSelector(
      editorCss,
      ".poodle-code-editor__viewport .cm-activeLineGutter",
    );
    const lineBg = backgroundRoleForSelector(
      editorCss,
      ".poodle-code-editor__viewport .cm-activeLine",
    );

    expect(gutterBg).toBeDefined();
    expect(lineBg).toBe(gutterBg);

    const roleVar = gutterBg?.match(/^var\((--poodle-style-selection-[\w-]+)\)$/)?.[1];
    expect(roleVar).toBeDefined();
    expect(tokenCss).toContain(`${roleVar}:`);
  });
});
