import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  NATIVE_VALUE_EXTENSIONS,
  RUST_VALUE_SPELLING,
  VALUE_DOMAIN_BASELINE,
  contractValueDomainDrift,
  unresolvedTypeKey,
  valueDomainFindingKey,
  valueDomainRatchet,
  type ValueDomainFinding,
} from "../scripts/contract-value-domain-drift.ts";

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

describe("value-domain drift ratchet", () => {
  it("matches the live inventory with zero structural errors", () => {
    const live = contractValueDomainDrift();
    expect(live.errors).toEqual([]);
    const ratchet = valueDomainRatchet(live);
    expect(ratchet.fresh).toEqual([]);
    expect(ratchet.stale).toEqual([]);
    expect(ratchet.live).toHaveLength(VALUE_DOMAIN_BASELINE.size);
  });

  it("resolves UpdatePresence from packages/core when docs do not restate it", () => {
    const live = contractValueDomainDrift();
    expect(live.unresolved).toEqual([]);
    expect(live.findings.filter((finding) => finding.slug === "update-center")).toEqual([]);
  });

  it("fails on a planted finding that is not in the baseline", () => {
    const live = contractValueDomainDrift();
    const planted: ValueDomainFinding = {
      slug: "button",
      prop: "plantedTone",
      side: "ts",
      classification: "impl-wider",
      contract: ["default"],
      impl: ["default", "planted"],
      onlyContract: [],
      onlyImpl: ["planted"],
    };
    const ratchet = valueDomainRatchet({
      findings: [...live.findings, planted],
      unresolved: live.unresolved,
    });
    expect(ratchet.fresh).toEqual([valueDomainFindingKey(planted)]);
  });

  it("fails when a baseline key disappears", () => {
    const live = contractValueDomainDrift();
    const dropped = live.findings[0];
    expect(dropped).toBeDefined();
    const ratchet = valueDomainRatchet({
      findings: live.findings.filter((finding) => finding !== dropped),
      unresolved: live.unresolved,
    });
    expect(ratchet.stale).toEqual([valueDomainFindingKey(dropped!)]);
  });

  it("keys unresolved types separately from enumerated drift", () => {
    expect(
      unresolvedTypeKey({
        slug: "dock-region",
        prop: "edge",
        typeName: "DockEdge",
        cell: "`DockEdge`",
      }),
    ).toBe("unresolved|dock-region|edge|DockEdge");
  });

  it("keeps language spelling and native extension registers explicitly reasoned", () => {
    for (const props of Object.values(RUST_VALUE_SPELLING)) {
      for (const entry of Object.values(props)) {
        expect(Object.keys(entry.map).length).toBeGreaterThan(0);
        expect(entry.reason.trim().length).toBeGreaterThan(0);
      }
    }
    for (const props of Object.values(NATIVE_VALUE_EXTENSIONS)) {
      for (const entry of Object.values(props)) {
        expect(entry.extraRustValues.length).toBeGreaterThan(0);
        expect(entry.reason.trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe("value-domain drift table discovery and negative gates", () => {
  it("parses a planted alternate-heading table and catches TS and Rust value-domain drift", () => {
    const contractsDir = makeFixtureDir("poodle-vd-contracts-");
    const svelteDir = makeFixtureDir("poodle-vd-svelte-");
    const rustDir = makeFixtureDir("poodle-vd-rust-");

    writeFileSync(
      path.join(contractsDir, "sample-chip.md"),
      `# SampleChip

## Props

| Prop | Type | Default |
| --- | --- | --- |
| \`mode\` | \`"compact" \\| "full"\` | \`"compact"\` |
`,
    );
    writeFileSync(
      path.join(svelteDir, "SampleChip.svelte"),
      `<script lang="ts">
  interface Props {
    mode?: "compact" | "full" | "extraTs";
  }
  let { mode = "compact" }: Props = $props();
</script>
`,
    );
    writeFileSync(
      path.join(rustDir, "sample_chip.rs"),
      `pub enum SampleChipMode {
    Compact,
    Full,
    ExtraRust,
}

pub struct SampleChipSpec {
    pub mode: SampleChipMode,
}
`,
    );

    const result = contractValueDomainDrift({
      contractsDir,
      svelteDir,
      rustDirs: [rustDir],
      docsRoot: contractsDir,
      components: [{ slug: "sample-chip", displayName: "SampleChip" }],
      noSpec: {},
    });

    expect(result.errors).toEqual([]);
    expect(result.checkedComponents).toBe(1);
    expect(result.findings.map(valueDomainFindingKey).sort()).toEqual([
      "sample-chip|mode|rust|impl-wider",
      "sample-chip|mode|ts|impl-wider",
    ]);
  });

  it("fails visibly on an unexpected missing Rust Spec struct", () => {
    const contractsDir = makeFixtureDir("poodle-vd-contracts-");
    const svelteDir = makeFixtureDir("poodle-vd-svelte-");
    const rustDir = makeFixtureDir("poodle-vd-rust-");

    writeFileSync(
      path.join(contractsDir, "missing-spec.md"),
      `# MissingSpec

## Props

| Prop | Type | Default |
| --- | --- | --- |
| \`tone\` | \`"a" \\| "b"\` | \`"a"\` |
`,
    );
    writeFileSync(
      path.join(svelteDir, "MissingSpec.svelte"),
      `<script lang="ts">
  interface Props {
    tone?: "a" | "b";
  }
  let { tone = "a" }: Props = $props();
</script>
`,
    );

    const result = contractValueDomainDrift({
      contractsDir,
      svelteDir,
      rustDirs: [rustDir],
      docsRoot: contractsDir,
      components: [{ slug: "missing-spec", displayName: "MissingSpec" }],
      noSpec: {},
    });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("missing Rust spec struct MissingSpecSpec");
  });

  it("fails visibly when a contract has no parseable prop table", () => {
    const contractsDir = makeFixtureDir("poodle-vd-contracts-");
    const svelteDir = makeFixtureDir("poodle-vd-svelte-");
    const rustDir = makeFixtureDir("poodle-vd-rust-");

    writeFileSync(
      path.join(contractsDir, "unparsed-table.md"),
      `# UnparsedTable

## Props

Not a markdown table.
`,
    );
    writeFileSync(
      path.join(svelteDir, "UnparsedTable.svelte"),
      `<script lang="ts">
  interface Props {
    tone?: "a" | "b";
  }
  let { tone = "a" }: Props = $props();
</script>
`,
    );
    writeFileSync(
      path.join(rustDir, "unparsed_table.rs"),
      `pub struct UnparsedTableSpec {
    pub tone: String,
}
`,
    );

    const result = contractValueDomainDrift({
      contractsDir,
      svelteDir,
      rustDirs: [rustDir],
      docsRoot: contractsDir,
      components: [{ slug: "unparsed-table", displayName: "UnparsedTable" }],
      noSpec: {},
    });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("no parseable props table found");
  });

  it("resolves aliased Rust Spec fields and detects value-domain drift on the aliased enum", () => {
    const contractsDir = makeFixtureDir("poodle-vd-contracts-");
    const svelteDir = makeFixtureDir("poodle-vd-svelte-");
    const rustDir = makeFixtureDir("poodle-vd-rust-");

    writeFileSync(
      path.join(contractsDir, "aliased-shell.md"),
      `# AliasedShell

## Props

| Prop | Type | Default |
| --- | --- | --- |
| \`scrollMode\` | \`"shell" \\| "body"\` | \`"body"\` |
`,
    );
    writeFileSync(
      path.join(svelteDir, "AliasedShell.svelte"),
      `<script lang="ts">
  interface Props {
    scrollMode?: "shell" | "body";
  }
  let { scrollMode = "body" }: Props = $props();
</script>
`,
    );
    writeFileSync(
      path.join(rustDir, "aliased_shell.rs"),
      `pub enum ScrollOwner {
    Shell,
    Content,
}

pub struct AliasedShellSpec {
    pub scroll_owner: ScrollOwner,
}
`,
    );

    const result = contractValueDomainDrift({
      contractsDir,
      svelteDir,
      rustDirs: [rustDir],
      docsRoot: contractsDir,
      components: [{ slug: "aliased-shell", displayName: "AliasedShell" }],
      noSpec: {},
      aliases: { "aliased-shell": { scrollMode: "scroll_owner" } },
    });

    expect(result.errors).toEqual([]);
    expect(result.checkedComponents).toBe(1);
    expect(result.findings).toEqual([
      {
        slug: "aliased-shell",
        prop: "scrollMode",
        side: "rust",
        classification: "contract-wider",
        contract: ["body", "shell"],
        impl: ["content", "shell"],
        onlyContract: ["body"],
        onlyImpl: ["content"],
      },
    ]);
  });
});
