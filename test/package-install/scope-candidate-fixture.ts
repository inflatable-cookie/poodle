import type { FixtureFiles } from "./fixture-files";
import { LOCKSTEP_CARGO_LOCK_PATHS, LOCKSTEP_CARGO_MANIFEST_PATHS } from "./scope";
import { commitAll, initPlant, writeFiles } from "./scope-test-fixture";

const CLOSED_CANDIDATE_EVIDENCE = "docs/evidence/nucleus/nucleus-parity-manifest.json";
const CLOSED_CANDIDATE_STAMP = "packages/codegen/generated/json/index.json";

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

export function closedCandidateFiles(version: string): FixtureFiles {
  const files: FixtureFiles = {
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
    [CLOSED_CANDIDATE_STAMP]: `{"generated":{"generator":"poodle-codegen ${version}"}}\n`,
    [CLOSED_CANDIDATE_EVIDENCE]: `${JSON.stringify(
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
        ? ['poodle-ir = { version = "' + version + '", path = "../../contracts/ir" }', ""]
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

type ClosedCandidatePlant = {
  mutateBase?: (files: Record<string, string>) => void;
  mutateCandidate?: (files: Record<string, string>) => void;
  evidenceSourceCommit?: (frozen: string, base: string) => string;
  afterEvidence?: Record<string, string>;
};

export async function plantClosedCandidate(plant: ClosedCandidatePlant = {}): Promise<{
  root: string;
  base: string;
  frozen: string;
  head: string;
}> {
  const root = await initPlant();
  const baseFiles = closedCandidateFiles("0.3.0");
  plant.mutateBase?.(baseFiles);
  await writeFiles(root, baseFiles);
  const base = await commitAll(root, "closed candidate base");
  const candidateFiles = closedCandidateFiles("0.4.0");
  candidateFiles["docs/release-notes/0.4.0.md"] = "# Poodle 0.4.0\n";
  plant.mutateCandidate?.(candidateFiles);
  await writeFiles(root, candidateFiles);
  const frozen = await commitAll(root, "closed candidate frozen release inputs");
  const recorded = plant.evidenceSourceCommit ? plant.evidenceSourceCommit(frozen, base) : frozen;
  await writeFiles(root, {
    [CLOSED_CANDIDATE_EVIDENCE]: `${JSON.stringify(
      {
        schema: "poodle.g16.062-nucleus-parity-manifest.v1",
        resolution: { source_commit: recorded },
      },
      null,
      2,
    )}\n`,
  });
  const evidenceHead = await commitAll(root, "closed candidate evidence");
  if (!plant.afterEvidence) {
    return { root, base, frozen, head: evidenceHead };
  }
  await writeFiles(root, plant.afterEvidence);
  const head = await commitAll(root, "closed candidate extra");
  return { root, base, frozen, head };
}
