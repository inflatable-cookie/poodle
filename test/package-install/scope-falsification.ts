import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { parseObject, requireObject } from "../fixtures/json";
import { requireValue } from "../fixtures/require-value";
import { run, runCapture } from "./command";
import type { FixtureFiles } from "./fixture-files";
import { buildWebPackageRoster } from "./roster";
import type { WebPackageRoster } from "./roster";
import {
  G16_054_CANDIDATE_SCOPE_MODE,
  G18_006_CANDIDATE_SCOPE_MODE,
  LOCKSTEP_CARGO_LOCK_PATHS,
  LOCKSTEP_CARGO_MANIFEST_PATHS,
  assertCertificationScope,
  assertInstalledScope,
  requireExactCommit,
} from "./scope";
import type { InstalledScopeMode } from "./scope";

type PlantRoots = { repoRoot: string; runRoot: string };

// A negative passes only when its plant is rejected with the named diagnostic.
// Any other error, including the plant's own "guard accepted" error, fails.
async function expectedFailure(oracle: string, rejects: string, plant: () => void | Promise<void>) {
  let rejected = false;
  let receipt = "";
  try {
    await plant();
  } catch (error) {
    rejected = true;
    receipt = String(error);
  }
  if (!rejected) {
    throw new Error(`${oracle} falsification plant did not fail`);
  }
  if (!receipt.includes(rejects)) {
    throw new Error(`${oracle} failed for the wrong reason; expected "${rejects}" in:\n${receipt}`);
  }
  return { oracle, failed: true, receipt };
}

async function scopeFalsificationPlant(
  { repoRoot, runRoot }: PlantRoots,
  mode: InstalledScopeMode = "strict",
  forbiddenPath = [".github", "workflows", "release.yml"].join("/"),
): Promise<void> {
  const plantRoot = mkdtempSync(join(runRoot, "scope-plant-"));
  try {
    await run(["git", "init", "--quiet", plantRoot], repoRoot);
    await run(
      ["git", "-C", plantRoot, "config", "user.email", "poodle-certification@example.invalid"],
      repoRoot,
    );
    await run(["git", "-C", plantRoot, "config", "user.name", "Poodle Certification"], repoRoot);
    await Bun.write(join(plantRoot, "README.md"), "scope base\n");
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(["git", "-C", plantRoot, "commit", "--quiet", "-m", "scope base"], repoRoot);
    const plantBaseCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "scope falsification base commit",
    );
    mkdirSync(join(plantRoot, ...forbiddenPath.split("/").slice(0, -1)), { recursive: true });
    await Bun.write(join(plantRoot, forbiddenPath), "name: planted\n");
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(
      ["git", "-C", plantRoot, "commit", "--quiet", "-m", "scope forbidden mutation"],
      repoRoot,
    );
    const plantProofCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "scope falsification proof commit",
    );
    const acceptedScope = await assertInstalledScope(
      plantRoot,
      plantBaseCommit,
      plantProofCommit,
      mode,
    );
    throw new Error(
      `scope guard accepted forbidden changed paths: ${acceptedScope.changedPaths.join(", ")}`,
    );
  } finally {
    rmSync(plantRoot, { recursive: true, force: true });
  }
}

const CANDIDATE_CARGO_PLANT_MANIFEST = "packages/contracts/tokens/Cargo.toml";

const candidateCargoPlantBase = [
  "[package]",
  'name = "poodle-tokens"',
  'version = "0.2.3"',
  'edition = "2021"',
  'license = "MIT"',
  "publish = false",
  "",
  "[dependencies]",
  'poodle-ir = { version = "0.2.3", path = "../../contracts/ir" }',
  "",
].join("\n");

async function candidateCargoScopeFalsificationPlant(
  { repoRoot, runRoot }: PlantRoots,
  kind: "publish" | "registry" | "retargeted-requirement",
): Promise<void> {
  const plantRoot = mkdtempSync(join(runRoot, "cargo-scope-plant-"));
  try {
    await run(["git", "init", "--quiet", plantRoot], repoRoot);
    await run(
      ["git", "-C", plantRoot, "config", "user.email", "poodle-certification@example.invalid"],
      repoRoot,
    );
    await run(["git", "-C", plantRoot, "config", "user.name", "Poodle Certification"], repoRoot);
    const manifestPath = join(plantRoot, ...CANDIDATE_CARGO_PLANT_MANIFEST.split("/"));
    mkdirSync(join(manifestPath, ".."), { recursive: true });
    await Bun.write(manifestPath, `${candidateCargoPlantBase}\n`);
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(["git", "-C", plantRoot, "commit", "--quiet", "-m", "cargo scope base"], repoRoot);
    const plantBaseCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "cargo falsification base commit",
    );
    const plantedManifest = {
      publish: candidateCargoPlantBase.replace("publish = false", "publish = true"),
      registry: candidateCargoPlantBase.replace(
        'license = "MIT"',
        'registry = "https://registry.example.invalid"',
      ),
      "retargeted-requirement": candidateCargoPlantBase.replace(
        'poodle-ir = { version = "0.2.3", path = "../../contracts/ir" }',
        'poodle-ir = { version = "0.3.0", path = "../../contracts/evil" }',
      ),
    }[kind];
    await Bun.write(manifestPath, `${plantedManifest}\n`);
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(
      ["git", "-C", plantRoot, "commit", "--quiet", "-m", "cargo scope planted mutation"],
      repoRoot,
    );
    const plantProofCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "cargo falsification proof commit",
    );
    const acceptedScope = await assertCertificationScope(
      plantRoot,
      plantBaseCommit,
      plantProofCommit,
      G16_054_CANDIDATE_SCOPE_MODE,
    );
    throw new Error(
      `candidate Cargo guard accepted planted content: ${acceptedScope.changedPaths.join(", ")}`,
    );
  } finally {
    rmSync(plantRoot, { recursive: true, force: true });
  }
}

async function candidateEvidenceHeadFalsificationPlant({
  repoRoot,
  runRoot,
}: PlantRoots): Promise<void> {
  const plantRoot = mkdtempSync(join(runRoot, "evidence-head-plant-"));
  try {
    await run(["git", "init", "--quiet", plantRoot], repoRoot);
    await run(
      ["git", "-C", plantRoot, "config", "user.email", "poodle-certification@example.invalid"],
      repoRoot,
    );
    await run(["git", "-C", plantRoot, "config", "user.name", "Poodle Certification"], repoRoot);
    const notePath = join(plantRoot, "docs", "release-notes", "README.md");
    mkdirSync(join(notePath, ".."), { recursive: true });
    await Bun.write(notePath, "release-note index\n");
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(["git", "-C", plantRoot, "commit", "--quiet", "-m", "branch base"], repoRoot);
    const plantBaseCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "evidence-head falsification base commit",
    );
    await Bun.write(notePath, "release-note index\ncandidate tree delta\n");
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(["git", "-C", plantRoot, "commit", "--quiet", "-m", "candidate tree"], repoRoot);
    const candidateCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "evidence-head falsification candidate commit",
    );
    await Bun.write(notePath, "release-note index\ncandidate tree delta\nevidence-only delta\n");
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(["git", "-C", plantRoot, "commit", "--quiet", "-m", "candidate evidence"], repoRoot);
    const evidenceCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "evidence-head falsification evidence commit",
    );
    await assertCertificationScope(
      plantRoot,
      plantBaseCommit,
      evidenceCommit,
      G16_054_CANDIDATE_SCOPE_MODE,
    );
    throw new Error(
      `candidate scope accepted the evidence head ${evidenceCommit} (past candidate ${candidateCommit}) as the certified candidate source`,
    );
  } finally {
    rmSync(plantRoot, { recursive: true, force: true });
  }
}

const CLOSED_CANDIDATE_EVIDENCE_PATH = "docs/evidence/nucleus/nucleus-parity-manifest.json";
const CLOSED_CANDIDATE_STAMP_PATH = "packages/codegen/generated/json/index.json";

function closedCandidateChangelog(version: string): string {
  return [
    "# Changelog",
    "",
    "Notable changes to Poodle are recorded here.",
    "",
    "## [Unreleased]",
    "",
    `## [${version}] - 2026-09-12`,
    "",
    "### Added",
    "",
    "- Planted candidate entry.",
    "",
    "[Unreleased]: https://github.com/inflatable-cookie/poodle/commits/main",
    `[${version}]: docs/release-notes/${version}.md`,
    "",
  ].join("\n");
}

function closedCandidateFiles(version: string): FixtureFiles {
  const files: FixtureFiles = {
    // g18.031: the private root repository manifest is a required lockstep
    // release input. Its shape is stable across versions; only `version`
    // moves 0.3.0 -> 0.4.0.
    "package.json": `${JSON.stringify(
      {
        name: "poodle",
        version,
        private: true,
        scripts: { test: "vitest run" },
      },
      null,
      2,
    )}\n`,
    "packages/core/package.json": `${JSON.stringify(
      { name: "@inflatable-cookie/poodle-core", version, type: "module" },
      null,
      2,
    )}\n`,
    "packages/svelte/components/package.json": `${JSON.stringify(
      {
        name: "@inflatable-cookie/poodle-svelte",
        version,
        dependencies: { "@inflatable-cookie/poodle-core": version },
      },
      null,
      2,
    )}\n`,
    "packages/react/components/package.json": `${JSON.stringify(
      {
        name: "@inflatable-cookie/poodle-react",
        version,
        private: true,
        dependencies: { "@inflatable-cookie/poodle-core": version },
      },
      null,
      2,
    )}\n`,
    "bun.lock": `lock ${version}\n`,
    "CHANGELOG.md": closedCandidateChangelog(version),
    "docs/release-notes/README.md": `# Release notes\n\n- [${version}]\n`,
    [CLOSED_CANDIDATE_STAMP_PATH]: `{"generated":{"generator":"poodle-codegen ${version}"}}\n`,
    [CLOSED_CANDIDATE_EVIDENCE_PATH]: `${JSON.stringify(
      {
        schema: "poodle.g16.062-nucleus-parity-manifest.v1",
        resolution: { source_commit: "0".repeat(40) },
      },
      null,
      2,
    )}\n`,
  };
  for (const path of LOCKSTEP_CARGO_MANIFEST_PATHS) {
    const dependency =
      path === "packages/contracts/tokens/Cargo.toml"
        ? [`poodle-ir = { version = "${version}", path = "../../contracts/ir" }`, ""]
        : [];
    files[path] = [
      "[package]",
      'name = "planted"',
      `version = "${version}"`,
      'edition = "2021"',
      "publish = false",
      "",
      ...(dependency.length > 0 ? ["[dependencies]", ...dependency] : []),
    ].join("\n");
  }
  for (const path of LOCKSTEP_CARGO_LOCK_PATHS) {
    files[path] = `# planted ${version}\nversion = 4\n`;
  }
  return files;
}

type ClosedCandidatePlantKind =
  | "partial-version-bump"
  | "later-input-drift"
  | "evidence-misbound"
  | "react-admission"
  | "stale-js-dependency"
  | "arbitrary-js-dependency"
  | "stale-cargo-requirement"
  | "shadowed-cargo-requirement";

/** Add the same crate to `[dev-dependencies]` after the runtime dependency. */
function appendTokensDevRequirement(files: Record<string, string>, version: string): void {
  files["packages/contracts/tokens/Cargo.toml"] =
    `${requireValue(files["packages/contracts/tokens/Cargo.toml"], "planted file contents")}[dev-dependencies]\npoodle-ir = { version = "${version}", path = "../../contracts/ir" }\n`;
}

/**
 * Build a synthetic `0.3.0` → `0.4.0` candidate range with a frozen
 * release-input commit plus one evidence-only commit, then apply one plant.
 * The production guards in `scope.ts` are the only validators exercised.
 */
async function closedCandidateScopePlant(
  { repoRoot, runRoot }: PlantRoots,
  kind: ClosedCandidatePlantKind,
  mode: InstalledScopeMode,
): Promise<void> {
  const plantRoot = mkdtempSync(join(runRoot, `closed-candidate-${kind}-`));
  try {
    await run(["git", "init", "--quiet", plantRoot], repoRoot);
    await run(
      ["git", "-C", plantRoot, "config", "user.email", "poodle-certification@example.invalid"],
      repoRoot,
    );
    await run(["git", "-C", plantRoot, "config", "user.name", "Poodle Certification"], repoRoot);
    const baseFiles = closedCandidateFiles("0.3.0");
    if (kind === "shadowed-cargo-requirement") {
      appendTokensDevRequirement(baseFiles, "0.3.0");
    }
    await writePlantFiles(plantRoot, baseFiles);
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(["git", "-C", plantRoot, "commit", "--quiet", "-m", "candidate base"], repoRoot);
    const plantBaseCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "closed candidate falsification base commit",
    );
    const candidateFiles = closedCandidateFiles("0.4.0");
    candidateFiles["docs/release-notes/0.4.0.md"] = "# Poodle 0.4.0\n";
    if (kind === "partial-version-bump") {
      delete candidateFiles["packages/gpui/preview/Cargo.toml"];
      delete candidateFiles["packages/render/Cargo.toml"];
    }
    if (kind === "react-admission") {
      candidateFiles["packages/react/components/package.json"] = `${JSON.stringify(
        {
          name: "@inflatable-cookie/poodle-react",
          version: "0.4.0",
          private: false,
          dependencies: { "@inflatable-cookie/poodle-core": "0.4.0" },
        },
        null,
        2,
      )}\n`;
    }
    if (kind === "stale-js-dependency" || kind === "arbitrary-js-dependency") {
      const manifestPath =
        kind === "stale-js-dependency"
          ? "packages/svelte/components/package.json"
          : "packages/react/components/package.json";
      const manifest = parseObject(
        requireValue(candidateFiles[manifestPath], "planted file contents"),
        manifestPath,
      );
      requireObject(manifest.dependencies, "planted manifest dependencies")[
        "@inflatable-cookie/poodle-core"
      ] = kind === "stale-js-dependency" ? "0.3.0" : "^0.4.0";
      candidateFiles[manifestPath] = `${JSON.stringify(manifest, null, 2)}\n`;
    }
    if (kind === "stale-cargo-requirement") {
      candidateFiles["packages/contracts/tokens/Cargo.toml"] = requireValue(
        candidateFiles["packages/contracts/tokens/Cargo.toml"],
        "planted file contents",
      ).replace(
        'poodle-ir = { version = "0.4.0", path = "../../contracts/ir" }',
        'poodle-ir = { version = "0.3.0", path = "../../contracts/ir" }',
      );
    }
    if (kind === "shadowed-cargo-requirement") {
      appendTokensDevRequirement(candidateFiles, "0.4.0");
      // Leave the runtime [dependencies] requirement stale at 0.3.0 while the
      // later [dev-dependencies] entry moves to 0.4.0. A name-only key would
      // let the dev entry shadow the stale runtime requirement.
      candidateFiles["packages/contracts/tokens/Cargo.toml"] = requireValue(
        candidateFiles["packages/contracts/tokens/Cargo.toml"],
        "planted file contents",
      ).replace(
        'poodle-ir = { version = "0.4.0", path = "../../contracts/ir" }',
        'poodle-ir = { version = "0.3.0", path = "../../contracts/ir" }',
      );
    }
    await writePlantFiles(plantRoot, candidateFiles);
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(
      ["git", "-C", plantRoot, "commit", "--quiet", "-m", "frozen 0.4.0 release inputs"],
      repoRoot,
    );
    const frozenCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "closed candidate frozen commit",
    );
    const recorded = kind === "evidence-misbound" ? plantBaseCommit : frozenCommit;
    await writePlantFiles(plantRoot, {
      [CLOSED_CANDIDATE_EVIDENCE_PATH]: `${JSON.stringify(
        {
          schema: "poodle.g16.062-nucleus-parity-manifest.v1",
          resolution: { source_commit: recorded },
        },
        null,
        2,
      )}\n`,
    });
    await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
    await run(["git", "-C", plantRoot, "commit", "--quiet", "-m", "candidate evidence"], repoRoot);
    if (kind === "later-input-drift") {
      const drifted = closedCandidateFiles("0.4.0");
      drifted["packages/render/Cargo.toml"] = requireValue(
        drifted["packages/render/Cargo.toml"],
        "planted file contents",
      ).replace('version = "0.4.0"', 'version = "0.4.1"');
      await writePlantFiles(plantRoot, {
        "packages/render/Cargo.toml": drifted["packages/render/Cargo.toml"],
      });
      await run(["git", "-C", plantRoot, "add", "--all"], repoRoot);
      await run(
        ["git", "-C", plantRoot, "commit", "--quiet", "-m", "later release-input drift"],
        repoRoot,
      );
    }
    const plantHeadCommit = requireExactCommit(
      (await runCapture(["git", "-C", plantRoot, "rev-parse", "HEAD"], repoRoot)).trim(),
      "closed candidate falsification head commit",
    );
    const acceptedScope = await assertInstalledScope(
      plantRoot,
      plantBaseCommit,
      plantHeadCommit,
      mode,
    );
    throw new Error(
      `closed candidate scope accepted the ${kind} plant: ${acceptedScope.changedPaths.join(", ")}`,
    );
  } finally {
    rmSync(plantRoot, { recursive: true, force: true });
  }
}

async function writePlantFiles(plantRoot: string, files: Record<string, string>): Promise<void> {
  for (const [path, contents] of Object.entries(files)) {
    const absolute = join(plantRoot, ...path.split("/"));
    mkdirSync(join(absolute, ".."), { recursive: true });
    await Bun.write(absolute, contents);
  }
}

export async function runScopeFalsifications(roots: PlantRoots, roster: WebPackageRoster) {
  const { repoRoot } = roots;
  return [
    await expectedFailure(
      "canonical roster denominator rejects a 176-name plant",
      "Frozen roster denominator changed: expected 177, found 176",
      () => {
        const svelteSource = readFileSync(
          join(repoRoot, "packages/svelte/components/src/index.ts"),
          "utf8",
        );
        const reactSource = readFileSync(
          join(repoRoot, "packages/react/components/src/index.ts"),
          "utf8",
        );
        buildWebPackageRoster(roster.frozenNames.slice(1), svelteSource, reactSource);
      },
    ),
    await expectedFailure(
      "certification scope rejects a real workflow mutation",
      ".github/workflows/release.yml: workflow surfaces require an approved lane",
      () => scopeFalsificationPlant(roots),
    ),
    await expectedFailure(
      "candidate scope rejects an unauthorized source path",
      "paths outside writable allowlist: packages/core/src/unauthorized.ts",
      () =>
        scopeFalsificationPlant(
          roots,
          G16_054_CANDIDATE_SCOPE_MODE,
          "packages/core/src/unauthorized.ts",
        ),
    ),
    await expectedFailure(
      "candidate scope rejects a workflow transport mutation",
      ".github/workflows/release.yml: workflow surfaces require an approved lane",
      () =>
        scopeFalsificationPlant(
          roots,
          G16_054_CANDIDATE_SCOPE_MODE,
          ".github/workflows/release.yml",
        ),
    ),
    await expectedFailure(
      "candidate scope rejects a publish transport mutation",
      "forbidden registry surface: scripts/publish/release.ts",
      () =>
        scopeFalsificationPlant(roots, G16_054_CANDIDATE_SCOPE_MODE, "scripts/publish/release.ts"),
    ),
    await expectedFailure(
      "candidate scope rejects Cargo publish content in an allowed manifest",
      "Cargo publication/registry/source content in packages/contracts/tokens/Cargo.toml: publish = false, publish = true",
      () => candidateCargoScopeFalsificationPlant(roots, "publish"),
    ),
    await expectedFailure(
      "candidate scope rejects Cargo registry content in an allowed manifest",
      'Cargo publication/registry/source content in packages/contracts/tokens/Cargo.toml: registry = "https://registry.example.invalid"',
      () => candidateCargoScopeFalsificationPlant(roots, "registry"),
    ),
    await expectedFailure(
      "candidate scope rejects retargeted intra-repository Cargo requirements",
      "unauthorized Cargo manifest change in packages/contracts/tokens/Cargo.toml",
      () => candidateCargoScopeFalsificationPlant(roots, "retargeted-requirement"),
    ),
    await expectedFailure(
      "candidate scope rejects the evidence head as the candidate source",
      "candidate scope requires the certified source to be the direct one-commit child of",
      () => candidateEvidenceHeadFalsificationPlant(roots),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects a workflow transport mutation",
      ".github/workflows/release.yml: workflow surfaces require an approved lane",
      () =>
        scopeFalsificationPlant(
          roots,
          G18_006_CANDIDATE_SCOPE_MODE,
          ".github/workflows/release.yml",
        ),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects a publish transport mutation",
      "forbidden registry surface: scripts/publish/release.ts",
      () =>
        scopeFalsificationPlant(roots, G18_006_CANDIDATE_SCOPE_MODE, "scripts/publish/release.ts"),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects a registry transport mutation",
      "forbidden registry surface: .npmrc",
      () => scopeFalsificationPlant(roots, G18_006_CANDIDATE_SCOPE_MODE, ".npmrc"),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects React admission",
      "unauthorized packages/react/components/package.json changes: private",
      () => closedCandidateScopePlant(roots, "react-admission", G18_006_CANDIDATE_SCOPE_MODE),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects later release-input drift",
      "closed candidate scope requires exactly one frozen 0.4.0 release-input commit",
      () => closedCandidateScopePlant(roots, "later-input-drift", G18_006_CANDIDATE_SCOPE_MODE),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects misbound evidence",
      "closed candidate scope rejected evidence docs/evidence/nucleus/nucleus-parity-manifest.json bound to",
      () => closedCandidateScopePlant(roots, "evidence-misbound", G18_006_CANDIDATE_SCOPE_MODE),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects a stale internal JS dependency",
      "requires internal JS dependency dependencies:@inflatable-cookie/poodle-core in packages/svelte/components/package.json to move 0.3.0 -> 0.4.0",
      () => closedCandidateScopePlant(roots, "stale-js-dependency", G18_006_CANDIDATE_SCOPE_MODE),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects an arbitrary internal JS dependency",
      "requires internal JS dependency dependencies:@inflatable-cookie/poodle-core in packages/react/components/package.json to move 0.3.0 -> 0.4.0",
      () =>
        closedCandidateScopePlant(roots, "arbitrary-js-dependency", G18_006_CANDIDATE_SCOPE_MODE),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects a stale Cargo requirement",
      "requires intra-repository Cargo requirement poodle-ir in [dependencies] of packages/contracts/tokens/Cargo.toml to move 0.3.0 -> 0.4.0",
      () =>
        closedCandidateScopePlant(roots, "stale-cargo-requirement", G18_006_CANDIDATE_SCOPE_MODE),
    ),
    await expectedFailure(
      "closed 0.4.0 candidate scope rejects a stale runtime requirement shadowed by a dev-dependency",
      "requires intra-repository Cargo requirement poodle-ir in [dependencies] of packages/contracts/tokens/Cargo.toml to move 0.3.0 -> 0.4.0",
      () =>
        closedCandidateScopePlant(
          roots,
          "shadowed-cargo-requirement",
          G18_006_CANDIDATE_SCOPE_MODE,
        ),
    ),
  ];
}
