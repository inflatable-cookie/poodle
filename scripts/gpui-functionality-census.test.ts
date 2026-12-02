import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { GPUI_LOCKFILE, NATIVE_SELECTOR } from "./evidence/census-schema";
import { validatePinAncestry } from "./evidence/git";
import { EXPECTED_MOUNTED_BEHAVIOUR_TESTS, HEADLESS_TEST_FILE } from "./evidence/mounted-tests";
import {
  AXIS_TEST_SIGNALS,
  CENSUS_AXES,
  PLATFORM_LANGUAGE,
  RECEIPT_SCHEMA,
  admitReceiptTextAxes,
  admitTestAxes,
  CENSUS_JSON_PATH,
  EXECUTION_RECORD_PATH,
  EXECUTION_SCHEMA,
  MANIFEST_PATH,
  deriveLiveA2Clearances,
  expectedTestReceiptContent,
  extractTestBody,
  loadExecutionRecord,
  observedDriver,
  observedRenderer,
  parsePreviewPackageVersion,
  recordExpectedTestExecution,
  recordSelectorResult,
  sha256Hex,
  testBodySha256,
  validateCapabilityManifest,
  validateCensusDoc,
  validateReceiptPackageVersion,
} from "./gpui-functionality-census";
import type { CensusDoc, ExecutionRecord, ManifestEntry } from "./gpui-functionality-census";

const axes = [...CENSUS_AXES];
const repositoryRoot = path.resolve(import.meta.dir, "..");

function manifestEntry(overrides: Partial<ManifestEntry> = {}): ManifestEntry {
  return {
    component: "Button",
    portable: true,
    contract: "docs/contracts/components/button.md",
    substrate: "general-composite",
    required: [...axes],
    notApplicable: [],
    ...overrides,
  };
}

function censusDoc(): CensusDoc {
  const census: Omit<CensusDoc, "manifest"> = JSON.parse(
    readFileSync(path.join(repositoryRoot, CENSUS_JSON_PATH), "utf8"),
  );
  const { entries }: { entries: Array<ManifestEntry> } = JSON.parse(
    readFileSync(path.join(repositoryRoot, MANIFEST_PATH), "utf8"),
  );
  return { ...census, manifest: entries };
}

describe("g18.001 census oracles", () => {
  it("accepts the committed census with its complete manifest", () => {
    expect(() => validateCensusDoc(censusDoc())).not.toThrow();
  });

  it("denominator oracle: rejects a duplicated component row", () => {
    const doc = censusDoc();
    const first = doc.rows[0];
    if (!first) {
      throw new Error("Expected at least one census row.");
    }
    doc.rows.push({ ...first });
    expect(() => validateCensusDoc(doc)).toThrow(`Census duplicates ${first.component}.`);
  });

  it("denominator oracle: rejects a dropped portable Listbox row", () => {
    const doc = censusDoc();
    const listbox = doc.rows.findIndex((row) => row.component === "Listbox" && row.portable);
    expect(listbox).toBeGreaterThanOrEqual(0);
    doc.rows.splice(listbox, 1);
    expect(() => validateCensusDoc(doc)).toThrow(
      `Census must carry exactly ${doc.denominator.public} rows, found ${doc.rows.length}.`,
    );
  });

  it("stale-test oracle: a renamed expected test admits nothing", () => {
    const name = "a_mounted_button_carries_its_controls_target";
    expect(extractTestBody(repositoryRoot, name)).toBeDefined();
    expect(extractTestBody(repositoryRoot, `${name}_renamed`)).toBeUndefined();
  });

  it("test-body oracle: appended test docs stay outside the previous body", () => {
    const body = extractTestBody(
      repositoryRoot,
      "toast_stack_action_removal_hands_focus_on_or_leaves_it_alone",
    );
    expect(body).toBeDefined();
    expect(body!.trimEnd().endsWith("\n}")).toBe(true);
    expect(body).not.toContain("Spinner parity against the Svelte contract");
  });

  it("claim-overreach oracle: a pointer-only body never admits keyboard_focus", () => {
    const body = [
      "run_headless(|cx| {",
      "  let payloads = Arc::new(Mutex::new(Vec::new()));",
      "  let sink = Arc::clone(&payloads);",
      "  let node = poodle_render::button(&spec, &ctx, Some(Arc::new(move |next| sink.lock().unwrap().push(next))));",
      "  let mut driver = HeadlessDriver::new(cx, node);",
      "  driver.pointer_activate();",
      "  assert_eq!(payloads.lock().unwrap().as_slice(), [true]);",
      "});",
    ].join("\n");
    const admission = admitTestAxes(body);
    expect(admission.production).toBe(true);
    expect(admission.axes).toContain("pointer");
    expect(admission.axes).toContain("events");
    expect(admission.axes).not.toContain("keyboard_focus");
    expect(admission.axes).not.toContain("accessibility");
    expect(admission.axes).not.toContain("visual");
  });

  it("backend-bypass oracle: a direct handler call without the mounted backend admits nothing", () => {
    const body = [
      "fn button_handler_unit() {",
      "  let count = counting_handler();",
      "  (count.0)();",
      "  assert_eq!(*count.1.lock().unwrap(), 1);",
      "}",
    ].join("\n");
    const admission = admitTestAxes(body);
    expect(admission.production).toBe(false);
    expect(admission.axes).toEqual([]);
  });

  it("backend-bypass oracle: a renderer unit test without HeadlessDriver admits nothing", () => {
    const body = [
      "fn button_node_shape() {",
      "  let node = poodle_render::button(&spec, &ctx, None);",
      '  assert_eq!(node.id, Some("x".into()));',
      "}",
    ].join("\n");
    const admission = admitTestAxes(body);
    expect(admission.production).toBe(false);
    expect(admission.axes).toEqual([]);
  });

  it("production-mount oracle: imported node-compat components mount through the renderer", () => {
    const source = readFileSync(
      path.join(repositoryRoot, "packages/gpui/preview/tests/headless_regressions.rs"),
      "utf8",
    );
    const cases = [
      "gpui_mounted_selection_summary_split_actions_and_accessible_names",
      "gpui_mounted_nav_card_link_button_actions_and_accessibility",
    ];
    for (const name of cases) {
      const body = extractTestBody(repositoryRoot, name);
      expect(body, name).toBeDefined();
      const admission = admitTestAxes(body!, source, name);
      expect(admission.production, name).toBe(true);
      expect(admission.axes, name).toContain("semantic");
      expect(observedRenderer(body!, source, name), name).toMatch(/^node_compat-import:/);
    }
  });

  it("widened-A2 oracle: platform language can never justify not-applicable", () => {
    const entry = manifestEntry({
      component: "Checkbox",
      contract: "docs/contracts/components/checkbox.md",
      required: ["semantic", "events", "pointer", "visual"],
      notApplicable: [
        {
          axis: "keyboard_focus",
          reason:
            "No native accessibility tree on gpui 0.2.2, so keyboard and focus are not applicable (A2 hold).",
          contractRef: "docs/contracts/003-native-accessibility.md#A2",
        },
        {
          axis: "accessibility",
          reason: "Upstream publication hold makes accessibility not-applicable.",
          contractRef: "docs/contracts/003-native-accessibility.md#Consequences For Planning",
        },
      ],
    });
    expect(() => validateCapabilityManifest([entry])).toThrow(/A2|platform/i);
  });

  it("widened-A2 oracle: the platform detector matches every known phrasing", () => {
    for (const phrase of [
      "blocked on A2",
      "no platform tree yet",
      "waits on accesskit projection",
      "gpui-apple cannot build",
      "upstream has not published",
      "pinned at 0.2.2",
      "publication hold",
      "no assistive-technology proof available",
    ]) {
      expect(PLATFORM_LANGUAGE.test(phrase), phrase).toBe(true);
    }
  });

  it("manifest oracle: required plus not-applicable must partition the closed axes", () => {
    const entry = manifestEntry({ required: ["semantic"] });
    expect(() => validateCapabilityManifest([entry])).toThrow(/partition/i);
  });

  it("overclaim oracle: construction language can never read as functional completion", () => {
    const doc = censusDoc();
    doc.crossRuntime.constructionClaim =
      "Every portable route constructs, so the catalogue is fully functional.";
    expect(() => validateCensusDoc(doc)).toThrow(/Census cross-runtime summary overclaims/);
  });

  it("overclaim oracle: holds stay off every axis except accessibility", () => {
    const doc = censusDoc();
    const first = doc.rows[0];
    if (!first) {
      throw new Error("Expected at least one census row.");
    }
    first.holds = [
      {
        axis: "keyboard_focus",
        kind: "A2-platform-hold",
        note: "Keyboard held by the platform gate.",
        ref: "docs/contracts/003-native-accessibility.md",
      },
    ];
    expect(() => validateCensusDoc(doc)).toThrow(/Census holds stay narrow: accessibility only/);
  });

  it("A2 oracle: clearance needs both live tree assertions and a portable component", () => {
    const passed = {
      outcome: "passed" as const,
      cleanTree: { outcome: "passed" },
      plantedUnnamedControl: { outcome: "passed" },
      a2ClearedComponents: ["Slider"],
    };
    expect(deriveLiveA2Clearances(passed, ["Button", "Slider"])).toEqual(new Set(["Slider"]));
    expect(() =>
      deriveLiveA2Clearances(
        {
          ...passed,
          plantedUnnamedControl: { outcome: "failed" },
          a2ClearedComponents: ["Slider"],
        },
        ["Button", "Slider"],
      ),
    ).toThrow(/both tree assertions/);
    expect(() => deriveLiveA2Clearances(passed, ["Button"])).toThrow(/non-portable or unknown/);
    expect(() =>
      deriveLiveA2Clearances({ ...passed, outcome: "blocked", a2ClearedComponents: ["Slider"] }, [
        "Button",
        "Slider",
      ]),
    ).toThrow(/blocked live platform proof/);
  });

  it("receipt-text oracle: pointer-only prose never admits keyboard_focus", () => {
    const axes = admitReceiptTextAxes(
      "mount the control and activate it through mounted pointer input; the callback emits exactly once",
    );
    expect(axes).toContain("semantic");
    expect(axes).toContain("pointer");
    expect(axes).toContain("events");
    expect(axes).not.toContain("keyboard_focus");
  });

  it("signal table covers every closed axis", () => {
    for (const axis of axes) {
      expect(AXIS_TEST_SIGNALS[axis].length).toBeGreaterThan(0);
    }
  });

  it("evidence-text oracle: receipts store matched body text, not patterns", () => {
    const body = [
      "run_headless(|cx| {",
      "  let node = poodle_render::button(&spec, &ctx, handler);",
      "  let mut driver = HeadlessDriver::new(cx, node);",
      "  driver.pointer_activate();",
      "  assert_eq!(count.lock().unwrap().as_slice(), [1]);",
      "});",
    ].join("\n");
    const admission = admitTestAxes(body);
    for (const fragment of admission.signals.pointer) {
      expect(fragment).not.toContain("/");
      expect(body).toContain(fragment);
    }
    expect(observedDriver(body, "", "")).toBe("HeadlessDriver::new");
    expect(observedRenderer(body, "", "")).toBe("poodle_render::button");
  });

  it("announce-hardening oracle: prose alone without the read idiom admits no accessibility", () => {
    const body = [
      "run_headless(|cx| {",
      "  let node = poodle_render::button(&spec, &ctx, handler);",
      "  let mut driver = HeadlessDriver::new(cx, node);",
      "  driver.pointer_activate();",
      "  // announcement role is carried by the host, asserted elsewhere",
      "  assert_eq!(count.lock().unwrap().as_slice(), [1]);",
      "});",
    ].join("\n");
    const admission = admitTestAxes(body);
    expect(admission.production).toBe(true);
    expect(admission.axes).not.toContain("accessibility");
  });

  it("formatting-tolerance oracle: a chain rustfmt splits across lines claims what the one-line form claims", () => {
    // poodle#072 census ruling (2026-09-30): formatting must never change a
    // census claim. rustfmt wrapped `n.a11y.label` onto separate chain lines
    // and the one-line `a11y\.` matcher dropped a true accessibility
    // admission; the matcher and the claim must be wrap-invariant.
    const mounted = [
      "run_headless(|cx| {",
      "  let node = poodle_render::button(&spec, &ctx, handler);",
      "  let mut driver = HeadlessDriver::new(cx, node);",
      "  driver.pointer_activate();",
    ];
    const oneLine = admitTestAxes(
      [
        ...mounted,
        '  assert!(give_first_id(&mut node, "card-switch", &|n| n.a11y.label.as_deref() == Some("Ready")));',
        "});",
      ].join("\n"),
    );
    const split = admitTestAxes(
      [
        ...mounted,
        '  assert!(give_first_id(&mut node, "card-switch", &|n| n',
        "    .a11y",
        "    .label",
        "    .as_deref()",
        '    == Some("Ready")));',
        "});",
      ].join("\n"),
    );
    expect(oneLine.production).toBe(true);
    expect(split.production).toBe(true);
    expect(oneLine.axes).toContain("accessibility");
    expect(split.axes).toEqual(oneLine.axes);
    expect(split.signals.accessibility.map((fragment) => fragment.replaceAll(/\s+/g, ""))).toEqual(
      oneLine.signals.accessibility.map((fragment) => fragment.replaceAll(/\s+/g, "")),
    );
  });
});

describe("g18.031 census release provenance", () => {
  it("planted-manifest law: a preview bump flows into emitted receipt content", () => {
    const planted = '[package]\nname = "poodle-gpui-preview"\nversion = "0.4.0"\n';
    const version = parsePreviewPackageVersion(planted);
    expect(version).toBe("0.4.0");
    const content = expectedTestReceiptContent({
      component: "Button",
      test: "a_mounted_button_carries_its_controls_target",
      command: "effigy regressions:native",
      axes: ["semantic"],
      signals: {
        semantic: ["assert"],
        events: [],
        pointer: [],
        keyboard_focus: [],
        accessibility: [],
        visual: [],
      },
      driver: "HeadlessDriver::new",
      renderer: "poodle_render::button",
      packageVersion: version,
      sourceCommit: "d8e174fb40b2634b7d00018c721816ffc037d712",
      lockfileSha256: "0".repeat(64),
      runId: "planted-run",
      bodySha256: "0".repeat(64),
    });
    const receipt: unknown = JSON.parse(content);
    expect(
      typeof receipt === "object" && receipt !== null && "schema" in receipt
        ? receipt.schema
        : undefined,
    ).toBe(RECEIPT_SCHEMA);
    expect(
      typeof receipt === "object" && receipt !== null && "package_version" in receipt
        ? receipt.package_version
        : undefined,
    ).toBe("0.4.0");
  });

  it("fail-closed law: missing, duplicate, and malformed versions are rejected", () => {
    expect(() => parsePreviewPackageVersion('[package]\nname = "poodle-gpui-preview"\n')).toThrow(
      /one version/i,
    );
    expect(() =>
      parsePreviewPackageVersion('[package]\nversion = "0.3.0"\nversion = "0.4.0"\n'),
    ).toThrow(/one version/i);
    expect(() => parsePreviewPackageVersion("[package]\nversion = 0.4\n")).toThrow(
      /quoted semver/i,
    );
    expect(() => parsePreviewPackageVersion('[package]\nversion = "release"\n')).toThrow(
      /quoted semver/i,
    );
    expect(() =>
      parsePreviewPackageVersion('[package]\nversion = "0.3.0"\n\n[package]\nversion = "0.4.0"\n'),
    ).toThrow(/one \[package\]/i);
  });

  it("stale-receipt law: a receipt version that disagrees with the live manifest is rejected", () => {
    expect(validateReceiptPackageVersion("0.3.0", "0.3.0", "Button")).toBe("0.3.0");
    expect(() => validateReceiptPackageVersion("0.2.0", "0.3.0", "Button")).toThrow(
      /preview manifest/i,
    );
    expect(() => validateReceiptPackageVersion(undefined, "0.3.0", "Button")).toThrow(
      /preview manifest/i,
    );
  });
});

type ExecutionFixture = {
  root: string;
  recordPath: string;
  commitWithoutLockfile: string;
  git: (...args: Array<string>) => string;
};

function writeFixtureRecord(file: string, record: ExecutionRecord): void {
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
}

function withExecutionFixture(run: (fixture: ExecutionFixture) => void): void {
  const root = mkdtempSync(path.join(tmpdir(), "poodle-census-execution-"));
  const git = (...args: Array<string>): string =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" }).trimEnd();
  try {
    git("init", "--quiet", "--template=", "--object-format=sha1");
    git("config", "user.name", "Poodle fixture");
    git("config", "user.email", "fixture@example.com");
    git("config", "commit.gpgSign", "false");
    git("config", "core.hooksPath", ".git/hooks");
    git("commit", "--quiet", "--allow-empty", "-m", "Start fixture");
    const commitWithoutLockfile = git("rev-parse", "HEAD");

    const expectedTests = new Set(Object.values(EXPECTED_MOUNTED_BEHAVIOUR_TESTS).flat());
    const lock = "fixture lockfile v1\n";
    for (const [file, contents] of [
      [GPUI_LOCKFILE, lock],
      [
        HEADLESS_TEST_FILE,
        [...expectedTests]
          .map((name) => `#[test]\nfn ${name}() {\n    assert!(true);\n}\n`)
          .join("\n"),
      ],
    ] as const) {
      const absolute = path.join(root, file);
      mkdirSync(path.dirname(absolute), { recursive: true });
      writeFileSync(absolute, contents);
    }
    git("add", "--", GPUI_LOCKFILE, HEADLESS_TEST_FILE);
    git("commit", "--quiet", "-m", "Pin lockfile and test source");

    const results: ExecutionRecord["results"] = {};
    for (const name of expectedTests) {
      const hash = testBodySha256(root, name);
      if (hash === undefined) {
        throw new Error(`Fixture test ${name} has no body.`);
      }
      results[name] = { outcome: "passed", body_sha256: hash };
    }
    const recordPath = path.join(root, EXECUTION_RECORD_PATH);
    mkdirSync(path.dirname(recordPath), { recursive: true });
    writeFixtureRecord(recordPath, {
      schema: EXECUTION_SCHEMA,
      command: NATIVE_SELECTOR,
      source_commit: git("rev-parse", "HEAD"),
      lockfile: GPUI_LOCKFILE,
      lockfile_sha256: sha256Hex(lock),
      run_id: "default-fixture-run",
      selector_outcome: "passed",
      results,
    });
    git("add", "--", EXECUTION_RECORD_PATH);
    git("commit", "--quiet", "-m", "Record fixture run");
    run({ root, recordPath, commitWithoutLockfile, git });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function captureGitArguments(root: string, run: () => void): Array<unknown> {
  const trace = path.join(root, ".git", "evidence-trace.jsonl");
  const previous = process.env.GIT_TRACE2_EVENT;
  process.env.GIT_TRACE2_EVENT = trace;
  try {
    run();
  } finally {
    if (previous === undefined) {
      delete process.env.GIT_TRACE2_EVENT;
    } else {
      process.env.GIT_TRACE2_EVENT = previous;
    }
  }
  const invocations: Array<unknown> = [];
  if (existsSync(trace)) {
    for (const line of readFileSync(trace, "utf8").trimEnd().split("\n")) {
      const event: unknown = JSON.parse(line);
      if (
        typeof event === "object" &&
        event !== null &&
        "event" in event &&
        event.event === "start" &&
        "argv" in event
      ) {
        invocations.push(event.argv);
      }
    }
  }
  return invocations;
}

const LEGACY_TEST = EXPECTED_MOUNTED_BEHAVIOUR_TESTS.Avatar;
const RERUN_TEST = EXPECTED_MOUNTED_BEHAVIOUR_TESTS.Box;
const LITERAL_RUN_ID = String.raw`fixture "quoted" '$evidence_fixture; | & < > [*] \ path`;

function seedLegacyRun(root: string): ExecutionRecord {
  const record = loadExecutionRecord(root);
  const legacyResult = record.results[LEGACY_TEST];
  if (legacyResult === undefined) {
    throw new Error(`Fixture execution omitted ${LEGACY_TEST}.`);
  }
  legacyResult.run_id = LITERAL_RUN_ID;
  return record;
}

describe("GPUI census execution recording", () => {
  it("rejects malformed commit IDs before Git starts and writes nothing on failed lookups", () => {
    withExecutionFixture(({ root, recordPath, commitWithoutLockfile, git }) => {
      const before = readFileSync(recordPath, "utf8");
      const malformedCommit = `${git("rev-parse", "HEAD")}; | & < >`;
      const record = (commit: string): ExecutionRecord =>
        recordSelectorResult(commit, "replacement-run", "passed", "", [], root);

      const invocations = captureGitArguments(root, () => {
        expect(() => record(malformedCommit)).toThrow(`Cannot read ${GPUI_LOCKFILE}`);
        expect(() => validatePinAncestry(malformedCommit, root)).toThrow(/unknown commit/);
        expect(() => record("--help")).toThrow(`Cannot read ${GPUI_LOCKFILE}`);
      });
      expect(invocations).toEqual([]);

      const unknownCommit = "0".repeat(40);
      expect(() => record(unknownCommit)).toThrow(
        `Cannot read ${GPUI_LOCKFILE} at ${unknownCommit}`,
      );
      expect(() => validatePinAncestry(unknownCommit, root)).toThrow(/unknown commit/);
      expect(() => record(commitWithoutLockfile)).toThrow(
        `Cannot read ${GPUI_LOCKFILE} at ${commitWithoutLockfile}`,
      );
      expect(readFileSync(recordPath, "utf8")).toBe(before);
      expect(git("status", "--porcelain", "--untracked-files=all")).toBe("");
    });
  });

  it("leaves the record and worktree intact when a named run has no matching history", () => {
    withExecutionFixture(({ root, recordPath, git }) => {
      writeFixtureRecord(recordPath, seedLegacyRun(root));
      const before = readFileSync(recordPath, "utf8");
      expect(() => recordExpectedTestExecution([RERUN_TEST], "new-named-run", root)).toThrow(
        `Cannot recover named execution identity for ${LEGACY_TEST} (${LITERAL_RUN_ID})`,
      );
      expect(readFileSync(recordPath, "utf8")).toBe(before);
      expect(git("status", "--porcelain", "--untracked-files=all")).toBe(
        ` M ${EXECUTION_RECORD_PATH}`,
      );
    });
  });

  it("looks up a quoted run ID as one literal Git argument and records both identities", () => {
    withExecutionFixture(({ root, recordPath, git }) => {
      const record = seedLegacyRun(root);
      const legacyCommit = record.source_commit;
      const legacyLock = record.lockfile_sha256;
      writeFixtureRecord(recordPath, record);
      git("add", "--", EXECUTION_RECORD_PATH);
      git("commit", "--quiet", "-m", "Record legacy named run");

      const newLock = "fixture lockfile v2\n";
      writeFileSync(path.join(root, GPUI_LOCKFILE), newLock);
      git("add", "--", GPUI_LOCKFILE);
      git("commit", "--quiet", "-m", "Update fixture lockfile");
      const newCommit = git("rev-parse", "HEAD");
      record.source_commit = newCommit;
      record.lockfile_sha256 = sha256Hex(newLock);
      writeFixtureRecord(recordPath, record);

      const invocations = captureGitArguments(root, () => {
        recordExpectedTestExecution([RERUN_TEST], "new-named-run", root);
      });
      expect(invocations).toContainEqual([
        "git",
        "log",
        "--all",
        "--format=%H",
        "-S",
        `"run_id": ${JSON.stringify(LITERAL_RUN_ID)}`,
        "--",
        EXECUTION_RECORD_PATH,
      ]);
      const persisted = loadExecutionRecord(root);
      expect(persisted.results[LEGACY_TEST]).toMatchObject({
        run_id: LITERAL_RUN_ID,
        command: `${NATIVE_SELECTOR} ${LEGACY_TEST} -- --exact`,
        source_commit: legacyCommit,
        lockfile_sha256: legacyLock,
      });
      expect(persisted.results[RERUN_TEST]).toMatchObject({
        run_id: "new-named-run",
        command: `${NATIVE_SELECTOR} ${RERUN_TEST} -- --exact`,
        source_commit: newCommit,
        lockfile_sha256: sha256Hex(newLock),
      });
      expect(persisted.run_id).toBe(record.run_id);
      expect(git("status", "--porcelain", "--untracked-files=all")).toBe(
        ` M ${EXECUTION_RECORD_PATH}`,
      );
    });
  });
});
