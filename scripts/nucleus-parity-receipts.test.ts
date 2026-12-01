import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import {
  deriveV1Receipts,
  loadNucleusManifest,
  loadValidatedNucleusReceipts,
  loadValidatedV1Bundle,
  NUCLEUS_V1_BUNDLE_DIR,
  NUCLEUS_V1_SUMMARY_SHA256,
  NUCLEUS_SCHEMA_PATH,
  nucleusV1ScenarioMap,
  receiptFileStem,
  validateNucleusManifest,
  validateNucleusReceipt,
  validateV1BundleDocument,
} from "./nucleus-parity-receipts";
import type { NucleusManifest, NucleusReceipt } from "./nucleus-parity-receipts";

const root = path.resolve(import.meta.dir, "..");

function validButtonReceipt(manifest: NucleusManifest): NucleusReceipt {
  return {
    schema: "poodle.g16-nucleus-parity-receipt.v1",
    component: "Button",
    scenario_id: "nucleus.shell.button",
    proof_level: "M1",
    runtime: "gpui-headless",
    command: "effigy regressions:native",
    package: manifest.resolution.package,
    package_version: manifest.resolution.version,
    source_commit: manifest.resolution.source_commit,
    lockfile: manifest.resolution.lockfile,
    lockfile_sha256: manifest.resolution.lockfile_sha256,
    lock_resolution: manifest.resolution.lock_resolution,
    distribution: "workspace",
    production_path_observation: {
      observed: true,
      mount: "HeadlessDriver",
      render_path: "poodle_render -> poodle_gpui_node_backend::to_gpui",
      input_dispatch: "gpui-test-platform-dispatch",
    },
    actions: [
      "mount Button through HeadlessDriver",
      "pointer press and release through GPUI dispatch",
    ],
    assertions: ["the mounted Button listener fired exactly once"],
    outcome: "passed",
    artifact_paths: [],
  };
}

describe("g16.062 Nucleus parity receipt contract", () => {
  it("freezes 29 rendered rows plus IconProvider as a non-rendered prerequisite", () => {
    const manifest = loadNucleusManifest(root);
    expect(manifest.components).toHaveLength(29);
    expect(manifest.prerequisites).toEqual([
      expect.objectContaining({ name: "IconProvider", rendered: false }),
    ]);
    expect(manifest.components.map((entry) => entry.name)).toEqual([
      "Icon",
      "Text",
      "Surface",
      "Button",
      "IconButton",
      "AppHeader",
      "SplitView",
      "SegmentedControl",
      "Tabs",
      "Menu",
      "Dialog",
      "Popover",
      "Select",
      "EditableLabel",
      "AgentTranscript",
      "AgentChatInput",
      "AgentPlan",
      "AgentQuestion",
      "ModelPicker",
      "StatusIndicator",
      "RadioGroup",
      "Switch",
      "TextInput",
      "Callout",
      "ConfirmAction",
      "DetailItem",
      "CommandPalette",
      "MessageCenter",
      "ToastHost",
    ]);
  });

  it("keeps the checked-in schema and manifest valid", () => {
    const manifest = loadNucleusManifest(root);
    expect(
      JSON.parse(readFileSync(path.join(root, NUCLEUS_SCHEMA_PATH), "utf8")).properties.proof_level
        .enum,
    ).toEqual(["M1", "A1", "V1"]);
    expect(() => validateNucleusManifest(manifest, root)).not.toThrow();
  });

  it("validates committed receipts as frozen records without tying them to current source", () => {
    expect(() => loadValidatedNucleusReceipts(root)).not.toThrow();
  });

  it("accepts a receipt only for an observed mounted M1 execution", () => {
    const manifest = loadNucleusManifest(root);
    expect(() =>
      validateNucleusReceipt(validButtonReceipt(manifest), manifest, root),
    ).not.toThrow();
  });

  it("rejects properties forbidden by the checked-in manifest and receipt schemas", () => {
    const manifest = loadNucleusManifest(root);
    const manifestExtra = { ...manifest, invented: true };
    expect(() => validateNucleusManifest(manifestExtra, root)).toThrow(
      /manifest has unexpected property invented/,
    );

    const manifestNestedExtra = {
      ...manifest,
      resolution: { ...manifest.resolution, invented: true },
    };
    expect(() => validateNucleusManifest(manifestNestedExtra, root)).toThrow(
      /manifest resolution has unexpected property invented/,
    );

    const receipt = validButtonReceipt(manifest);
    const receiptExtra = { ...receipt, invented: true };
    expect(() => validateNucleusReceipt(receiptExtra, manifest, root)).toThrow(
      /receipt has unexpected property invented/,
    );

    const receiptNestedExtra = {
      ...receipt,
      production_path_observation: { ...receipt.production_path_observation, invented: true },
    };
    expect(() => validateNucleusReceipt(receiptNestedExtra, manifest, root)).toThrow(
      /receipt production_path_observation has unexpected property invented/,
    );
  });

  it("requires every artifact entry to be well-formed and repository-relative", () => {
    const manifest = loadNucleusManifest(root);
    const receipt = validButtonReceipt(manifest);
    const artifactPath = "docs/evidence/nucleus/nucleus-parity-receipts/README.md";
    const artifactHash = createHash("sha256")
      .update(readFileSync(path.join(root, artifactPath)))
      .digest("hex");

    expect(() =>
      validateNucleusReceipt(
        { ...receipt, artifact_paths: [{ path: artifactPath, sha256: artifactHash }] },
        manifest,
        root,
      ),
    ).not.toThrow();
    // Frozen records are never re-hashed against live bytes: a recorded
    // hash that no longer matches the live file still validates.
    expect(() =>
      validateNucleusReceipt(
        {
          ...receipt,
          artifact_paths: [{ path: artifactPath, sha256: "0".repeat(64) }],
        },
        manifest,
        root,
      ),
    ).not.toThrow();
    expect(() =>
      validateNucleusReceipt(
        {
          ...receipt,
          artifact_paths: [{ path: "does/not/exist.png", sha256: "0".repeat(64) }],
        },
        manifest,
        root,
      ),
    ).toThrow(/path does not exist/);
    expect(() =>
      validateNucleusReceipt(
        {
          ...receipt,
          artifact_paths: [{ path: "../outside.png", sha256: "0".repeat(64) }],
        },
        manifest,
        root,
      ),
    ).toThrow(/path must be repository-relative/);
    expect(() =>
      validateNucleusReceipt(
        {
          ...receipt,
          artifact_paths: [{ path: artifactPath, sha256: artifactHash, invented: true }],
        },
        manifest,
        root,
      ),
    ).toThrow(/receipt artifact_paths\[0\] has unexpected property invented/);
  });

  it("rejects wrong commit, runtime, direct-handler, and proof-level substitutions", () => {
    const manifest = loadNucleusManifest(root);
    const base = validButtonReceipt(manifest);
    expect(() =>
      validateNucleusReceipt({ ...base, source_commit: "b".repeat(40) }, manifest, root),
    ).toThrow(/source commit/);
    expect(() =>
      validateNucleusReceipt({ ...base, runtime: "direct-handler" }, manifest, root),
    ).toThrow(/runtime/);
    expect(() =>
      validateNucleusReceipt(
        {
          ...base,
          production_path_observation: {
            ...base.production_path_observation,
            observed: false,
            mount: "direct-handler",
          },
        },
        manifest,
        root,
      ),
    ).toThrow(/observed mounted|HeadlessDriver|production path/);
    expect(() => validateNucleusReceipt({ ...base, proof_level: "V1" }, manifest, root)).toThrow(
      /proof level/,
    );
    expect(() => validateNucleusReceipt({ ...base, proof_level: "A1" }, manifest, root)).toThrow(
      /accessibility block/,
    );
  });

  it("rejects a cohort with IconProvider promoted to row 30", () => {
    const manifest = loadNucleusManifest(root);
    const invalid = {
      ...manifest,
      rendered_component_count: 30,
      components: [...manifest.components, { ...manifest.prerequisites[0], rendered: true }],
    };
    expect(() => validateNucleusManifest(invalid, root)).toThrow(/29|unique/);
  });

  it("rejects an unmanifested receipt component", () => {
    const manifest = loadNucleusManifest(root);
    expect(() =>
      validateNucleusReceipt(
        { ...validButtonReceipt(manifest), component: "NotNucleus" },
        manifest,
        root,
      ),
    ).toThrow(/not a rendered manifest entry/);
  });

  it("rejects malformed manifest entry and resolution field types before narrowing", () => {
    const manifest = loadNucleusManifest(root);
    const first = manifest.components[0];
    if (!first) {
      throw new Error("Expected at least one manifest component.");
    }
    expect(() =>
      validateNucleusManifest(
        {
          ...manifest,
          components: [
            { ...first, scenario_id: 42, direct_dependencies: "" },
            ...manifest.components.slice(1),
          ],
        },
        root,
      ),
    ).toThrow(/scenario_id must be a non-empty string[\s\S]*direct_dependencies must be an array/);
    expect(() =>
      validateNucleusManifest(
        {
          ...manifest,
          components: [
            { ...first, rendered: "yes", expected_test: 123 },
            ...manifest.components.slice(1),
          ],
        },
        root,
      ),
    ).toThrow(/rendered must be a boolean[\s\S]*expected_test must be a string or null/);
    const firstLock = manifest.resolution.lock_resolution[0];
    if (!firstLock) {
      throw new Error("Expected at least one locked package.");
    }
    expect(() =>
      validateNucleusManifest(
        {
          ...manifest,
          resolution: {
            ...manifest.resolution,
            distribution: "git",
            lock_resolution: [
              { ...firstLock, source: "git" },
              ...manifest.resolution.lock_resolution.slice(1),
            ],
          },
        },
        root,
      ),
    ).toThrow(/distribution must be workspace[\s\S]*source must be crates\.io or workspace/);
  });
});

function loadCommittedA1Receipt(): NucleusReceipt {
  const a1Path =
    "docs/evidence/nucleus/nucleus-parity-receipts/switch--nucleus-settings-switch--a1.json";
  const manifest = loadNucleusManifest(root);
  const parsed: unknown = JSON.parse(readFileSync(path.join(root, a1Path), "utf8"));
  validateNucleusReceipt(parsed, manifest, root);
  if (parsed.proof_level === "V1") {
    throw new Error("Expected an A1 receipt, got V1");
  }
  return parsed;
}

describe("g16.111 Nucleus A1 paired accessibility receipts", () => {
  it("accepts the committed Switch A1 receipt with its paired snapshots", () => {
    const manifest = loadNucleusManifest(root);
    const receipt = loadCommittedA1Receipt();
    expect(receipt.proof_level).toBe("A1");
    expect(receipt.accessibility?.diff).toEqual([]);
    expect(() => validateNucleusReceipt(receipt, manifest, root)).not.toThrow();
  });

  it("treats committed A1 receipts as frozen records independent of live files", () => {
    // Frozen history (Q-002): a live snapshot or scenario change must not
    // touch receipt validation. The committed ToastHost snapshots changed
    // under this checkout while its receipt did not, which is exactly the
    // planted case: it still validates.
    const manifest = loadNucleusManifest(root);
    const toastHost = loadValidatedNucleusReceipts(root).find(
      ({ receipt }) => receipt.component === "ToastHost" && receipt.proof_level === "A1",
    );
    expect(toastHost, "expected a validated ToastHost A1 receipt").toBeDefined();
    const base = loadCommittedA1Receipt();
    const baseBlock = base.accessibility;
    if (!baseBlock) {
      throw new Error("Expected A1 receipt accessibility block");
    }
    const withBlock = (
      patch: Partial<NonNullable<NucleusReceipt["accessibility"]>>,
    ): NucleusReceipt => ({
      ...base,
      accessibility: { ...baseBlock, ...patch },
    });
    // Recorded hashes are frozen history, not live comparisons: a
    // self-consistent record with different hashes still validates. The
    // artifact listing moves with the block so the record stays internally
    // consistent.
    const withHashes = (
      hashes: Partial<NonNullable<NucleusReceipt["accessibility"]>>,
    ): NucleusReceipt => {
      const receipt = withBlock(hashes);
      const block = receipt.accessibility;
      if (!block) {
        throw new Error("Expected A1 receipt accessibility block");
      }
      return {
        ...receipt,
        artifact_paths: receipt.artifact_paths.map((artifact) => {
          if (artifact.path === block.gpui_snapshot_path) {
            return { ...artifact, sha256: block.gpui_snapshot_sha256 };
          }
          if (artifact.path === block.svelte_snapshot_path) {
            return { ...artifact, sha256: block.svelte_snapshot_sha256 };
          }
          return artifact;
        }),
      };
    };
    expect(() =>
      validateNucleusReceipt(withHashes({ scenario_sha256: "0".repeat(64) }), manifest, root),
    ).not.toThrow();
    expect(() =>
      validateNucleusReceipt(
        withHashes({ svelte_snapshot_sha256: "0".repeat(64) }),
        manifest,
        root,
      ),
    ).not.toThrow();
    expect(() =>
      validateNucleusReceipt(withHashes({ gpui_snapshot_sha256: "0".repeat(64) }), manifest, root),
    ).not.toThrow();
    expect(() =>
      validateNucleusReceipt(withBlock({ diff: [{ index: 0, field: "role" }] }), manifest, root),
    ).toThrow(/diff is not empty/);
    expect(() =>
      validateNucleusReceipt(
        withBlock({ svelte_snapshot_path: "test/nucleus-a11y/snapshots/tabs.svelte.json" }),
        manifest,
        root,
      ),
    ).toThrow(/does not belong to the scenario row/);
    expect(() =>
      validateNucleusReceipt(
        {
          ...base,
          accessibility: { ...baseBlock, web_only_exclusions: [{ attribute: "aria-readonly" }] },
        },
        manifest,
        root,
      ),
    ).toThrow(/reason/);
    expect(() =>
      validateNucleusReceipt(
        { ...base, accessibility: { ...baseBlock, invented: true } },
        manifest,
        root,
      ),
    ).toThrow(/receipt accessibility has unexpected property invented/);
  });

  it("keeps A1 evidence separate from M1 and rejects an unmanifested A1 receipt", () => {
    const manifest = loadNucleusManifest(root);
    const base = loadCommittedA1Receipt();
    const m1 = validButtonReceipt(manifest);
    expect(() =>
      validateNucleusReceipt({ ...m1, accessibility: base.accessibility }, manifest, root),
    ).toThrow(/M1 receipt carries no accessibility block/);
    expect(() =>
      validateNucleusReceipt(
        { ...base, component: "Tree", scenario_id: "nucleus.settings.tree" },
        manifest,
        root,
      ),
    ).toThrow(/not a rendered manifest entry/);
    expect(receiptFileStem(base)).toBe("switch--nucleus-settings-switch--a1");
    expect(receiptFileStem(m1)).toBe("button--nucleus-shell-button");
  });
});

type JsonValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<JsonValue>
  | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBundleSummary(): JsonObject {
  const parsed: unknown = JSON.parse(
    readFileSync(path.join(root, NUCLEUS_V1_BUNDLE_DIR, "summary.json"), "utf8"),
  );
  if (!isJsonObject(parsed)) {
    throw new Error("Expected summary.json to parse as a JSON object.");
  }
  return parsed;
}

describe("g17.001 Nucleus V1 visual receipts", () => {
  it("accepts the 29 committed V1 receipts with every covered row and all 160 retained findings", () => {
    const manifest = loadNucleusManifest(root);
    const { bundle, summarySha256 } = loadValidatedV1Bundle(root, manifest);
    expect(bundle.slugs).toHaveLength(29);
    expect(bundle.pairs).toHaveLength(116);
    expect(bundle.findingCount).toBe(160);
    expect(bundle.pairsOk).toBe(48);
    expect(summarySha256).toBe(NUCLEUS_V1_SUMMARY_SHA256);
    const receipts = deriveV1Receipts(bundle, manifest, summarySha256);
    expect(receipts).toHaveLength(29);
    for (const receipt of receipts) {
      expect(() => validateNucleusReceipt(receipt, manifest, root)).not.toThrow();
      expect(receipt.proof_level).toBe("V1");
      expect(receipt.outcome).toBe("compared");
      expect(receipt.fixtures).toHaveLength(2);
      expect(receipt.pairs).toHaveLength(4);
      const committed = readFileSync(
        path.join(
          root,
          `docs/evidence/nucleus/nucleus-parity-receipts/${receiptFileStem(receipt)}.json`,
        ),
        "utf8",
      );
      expect(JSON.stringify(receipt, null, 2)).toBe(committed);
    }
    expect(receipts.reduce((count, receipt) => count + receipt.finding_count, 0)).toBe(160);
    const button = receipts.find((receipt) => receipt.component === "Button");
    if (!button) {
      throw new Error("Expected Button V1 receipt.");
    }
    expect(receiptFileStem(button)).toBe("button--nucleus-shell-button--v1");
  });

  it("refuses a tampered bundle by its bytes before any receipt is derived", () => {
    const scratch = mkdtempSync(path.join(tmpdir(), "nucleus-v1-tamper-"));
    const dir = path.join(scratch, NUCLEUS_V1_BUNDLE_DIR);
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        path.join(dir, "report.md"),
        readFileSync(path.join(root, NUCLEUS_V1_BUNDLE_DIR, "report.md")),
      );
      const summary = readFileSync(path.join(root, NUCLEUS_V1_BUNDLE_DIR, "summary.json"), "utf8");
      // Whitespace changes the certified bytes while preserving the JSON document.
      writeFileSync(path.join(dir, "summary.json"), `${summary}\n`);
      const manifest = loadNucleusManifest(root);
      expect(() => loadValidatedV1Bundle(scratch, manifest)).toThrow(
        `does not match the Lab bytes: ${NUCLEUS_V1_BUNDLE_DIR}/summary.json`,
      );
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });

  it("refuses unknown, duplicate, and mismatched fixture identities", () => {
    const manifest = loadNucleusManifest(root);
    const scenarios = nucleusV1ScenarioMap(root);
    const unknown = readBundleSummary();
    if (!Array.isArray(unknown.comparisons) || !isJsonObject(unknown.comparisons[0])) {
      throw new Error("Expected at least one bundle comparison.");
    }
    unknown.comparisons[0].fixture = "cohort/bogus/initial";
    expect(() => validateV1BundleDocument(unknown, scenarios, manifest)).toThrow(
      /absent from the bundle captures/,
    );
    const duplicate = readBundleSummary();
    if (!Array.isArray(duplicate.comparisons)) {
      throw new Error("Expected bundle comparisons array.");
    }
    duplicate.comparisons.push(structuredClone(duplicate.comparisons[0]));
    expect(() => validateV1BundleDocument(duplicate, scenarios, manifest)).toThrow(
      /duplicates pair verdict/,
    );
    const mismatched = readBundleSummary();
    if (!Array.isArray(mismatched.captures) || !isJsonObject(mismatched.captures[0])) {
      throw new Error("Expected at least one bundle capture.");
    }
    mismatched.captures[0].fixture = "cohort/bogus/initial";
    expect(() => validateV1BundleDocument(mismatched, scenarios, manifest)).toThrow(
      /has no Poodle scenario file/,
    );
  });

  it("refuses an import without Lab traceability", () => {
    const manifest = loadNucleusManifest(root);
    const scenarios = nucleusV1ScenarioMap(root);
    const noRun = readBundleSummary();
    delete noRun.runId;
    expect(() => validateV1BundleDocument(noRun, scenarios, manifest)).toThrow(/run id/);
    const openBatch = readBundleSummary();
    openBatch.closedBatch = false;
    expect(() => validateV1BundleDocument(openBatch, scenarios, manifest)).toThrow(/closed batch/);
    const noSources = readBundleSummary();
    delete noSources.sources;
    expect(() => validateV1BundleDocument(noSources, scenarios, manifest)).toThrow(/Poodle pin/);
  });

  it("refuses a dropped finding: verdict counts no longer recompute", () => {
    const manifest = loadNucleusManifest(root);
    const scenarios = nucleusV1ScenarioMap(root);
    const dropped = readBundleSummary();
    if (!Array.isArray(dropped.comparisons)) {
      throw new Error("Expected bundle comparisons array.");
    }
    let droppedOne = false;
    for (const candidate of dropped.comparisons) {
      if (!isJsonObject(candidate) || !isJsonObject(candidate.channels)) {
        continue;
      }
      const pixels = candidate.channels.pixels;
      if (isJsonObject(pixels) && Array.isArray(pixels.findings) && pixels.findings.length > 0) {
        pixels.findings.pop();
        droppedOne = true;
        break;
      }
    }
    expect(droppedOne).toBe(true);
    expect(() => validateV1BundleDocument(dropped, scenarios, manifest)).toThrow(
      /verdict findings do not match/,
    );
  });

  it("refuses V1 receipts with substituted bundle identity, outcome, or dropped findings", () => {
    const manifest = loadNucleusManifest(root);
    const { bundle, summarySha256 } = loadValidatedV1Bundle(root, manifest);
    const receipts = deriveV1Receipts(bundle, manifest, summarySha256);
    const base = receipts.find((receipt) => receipt.finding_count > 0);
    if (!base) {
      throw new Error("Expected a V1 receipt with findings.");
    }
    expect(() =>
      validateNucleusReceipt(
        { ...base, lab_bundle: { ...base.lab_bundle, run_id: "2026-09-08T14-06-49" } },
        manifest,
        root,
      ),
    ).toThrow(/cited run/);
    expect(() => validateNucleusReceipt({ ...base, outcome: "passed" }, manifest, root)).toThrow(
      /never passed/,
    );
    const dropped = structuredClone(base);
    const channel = dropped.pairs
      .flatMap((pair) => Object.values(pair.channels))
      .find((verdict) => verdict.findings.length > 0);
    channel?.findings.pop();
    dropped.finding_count -= 1;
    expect(() => validateNucleusReceipt(dropped, manifest, root)).toThrow(
      /does not match the validated Lab bundle derivation/,
    );
    expect(() =>
      validateNucleusReceipt({ ...base, component: "NotNucleus" }, manifest, root),
    ).toThrow(/not a rendered manifest entry/);
  });
});
