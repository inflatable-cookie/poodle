import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { collectReleaseWorkflowFailures, collectTaskBoardFailures, releaseCertificateRunBlocks } from "./check-release-automation";
import { readNpmPublicationAuthority } from "./npm-publication";

const root = join(import.meta.dir, "..");
const release = readFileSync(join(root, ".github/workflows/release.yml"), "utf8");
const publication = readNpmPublicationAuthority(root);
const certificateBlocks = releaseCertificateRunBlocks(release);

test("accepts the certificate in a literal run block", () => {
  expect(collectReleaseWorkflowFailures(certificateBlocks.single, publication)).toEqual([]);
});

test("counts a second certificate invocation in a run block", () => {
  expect(collectReleaseWorkflowFailures(certificateBlocks.duplicate, publication).join("\n"))
    .toMatch(/exactly one Effigy certificate entry/);
});


test("requires the Rust generation checks and bounded QA board", () => {
  const manifest = readFileSync(join(root, "tasks/effigy.tasks.toml"), "utf8");
  expect(collectTaskBoardFailures(manifest)).toEqual([]);
  for (const [original, message] of [
    ['{ task = "ir:check" }', "ci:rust must run ir:check"],
    ['{ task = "catalogue:check" }', "ci:rust must run catalogue:check"],
    ['qa.run = "bun scripts/validation/run-board.ts qa:board"', "qa must execute"],
    ['"qa:board".run = [', "inventory must stay declared"],
  ]) {
    // Target the last occurrence: generated checks also appear in earlier boards.
    const position = manifest.lastIndexOf(original);
    expect(position).toBeGreaterThanOrEqual(0);
    const changed = manifest.slice(0, position) + manifest.slice(position + original.length);
    expect(collectTaskBoardFailures(changed).join("\n")).toContain(message);
  }
});
