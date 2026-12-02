import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  checkReleaseAutomation,
  checkRetainedWorkflows,
  collectGenericCandidateFailures,
  collectReleaseWorkflowFailures,
  collectTaskBoardFailures,
} from "./check-release-automation";
import type { DataValue, Mapping, NpmPublication } from "./check-release-automation";
import { readNpmPublicationAuthority } from "./npm-publication";
import { parseTaskGraph } from "./validation/run-board";

const repoRoot = resolve(import.meta.dir, "..");
const tempRoots: Array<string> = [];

afterAll(() => {
  for (const dir of tempRoots) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function readText(relPath: string): string {
  return readFileSync(join(repoRoot, relPath), "utf8");
}

function isMapping(value: unknown): value is Mapping {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asMapping(value: unknown): Mapping {
  if (!isMapping(value)) {
    throw new Error("expected mapping");
  }
  return value;
}

function loadWorkflow(name: string): Mapping {
  return asMapping(Bun.YAML.parse(readText(`.github/workflows/${name}`)));
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function makeTempRepoCopy(): string {
  const dir = mkdtempSync(join(tmpdir(), "poodle-release-auto-test-"));
  tempRoots.push(dir);
  for (const rel of [
    "effigy.toml",
    "package.json",
    "rust-toolchain.toml",
    "tasks/effigy.tasks.toml",
    "quality/validation-bounds.json",
    "packages/release-manifest.json",
    "packages/core/package.json",
    "packages/svelte/components/package.json",
    ".github/workflows",
  ]) {
    cpSync(join(repoRoot, rel), join(dir, rel), { recursive: true });
  }
  return dir;
}

describe("check-release-automation", () => {
  const toolchain = "1.100.0";
  const effigyVersion = "0.16.0";
  const publication: NpmPublication = readNpmPublicationAuthority(repoRoot);

  test("live repository passes with zero failures", () => {
    expect(checkReleaseAutomation(repoRoot)).toEqual([]);
  });

  test("collectTaskBoardFailures rejects broken qa, qa:board, and ci:rust task definitions", () => {
    const tasks = parseTaskGraph(`
[tasks]
"ir:check" = "true"
"catalogue:check" = "true"
"ci:rust" = [{ task = "ir:check" }]
"qa" = "effigy ci"
"qa:board" = "true"
`);
    const failures = collectTaskBoardFailures(tasks);
    expect(failures).toContain("ci:rust must run catalogue:check");
    expect(failures).toContain("qa must execute the bounded, observable validation runner");
    expect(failures).toContain("the complete aggregate inventory must stay declared as qa:board");
  });

  test("collectGenericCandidateFailures rejects frozen generation, task, and version literals", () => {
    const clean = {
      policy: { mode: "candidate", notes: "generic release authority" },
    } satisfies Record<string, DataValue>;
    expect(collectGenericCandidateFailures(clean)).toEqual([]);

    const planted = {
      generation: { ref: "g18.032" },
      task: { ref: "poodle#315" },
      version: { ref: "0.5.3" },
    } satisfies Record<string, DataValue>;
    const failures = collectGenericCandidateFailures(planted);
    expect(failures).toHaveLength(3);
    expect(failures[0]).toContain("generation");
    expect(failures[1]).toContain("task");
    expect(failures[2]).toContain("version");
  });

  test("checkRetainedWorkflows rejects planted trigger, pin, ordering, secret, and visual-tier regressions", () => {
    const baseWorkflows = new Map<string, Mapping>([
      ["ci-web.yml", loadWorkflow("ci-web.yml")],
      ["ci-rust.yml", loadWorkflow("ci-rust.yml")],
      ["ci-native.yml", loadWorkflow("ci-native.yml")],
      ["ci-visual.yml", loadWorkflow("ci-visual.yml")],
    ]);
    expect(checkRetainedWorkflows(baseWorkflows, toolchain)).toEqual([]);

    // 1. Trigger and branch drift
    const badTrigger = clone(baseWorkflows);
    const web = badTrigger.get("ci-web.yml");
    if (web !== undefined) {
      web.on = { pull_request: { branches: ["develop"] }, workflow_dispatch: {} };
    }
    const triggerFailures = checkRetainedWorkflows(badTrigger, toolchain);
    expect(triggerFailures).toContain(
      "ci-web.yml must trigger only on pull_request, push, workflow_dispatch",
    );
    expect(triggerFailures).toContain("ci-web.yml pull_request trigger must target main only");

    // 2. Non-immutable action reference and npm@latest / NPM_TOKEN
    const badAction = clone(baseWorkflows);
    const native = badAction.get("ci-native.yml");
    const nativeJobs = asMapping(native?.jobs);
    const nativeJob = asMapping(nativeJobs.gpui);
    nativeJob.steps = [
      { uses: "actions/checkout@v4" },
      { run: "npm install -g npm@latest" },
      { env: { TOKEN: "${{ secrets.NPM_TOKEN }}" }, run: "effigy ci:native" },
    ];
    const actionFailures = checkRetainedWorkflows(badAction, toolchain);
    expect(actionFailures.some((f) => f.includes("non-immutable action reference"))).toBe(true);
    expect(actionFailures).toContain(
      "ci-native.yml must not use a registry token or mutable npm version",
    );
    expect(actionFailures).toContain(
      "ci-native.yml must install the channel pinned by rust-toolchain.toml before validation",
    );
    expect(actionFailures).toContain(
      "ci-native.yml must install the Bun pinned by package.json packageManager",
    );

    // 3. ci-visual.yml missing tier mapping and fallback exit
    const badVisual = clone(baseWorkflows);
    const visual = badVisual.get("ci-visual.yml");
    const visualJobs = asMapping(visual?.jobs);
    const visualJob = asMapping(visualJobs.visual);
    const visualSteps = Array.isArray(visualJob.steps) ? visualJob.steps : [];
    for (const rawStep of visualSteps) {
      const step = asMapping(rawStep);
      if (typeof step.run === "string" && step.run.includes("effigy ci:visual")) {
        step.run = 'case "$TIER" in\n  smoke) effigy test:visual-smoke ;;\nesac';
      }
    }
    const visualFailures = checkRetainedWorkflows(badVisual, toolchain);
    expect(visualFailures).toContain("ci-visual.yml must map axis to effigy ci:visual");
    expect(visualFailures).toContain("ci-visual.yml must map sweep to effigy test:visual-sweep");
    expect(visualFailures).toContain("ci-visual.yml must reject unknown tiers");
  });

  test("collectReleaseWorkflowFailures rejects planted permission, guard, dry-run, and path-hardcoding regressions", () => {
    const release = loadWorkflow("release.yml");
    expect(collectReleaseWorkflowFailures(release, publication, effigyVersion)).toEqual([]);

    // 1. Missing OIDC / actions:read permissions
    const badPerms = clone(release);
    const badPermsJob = asMapping(asMapping(badPerms.jobs).npm);
    badPermsJob.permissions = { contents: "read" };
    const permFailures = collectReleaseWorkflowFailures(badPerms, publication, effigyVersion);
    expect(permFailures).toContain(
      "release.yml must grant job-local OIDC permission for trusted publishing",
    );
    expect(permFailures).toContain(
      "release.yml must grant actions:read to download the candidate run artifact",
    );

    // 2. Dry-run input and multiple jobs
    const badJobs = clone(release);
    const onTable = asMapping(badJobs.on);
    const dispatch = asMapping(onTable.workflow_dispatch);
    const inputs = asMapping(dispatch.inputs);
    inputs["dry-run"] = { type: "boolean", default: true };
    asMapping(badJobs.jobs).extra = { "runs-on": "ubuntu-latest", steps: [] };
    const jobFailures = collectReleaseWorkflowFailures(badJobs, publication, effigyVersion);
    expect(jobFailures).toContain("release.yml must have one bounded npm job");
    expect(jobFailures).toContain("release.yml must have no tag dry run");

    // 3. Missing candidate-run-id guard and hardcoded package path
    const badGuard = clone(release);
    const badGuardJob = asMapping(asMapping(badGuard.jobs).npm);
    const steps = Array.isArray(badGuardJob.steps) ? badGuardJob.steps.map(asMapping) : [];
    badGuardJob.steps = steps.filter(
      (step) => !(typeof step.if === "string" && step.if.includes("inputs.candidate-run-id == ''")),
    );
    const firstStep = asMapping(steps[0]);
    firstStep.run = "ls packages/core";
    const guardFailures = collectReleaseWorkflowFailures(badGuard, publication, effigyVersion);
    expect(guardFailures).toContain(
      "publish mode must require a candidate run ID before downloading",
    );
    expect(guardFailures).toContain(
      "release.yml must derive package paths and names from the release manifest",
    );
  });

  test("checkReleaseAutomation catches repository-level bounds and version regressions in a fixture repo", () => {
    const fixture = makeTempRepoCopy();
    expect(checkReleaseAutomation(fixture)).toEqual([]);

    writeFileSync(
      join(fixture, "quality/validation-bounds.json"),
      JSON.stringify({
        boardTimeoutMs: 20 * 60_000,
        childTimeoutMs: 10 * 60_000,
        tasks: { "probe:gpui-specimens": 600_000 },
      }),
    );
    writeFileSync(
      join(fixture, "effigy.toml"),
      readFileSync(join(fixture, "effigy.toml"), "utf8").replace(
        /minimum_effigy_version\s*=\s*"[^"]+"/,
        'minimum_effigy_version = "invalid"',
      ),
    );
    const failures = checkReleaseAutomation(fixture);
    expect(failures).toContain("effigy.toml must pin the minimum Effigy version");
    expect(failures).toContain("the full board must hard-stop at fifteen minutes");
    expect(failures).toContain("no child may run silently for more than five minutes");
    expect(failures).toContain(
      "the named specimen probe must carry an explicit bound at or below five minutes",
    );
  });
});
