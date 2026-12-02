// Spec 071. Read-only checks of the hosted release and validation authority.
import fs from "node:fs";
import path from "node:path";

import { readNpmPublicationAuthority } from "./npm-publication";
import { parseTaskGraph, readBounds } from "./validation/run-board";
import type { TaskNode } from "./validation/run-board";

const root = process.cwd();
const files = ["ci-web.yml", "ci-rust.yml", "ci-native.yml", "ci-visual.yml", "release.yml"];
const certificate = "effigy release:web-certificate";
const verifyCandidate = /\bbun\s+scripts\/verify-npm-candidate\.ts\b/;
const artifact = "poodle-npm-candidate";
const setupEffigy = "inflatable-cookie/setup-effigy";
const setupBun = "oven-sh/setup-bun";
const setupRust = "dtolnay/rust-toolchain";

export type DataValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<DataValue>
  | { [key: string]: DataValue };
export type Mapping = { [key: string]: DataValue };
export type NpmPublication = ReturnType<typeof readNpmPublicationAuthority>;

function isMapping(value: unknown): value is Mapping {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function table(value: unknown): Mapping {
  return isMapping(value) ? value : {};
}

function steps(job: Mapping): Array<Mapping> {
  return Array.isArray(job.steps) ? job.steps.map(table) : [];
}

function workflowSteps(workflow: Mapping): Array<Mapping> {
  return Object.values(table(workflow.jobs)).flatMap((job) => steps(table(job)));
}

function action(step: Mapping): string {
  return typeof step.uses === "string" ? (step.uses.split("@")[0] ?? "") : "";
}

function shell(step: Mapping): string {
  if (typeof step.run !== "string") {
    return "";
  }
  return step.run
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

function commands(step: Mapping): Array<string> {
  return shell(step)
    .replaceAll(/\\\n\s*/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function condition(step: Mapping): string {
  return typeof step.if === "string" ? step.if.replaceAll(/^\s*\$\{\{|\}\}\s*$/g, "").trim() : "";
}

function mode(step: Mapping, name: "candidate" | "publish"): boolean {
  return condition(step).replaceAll(/\s+/g, "") === `inputs.mode=='${name}'`;
}

function dispatchInputs(workflow: Mapping): Mapping {
  return table(table(table(workflow.on).workflow_dispatch).inputs);
}

function taskReferences(tasks: ReadonlyMap<string, TaskNode>, name: string): Array<string> {
  const task = tasks.get(name);
  return task?.kind === "composite"
    ? task.steps.flatMap((step) => (step.kind === "task" ? [step.task] : []))
    : [];
}

export function collectTaskBoardFailures(tasks: ReadonlyMap<string, TaskNode>): Array<string> {
  const found: Array<string> = [];
  const rustChecks = taskReferences(tasks, "ci:rust");
  for (const check of ["ir:check", "catalogue:check"]) {
    if (!rustChecks.includes(check)) {
      found.push(`ci:rust must run ${check}`);
    }
  }
  const qa = tasks.get("qa");
  if (
    qa?.kind !== "command" ||
    !/^bun\s+scripts\/validation\/run-board\.ts\s+qa:board$/.test(qa.command)
  ) {
    found.push("qa must execute the bounded, observable validation runner");
  }
  if (tasks.get("qa:board")?.kind !== "composite") {
    found.push("the complete aggregate inventory must stay declared as qa:board");
  }
  return found;
}

export function collectReleaseWorkflowFailures(
  workflow: Mapping,
  publication: NpmPublication,
  effigyVersion: string,
): Array<string> {
  const found: Array<string> = [];
  const require = (ok: boolean, message: string) => {
    if (!ok) {
      found.push(message);
    }
  };
  const jobs = Object.values(table(workflow.jobs)).map(table);
  require(jobs.length === 1, "release.yml must have one bounded npm job");
  const job = jobs[0] ?? {};
  const ordered = steps(job);
  const allCommands = ordered.flatMap(commands);
  const effigyInvocations = allCommands.flatMap((command) =>
    [...command.matchAll(/\beffigy[ \t]+([A-Za-z0-9:_-]+)/g)].map((match) => `effigy ${match[1]}`),
  );
  const certificateIndex = ordered.findIndex((step) => commands(step).includes(certificate));
  const certificateStep = ordered[certificateIndex];
  require(effigyInvocations.length === 1 &&
    effigyInvocations[0] === certificate &&
    certificateStep !== undefined &&
    mode(
      certificateStep,
      "candidate",
    ), "release.yml must invoke exactly one Effigy certificate entry in candidate mode");
  const effigySetup = ordered.findIndex(
    (step) =>
      action(step) === setupEffigy &&
      table(step.with).version === effigyVersion &&
      condition(step) === "",
  );
  require(effigySetup >= 0 &&
    effigySetup <
      certificateIndex, "release.yml must install the pinned Effigy action before the certificate");

  require(job["runs-on"] === "ubuntu-latest", "release.yml must run on ubuntu-latest");
  require(job["timeout-minutes"] === 10, "release.yml must declare a ten-minute hard job timeout");
  require(table(job.permissions)["id-token"] ===
    "write", "release.yml must grant job-local OIDC permission for trusted publishing");
  require(table(job.permissions).actions ===
    "read", "release.yml must grant actions:read to download the candidate run artifact");
  require(!ordered.some((step) => /rust-toolchain|cargo|gpui/i.test(action(step))) &&
    !allCommands.some((line) =>
      /\b(?:cargo|rustup)\s|Cargo\.toml|\bgpui\b/.test(line),
    ), "release.yml must not carry Rust toolchain setup or native/GPUI commands");

  const inputs = dispatchInputs(workflow);
  const modeInput = table(inputs.mode);
  require(modeInput.type === "choice" &&
    modeInput.default === "candidate" &&
    Array.isArray(modeInput.options) &&
    modeInput.options.length === 2 &&
    modeInput.options.includes("candidate") &&
    modeInput.options.includes(
      "publish",
    ), "release.yml must declare exactly the candidate and publish modes");
  require(!Object.hasOwn(inputs, "dry-run") &&
    !allCommands.some((line) => /--dry-run\b/.test(line)), "release.yml must have no tag dry run");
  require(table(inputs["candidate-run-id"]).type ===
    "string", "publish mode must declare the candidate run ID input");
  require(table(inputs["release-tag"]).type === "string" &&
    ordered.some(
      (step) =>
        action(step) === "actions/checkout" &&
        typeof table(step.with).ref === "string" &&
        /inputs\.mode\s*==\s*'publish'\s*&&\s*inputs\.release-tag\s*\|\|\s*github\.ref/.test(
          String(table(step.with).ref),
        ),
    ), "publish mode must retain the explicit certified-tag recovery checkout");

  const verifyAt = (name: "candidate" | "publish") =>
    ordered.findIndex(
      (step) => mode(step, name) && commands(step).some((line) => verifyCandidate.test(line)),
    );
  const candidateVerify = verifyAt("candidate");
  const upload = ordered.findIndex(
    (step) =>
      action(step) === "actions/upload-artifact" &&
      mode(step, "candidate") &&
      table(step.with).name === artifact &&
      table(step.with).path === "release-artifacts/**" &&
      table(step.with)["if-no-files-found"] === "error",
  );
  require(certificateIndex >= 0 &&
    candidateVerify > certificateIndex &&
    upload >
      candidateVerify, "candidate mode must verify and upload the archive set and its identity manifest after certification");

  const download = ordered.findIndex(
    (step) =>
      mode(step, "publish") &&
      commands(step).some(
        (line) =>
          /\bgh\s+run\s+download\s+"\$\{\{\s*inputs\.candidate-run-id\s*\}\}"/.test(line) &&
          new RegExp(`--name\\s+${artifact}\\b`).test(line) &&
          /--dir\s+release-artifacts\b/.test(line),
      ),
  );
  require(download >= 0, "publish mode must download the named candidate run artifact");

  const publishVerify = verifyAt("publish");
  const publishVerifyStep = ordered[publishVerify];
  require(download >= 0 &&
    publishVerify >
      download, "publish mode must verify the candidate identity after downloading the artifact");
  const verifyCommand =
    publishVerifyStep === undefined
      ? ""
      : (commands(publishVerifyStep).find((line) => verifyCandidate.test(line)) ?? "");
  require(/--manifest\s+release-artifacts\/poodle-npm-candidate\.json\b/.test(verifyCommand) &&
    /--dir\s+release-artifacts\b/.test(
      verifyCommand,
    ), "publish mode must verify the manifest and archives in the downloaded artifact");
  require(/--source-commit\s+"\$\(git\s+rev-parse\s+HEAD\)"/.test(
    verifyCommand,
  ), "publish mode must bind the candidate source commit to the checkout");
  require(/--tag-version\s+"\$\{RELEASE_TAG#v\}"/.test(verifyCommand) &&
    /^\s*\$\{\{\s*inputs\.release-tag\s*!=\s*''\s*&&\s*inputs\.release-tag\s*\|\|\s*github\.ref_name\s*\}\}\s*$/.test(
      String(table(publishVerifyStep?.env).RELEASE_TAG),
    ), "publish mode must bind the candidate version to the tag");

  const mutations = ordered.flatMap((step, index) =>
    commands(step)
      .filter((line) => /\bnpm\s+publish\b/.test(line))
      .map((line) => ({ index, line })),
  );
  const publishMutation = mutations[0];
  const publish = publishMutation?.index ?? -1;
  const publishStep = ordered[publish];
  require(mutations.length === 1 &&
    publishVerify >= 0 &&
    publish > publishVerify &&
    publishStep !== undefined &&
    mode(
      publishStep,
      "publish",
    ), "only explicit publish mode may publish, after candidate verification");
  require(mutations.length === 1 &&
    publishMutation !== undefined &&
    /^npm\s+publish\s+"\.\/\$(?:tarball|\{tarball\})"\s+--access\s+public$/.test(
      publishMutation.line,
    ) &&
    /\btarballs=\(release-artifacts\/\*\.tgz\)/.test(
      shell(publishStep ?? {}),
    ), "publish mode must publish public archives through an explicit local path");

  const requiredGuards = [
    {
      condition: "inputs.release-tag==''&&!startsWith(github.ref,'refs/tags/v')",
      reason: "a versioned dispatch tag",
    },
    {
      condition: "inputs.release-tag!=''&&!startsWith(inputs.release-tag,'v')",
      reason: "a versioned recovery tag",
    },
    { condition: "inputs.candidate-run-id==''", reason: "a candidate run ID" },
  ];
  for (const guard of requiredGuards) {
    require(download >= 0 &&
      ordered
        .slice(0, download)
        .some(
          (step) =>
            condition(step).replaceAll(/\s+/g, "") ===
              `inputs.mode=='publish'&&${guard.condition}` &&
            commands(step).some((line) => /^exit\s+[1-9]\d*$/.test(line)),
        ), `publish mode must require ${guard.reason} before downloading`);
  }

  // The retry belongs to the read-only verification step, after publication.
  const registry = ordered.findIndex((step) => /\bnpm\s+view\b/.test(shell(step)));
  const registryStep = ordered[registry];
  const retry = shell(registryStep ?? {});
  const attempts = Number(/\bfor\s+\w+\s+in\s+\{1\.\.([1-9]\d*)\}/.exec(retry)?.[1]);
  const delay = Number(/^\s*sleep\s+([1-9]\d*)\s*$/m.exec(retry)?.[1]);
  require(publish >= 0 &&
    registry > publish &&
    registryStep !== undefined &&
    mode(registryStep, "publish") &&
    /\bnpm\s+view\s+--prefer-online\b/.test(retry) &&
    attempts > 1 &&
    attempts * delay <
      600, "registry verification must retain its bounded, cache-revalidating processing-delay retry");

  const names = publication.packages.map((entry) => entry.name).sort();
  require(names.join(",") ===
    "@inflatable-cookie/poodle-core,@inflatable-cookie/poodle-svelte", `release manifest npm publication set must be exactly core and Svelte; found ${names.join(", ") || "none"}`);
  const activeWorkflow = {
    ...workflow,
    jobs: [{ ...job, steps: ordered.map((step) => ({ ...step, run: shell(step) })) }],
  };
  require(!/packages\/(?:core|svelte|react)|@inflatable-cookie\/poodle-react/.test(
    JSON.stringify(activeWorkflow),
  ), "release.yml must derive package paths and names from the release manifest");

  return found;
}

export function collectGenericCandidateFailures(
  surfaces: Record<string, DataValue>,
): Array<string> {
  const frozen = /\bg\d+\.\d{3}\b|\bpoodle#\d+\b|(?<![\w.])(?:v\d+|0)\.\d+\.\d+\b/;
  return Object.entries(surfaces).flatMap(([name, policy]) =>
    frozen.test(JSON.stringify(policy) ?? "")
      ? [`${name} must not freeze a generation, task, or version in active release policy`]
      : [],
  );
}

export function checkRetainedWorkflows(
  workflows: ReadonlyMap<string, Mapping>,
  toolchain: unknown,
): Array<string> {
  const failures: Array<string> = [];
  for (const [file, workflow] of workflows) {
    const ordered = workflowSteps(workflow);
    const triggers = table(workflow.on);
    const selector = {
      "ci-web.yml": "ci:web",
      "ci-rust.yml": "ci:rust",
      "ci-native.yml": "ci:native",
    }[file];
    const expectedEvents =
      file === "ci-web.yml" || file === "ci-rust.yml"
        ? ["pull_request", "push", "workflow_dispatch"]
        : ["workflow_dispatch"];
    if (Object.keys(triggers).sort().join(",") !== expectedEvents.join(",")) {
      failures.push(`${file} must trigger only on ${expectedEvents.join(", ")}`);
    }
    for (const event of expectedEvents.filter((key) => key !== "workflow_dispatch")) {
      const branches = table(triggers[event]).branches;
      if (!Array.isArray(branches) || branches.length !== 1 || branches[0] !== "main") {
        failures.push(`${file} ${event} trigger must target main only`);
      }
    }
    for (const step of ordered) {
      if (
        step.uses !== undefined &&
        !(typeof step.uses === "string" && /^[^@\s]+\/[^@\s]+@[0-9a-f]{40}$/.test(step.uses))
      ) {
        failures.push(`${file} has a non-immutable action reference: ${String(step.uses)}`);
      }
    }
    const run = ordered.findIndex(
      (step) => selector !== undefined && commands(step).includes(`effigy ${selector}`),
    );
    if (selector !== undefined && run < 0) {
      failures.push(`${file} must run effigy ${selector}`);
    }
    if (file === "ci-rust.yml" || file === "ci-native.yml") {
      const rust = ordered.findIndex(
        (step) => action(step) === setupRust && table(step.with).toolchain === toolchain,
      );
      if (typeof toolchain !== "string" || rust < 0 || rust >= run) {
        failures.push(
          `${file} must install the channel pinned by rust-toolchain.toml before validation`,
        );
      }
    }
    if (file !== "ci-rust.yml") {
      const bun = ordered.findIndex(
        (step) =>
          action(step) === setupBun &&
          table(step.with)["bun-version-file"] === "package.json" &&
          table(step.with)["bun-version"] === undefined,
      );
      if (bun < 0 || (file === "ci-native.yml" && bun >= run)) {
        failures.push(`${file} must install the Bun pinned by package.json packageManager`);
      }
    }
    if (
      ordered.flatMap(commands).some((line) => /\bnpm@latest\b/.test(line)) ||
      JSON.stringify(workflow).includes("NPM_TOKEN")
    ) {
      failures.push(`${file} must not use a registry token or mutable npm version`);
    }
  }

  const visual = workflows.get("ci-visual.yml") ?? {};
  const dispatch = workflowSteps(visual).find((step) =>
    /\binputs\.tier\b/.test(JSON.stringify(step.env) ?? ""),
  );
  const branches = shell(dispatch ?? {});
  for (const [tier, selector] of [
    ["smoke", "test:visual-smoke"],
    ["axis", "ci:visual"],
    ["sweep", "test:visual-sweep"],
  ]) {
    if (!new RegExp(`^\\s*${tier}\\)\\s*effigy\\s+${selector}\\s*;;`, "m").test(branches)) {
      failures.push(`ci-visual.yml must map ${tier} to effigy ${selector}`);
    }
  }
  if (!/^\s*\*\)[^]*?\bexit\s+[1-9]\d*[^]*?;;/m.test(branches)) {
    failures.push("ci-visual.yml must reject unknown tiers");
  }
  return failures;
}

export function checkReleaseAutomation(repoRoot: string = root): Array<string> {
  const read = (file: string) => fs.readFileSync(path.join(repoRoot, file), "utf8");
  const manifest = table(Bun.TOML.parse(read("effigy.toml")));
  const effigyVersion = table(manifest.manifest).minimum_effigy_version;
  const releasePolicy = table(manifest.release);
  const gate = table(table(releasePolicy.gates).headless);
  const tasks = parseTaskGraph(read("tasks/effigy.tasks.toml"));
  const toolchain = table(table(Bun.TOML.parse(read("rust-toolchain.toml"))).toolchain).channel;
  const workflows = new Map(
    files.map((file) => [file, table(Bun.YAML.parse(read(`.github/workflows/${file}`)))]),
  );
  const release = workflows.get("release.yml") ?? {};
  const publication = readNpmPublicationAuthority(repoRoot);
  const failures = [
    ...checkRetainedWorkflows(workflows, toolchain),
    ...collectTaskBoardFailures(tasks),
    ...checkTaskBoardPlants(tasks),
  ];
  if (typeof effigyVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(effigyVersion)) {
    failures.push("effigy.toml must pin the minimum Effigy version");
  } else {
    const workflowFailures = collectReleaseWorkflowFailures(release, publication, effigyVersion);
    failures.push(...workflowFailures);
    if (workflowFailures.length === 0) {
      failures.push(...checkReleasePlants(release, publication, effigyVersion));
    }
  }

  const certificateTask = tasks.get("release:web-certificate");
  const expectedSteps = ["release:web-admission", "release:web-archive"];
  if (
    gate.command !== certificate ||
    certificateTask?.kind !== "composite" ||
    certificateTask.steps.length !== expectedSteps.length ||
    taskReferences(tasks, "release:web-certificate").join(",") !== expectedSteps.join(",") ||
    !expectedSteps.every((name) => tasks.has(name))
  ) {
    failures.push(
      "the headless release gate must use the npm certificate, with admission then archive certification",
    );
  }

  const bounds = readBounds(path.join(repoRoot, "quality/validation-bounds.json"));
  const specimen = bounds.tasks["probe:gpui-specimens"];
  if (!(bounds.boardTimeoutMs > 0 && bounds.boardTimeoutMs <= 15 * 60_000)) {
    failures.push("the full board must hard-stop at fifteen minutes");
  }
  if (!(bounds.childTimeoutMs > 0 && bounds.childTimeoutMs <= 5 * 60_000)) {
    failures.push("no child may run silently for more than five minutes");
  }
  if (!(specimen !== undefined && specimen > 0 && specimen <= 5 * 60_000)) {
    failures.push("the named specimen probe must carry an explicit bound at or below five minutes");
  }

  // Tool versions are validated separately. Scan policy and commands rather
  // than the action versions and comments surrounding them.
  const policySteps = workflowSteps(release).filter(
    (step) => ![setupEffigy, setupBun, "actions/setup-node"].includes(action(step)),
  );
  failures.push(
    ...collectGenericCandidateFailures({
      "release workflow inputs": dispatchInputs(release),
      "release workflow steps": policySteps.map((step) => ({ ...step, run: shell(step) })),
      "Effigy release policy": releasePolicy,
      "Effigy certificate tasks": expectedSteps.map((name) => tasks.get(name)),
    }),
  );
  const rootManifest: unknown = JSON.parse(read("package.json"));
  const version =
    typeof rootManifest === "object" &&
    rootManifest !== null &&
    "version" in rootManifest &&
    typeof rootManifest.version === "string"
      ? rootManifest.version
      : undefined;
  for (const literal of [version, "g42.123-candidate", "poodle#123"]) {
    if (
      literal === undefined ||
      collectGenericCandidateFailures({ planted: { target: literal } }).length !== 1
    ) {
      failures.push(`active policy must reject a frozen candidate identity: ${String(literal)}`);
    }
  }
  for (const entry of publication.packages) {
    if (!fs.existsSync(path.join(repoRoot, entry.path, "package.json"))) {
      failures.push(`release manifest package path ${entry.path} has no package.json`);
    }
  }

  return failures;
}

function checkTaskBoardPlants(tasks: ReadonlyMap<string, TaskNode>): Array<string> {
  const failures: Array<string> = [];
  const rust = tasks.get("ci:rust");
  if (rust?.kind !== "composite") {
    return failures;
  } // The live-board check reports this.
  for (const check of ["ir:check", "catalogue:check"]) {
    const planted = new Map(tasks);
    planted.set("ci:rust", {
      ...rust,
      steps: rust.steps.filter((step) => step.kind !== "task" || step.task !== check),
    });
    if (!collectTaskBoardFailures(planted).includes(`ci:rust must run ${check}`)) {
      failures.push(`the task-board checker must reject a missing ${check} in ci:rust`);
    }
  }
  const missingBoardCases: ReadonlyArray<readonly [string, string]> = [
    ["qa", "qa must execute"],
    ["qa:board", "inventory must stay declared"],
  ];
  for (const [task, message] of missingBoardCases) {
    const planted = new Map(tasks);
    planted.delete(task);
    if (!collectTaskBoardFailures(planted).some((failure) => failure.includes(message))) {
      failures.push(`the task-board checker must reject a missing ${task}`);
    }
  }
  return failures;
}

function checkReleasePlants(
  workflow: Mapping,
  publication: NpmPublication,
  version: string,
): Array<string> {
  const jobs = table(workflow.jobs);
  const [jobName] = Object.keys(jobs);
  if (jobName === undefined) {
    return ["release plant could not locate a job"];
  }
  const job = table(jobs[jobName]);
  const original = steps(job);
  const withJob = (changes: Mapping): Mapping =>
    Object.fromEntries([
      ...Object.entries(workflow),
      [
        "jobs",
        Object.fromEntries([
          ...Object.entries(jobs),
          [jobName, Object.fromEntries([...Object.entries(job), ...Object.entries(changes)])],
        ]),
      ],
    ]);
  // Change parsed steps so action hash rotations and YAML formatting cannot
  // decide whether a negative reaches the guard it exercises.
  const editStep = (match: (step: Mapping) => boolean, changes: Mapping): Mapping => {
    if (!original.some(match)) {
      throw new Error("release plant could not locate its target step");
    }
    return withJob({
      steps: original.map((step) => (match(step) ? { ...step, ...changes } : step)),
    });
  };
  const certify = (step: Mapping) => commands(step).includes(certificate);
  const publish = (step: Mapping) => /\bnpm\s+publish\b/.test(shell(step));
  const verify = (step: Mapping) => mode(step, "publish") && verifyCandidate.test(shell(step));
  const registry = (step: Mapping) => /\bnpm\s+view\b/.test(shell(step));
  const single = editStep(certify, { run: `# certificate\n${certificate}\n` });
  const failures = collectReleaseWorkflowFailures(single, publication, version).map(
    (failure) => `one certificate in a multiline run block must pass: ${failure}`,
  );
  const plants = [
    { scenario: editStep(certify, { run: "effigy qa" }), expect: /exactly one Effigy certificate/ },
    {
      scenario: editStep(certify, { run: `${certificate}\neffigy docs:lint` }),
      expect: /exactly one Effigy certificate/,
    },
    {
      scenario: editStep(certify, { run: `${certificate}\n${certificate}` }),
      expect: /exactly one Effigy certificate/,
    },
    {
      scenario: editStep(certify, { if: "inputs.mode == 'publish'" }),
      expect: /certificate entry in candidate mode/,
    },
    {
      scenario: withJob({ steps: [{ uses: `${setupRust}@${"0".repeat(40)}` }, ...original] }),
      expect: /Rust toolchain setup/,
    },
    { scenario: withJob({ "runs-on": "macos-latest" }), expect: /must run on ubuntu-latest/ },
    { scenario: withJob({ "timeout-minutes": undefined }), expect: /ten-minute hard job timeout/ },
    {
      scenario: withJob({ steps: original.filter((step) => action(step) !== setupEffigy) }),
      expect: /install the pinned Effigy action/,
    },
    {
      scenario: editStep(publish, { run: "cd packages/core\nnpm publish --access public" }),
      expect: /explicit local path/,
    },
    {
      scenario: editStep(publish, {
        run: 'tarballs=(release-artifacts/*.tgz)\nnpm publish "$tarball" --access public',
      }),
      expect: /explicit local path/,
    },
    { scenario: editStep(publish, { if: undefined }), expect: /only explicit publish mode/ },
    {
      scenario: editStep((step) => action(step) === "actions/checkout", { with: {} }),
      expect: /certified-tag recovery checkout/,
    },
    {
      scenario: editStep(registry, { run: 'npm view --prefer-online "$spec" version' }),
      expect: /bounded, cache-revalidating/,
    },
    {
      scenario: editStep(registry, {
        run: 'for attempt in {1..5}; do\n npm view "$spec" version\n sleep 5\ndone',
      }),
      expect: /bounded, cache-revalidating/,
    },
    {
      scenario: {
        ...workflow,
        on: {
          workflow_dispatch: {
            inputs: {
              ...dispatchInputs(workflow),
              mode: {
                type: "choice",
                default: "candidate",
                options: ["candidate", "publish", "dry-run"],
              },
            },
          },
        },
      },
      expect: /exactly the candidate and publish modes/,
    },
    {
      scenario: editStep(verify, {
        run: 'bun scripts/verify-npm-candidate.ts --tag-version "${RELEASE_TAG#v}"',
      }),
      expect: /bind the candidate source commit/,
    },
    {
      scenario: editStep((step) => action(step) === "actions/upload-artifact", {
        with: { name: artifact },
      }),
      expect: /upload the archive set/,
    },
  ];
  for (const { scenario, expect } of plants) {
    const result = collectReleaseWorkflowFailures(scenario, publication, version);
    if (!result.some((failure) => expect.test(failure))) {
      failures.push(
        `release plant must report ${expect}, got ${result.join("; ") || "no failures"}`,
      );
    }
  }

  const reactPublication = {
    ...publication,
    packages: [
      ...publication.packages,
      { name: "@inflatable-cookie/poodle-react", path: "packages/react/components" },
    ],
  };
  if (
    !collectReleaseWorkflowFailures(workflow, reactPublication, version).some((failure) =>
      failure.includes("exactly core and Svelte"),
    )
  ) {
    failures.push("adding React to the release authority must fail the checker");
  }

  return failures;
}

if (import.meta.main) {
  const failures = checkReleaseAutomation();
  if (failures.length > 0) {
    console.error("release automation static check: FAIL");
    for (const failure of failures) {
      console.error(`- ${failure}`);
    }
    process.exitCode = 1;
  } else {
    console.log(
      "release automation static check: pass (workflow, task graph, and planted regressions)",
    );
  }
}
