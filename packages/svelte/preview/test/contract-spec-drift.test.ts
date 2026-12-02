import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  WEB_ONLY,
  WEB_ONLY_GLOBAL,
  contractSpecDrift,
  contractSpecDriftErrors,
  isWebOnly,
} from "../scripts/contract-spec-drift.ts";

const tempDirs: string[] = [];

function makeFixtureDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("contract-spec-drift WEB_ONLY register", () => {
  it("keeps every exemption keyed with a reason, global or slug-scoped", () => {
    const scopes = Object.keys(WEB_ONLY);
    expect(scopes).toContain(WEB_ONLY_GLOBAL);
    expect(scopes.length).toBeGreaterThan(1);

    for (const [scope, props] of Object.entries(WEB_ONLY)) {
      expect(scope === WEB_ONLY_GLOBAL || /^[a-z0-9-]+$/.test(scope)).toBe(true);
      expect(Object.keys(props).length).toBeGreaterThan(0);
      for (const [prop, reason] of Object.entries(props)) {
        expect(prop.length).toBeGreaterThan(0);
        expect(reason.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("applies a global exemption to every component", () => {
    expect(isWebOnly("button", "className")).toBe(true);
    expect(isWebOnly("text-input", "className")).toBe(true);
    expect(isWebOnly("model-connection-picker", "className")).toBe(true);
  });

  it("does not leak a slug-scoped exemption to other components", () => {
    expect(isWebOnly("model-connection-picker", "defaultValue")).toBe(true);
    expect(isWebOnly("model-connection-setup", "defaultValue")).toBe(true);
    expect(isWebOnly("text-input", "defaultValue")).toBe(false);
    expect(isWebOnly("select", "defaultValue")).toBe(false);
    expect(isWebOnly("button", "defaultValue")).toBe(false);
  });
});

describe("contract-spec-drift table discovery and negative gates", () => {
  it("parses a planted alternate-heading prop table and catches a missing Spec field", () => {
    const contractsDir = makeFixtureDir("poodle-spec-contracts-");
    const specsDir = makeFixtureDir("poodle-spec-rust-");

    writeFileSync(
      path.join(contractsDir, "sample-card.md"),
      `# SampleCard

## Props

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| \`title\` | \`string\` | \`""\` | card title |
| \`plantedGap\` | \`boolean\` | \`false\` | missing on Spec |
`,
    );
    writeFileSync(
      path.join(specsDir, "sample_card.rs"),
      `pub struct SampleCardSpec {
    pub title: String,
}
`,
    );

    const result = contractSpecDrift({
      contractsDir,
      specDirs: [specsDir],
      components: [{ slug: "sample-card", displayName: "SampleCard" }],
      noSpec: {},
      openGaps: {},
    });

    expect(result.checked).toBe(1);
    expect(result.errors).toEqual([]);
    expect(result.findings).toEqual([{ slug: "sample-card", missing: ["plantedGap"] }]);
  });

  it("fails visibly on an unexpected missing Rust Spec struct", () => {
    const contractsDir = makeFixtureDir("poodle-spec-contracts-");
    const specsDir = makeFixtureDir("poodle-spec-rust-");

    writeFileSync(
      path.join(contractsDir, "orphan-widget.md"),
      `# OrphanWidget

## Props

| Prop | Type | Default |
| --- | --- | --- |
| \`label\` | \`string\` | \`""\` |
`,
    );

    const result = contractSpecDrift({
      contractsDir,
      specDirs: [specsDir],
      components: [{ slug: "orphan-widget", displayName: "OrphanWidget" }],
      noSpec: {},
      openGaps: {},
    });

    expect(result.checked).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("missing Rust spec struct OrphanWidgetSpec");
    expect(contractSpecDriftErrors(result)).toEqual(result.errors);
  });

  it("fails visibly when a portable contract has no parseable prop table", () => {
    const contractsDir = makeFixtureDir("poodle-spec-contracts-");
    const specsDir = makeFixtureDir("poodle-spec-rust-");

    writeFileSync(
      path.join(contractsDir, "broken-table.md"),
      `# BrokenTable

## Props

No markdown prop table here.
`,
    );
    writeFileSync(
      path.join(specsDir, "broken_table.rs"),
      `pub struct BrokenTableSpec {
    pub label: String,
}
`,
    );

    const result = contractSpecDrift({
      contractsDir,
      specDirs: [specsDir],
      components: [{ slug: "broken-table", displayName: "BrokenTable" }],
      noSpec: {},
      openGaps: {},
    });

    expect(result.checked).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("no parseable props table found");
  });

  it("distinguishes intentional NO_SPEC exclusions from stale ones", () => {
    const contractsDir = makeFixtureDir("poodle-spec-contracts-");
    const specsDir = makeFixtureDir("poodle-spec-rust-");

    writeFileSync(path.join(contractsDir, "web-only.md"), "# WebOnly\n");
    writeFileSync(
      path.join(specsDir, "web_only.rs"),
      `pub struct WebOnlySpec {
    pub label: String,
}
`,
    );

    const stale = contractSpecDrift({
      contractsDir,
      specDirs: [specsDir],
      components: [{ slug: "web-only", displayName: "WebOnly" }],
      noSpec: { "web-only": "web only" },
      openGaps: {},
    });

    expect(stale.errors).toHaveLength(1);
    expect(stale.errors[0]).toContain('stale NO_SPEC entry "web-only"');
  });
});
