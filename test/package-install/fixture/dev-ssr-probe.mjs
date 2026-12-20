import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";

const source = await readFile(new URL("./DevSsrPage.svelte", import.meta.url), "utf8");
const { js } = compile(source, { filename: "DevSsrPage.svelte", generate: "server", dev: true });
await writeFile(new URL("./DevSsrPage.server.mjs", import.meta.url), js.code);
const { default: Page } = await import("./DevSsrPage.server.mjs");
const { body, head } = render(Page);

for (const element of [
  "<span>Button element</span>",
  "<p>Paragraph</p>",
  "<li>List item</li>",
  "<td>Table cell</td>",
  "<p>Custom table cell content</p>",
]) {
  assert.ok(body.includes(element), `Missing consumer markup: ${element}`);
}
assert.doesNotMatch(body + head, /node_invalid_placement_ssr/);
