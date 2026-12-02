import fs from "node:fs";
import path from "node:path";
import { ROSTER_NATIVE_DEFERRED_NAMES } from "../component-denominator";
import { deriveNucleusReceiptRows } from "../nucleus-parity-receipts";
import {
  deriveLiveRoster,
  parseReactPublicExports,
  parseSveltePublicExports,
  reactExportBarrel,
  resolveSourceFile,
  svelteExportBarrel,
  toSlug,
} from "./component-roster";
import type { LiveComponent } from "./component-roster";
import { cell } from "./ledger-schema";
import type { ComponentRow } from "./ledger-schema";
import { pathRef } from "./markdown";
import { EXPECTED_MOUNTED_BEHAVIOUR_TESTS, HEADLESS_TEST_FILE } from "./mounted-tests";
import { NUCLEUS_MANIFEST_PATH, NUCLEUS_RECEIPT_SCHEMA } from "./nucleus-schema";
import type { NucleusReceiptRow } from "./nucleus-schema";
import { exists, read, ROOT } from "./repository";

const RUST_SPEC_OVERRIDES = new Map<string, string>([
  ["Callout", "CallOutSpec"],
  ["StatusBar", "ShellStatusBarSpec"],
  ["TimeInput", "TimeInputSpec"],
]);

const RENDER_MODULE_OVERRIDES = new Map<string, string>([
  ["Box", "bx"],
  ["StatusBar", "shell_status_bar"],
  ["TimeInput", "time_input"],
  ["UiPresentationProvider", "context"],
  ["MotionPolicyProvider", "context"],
]);

const AUDIO_RENDER_COMPONENTS = new Set([
  "AudioMeter",
  "AudioSwitch",
  "DragNumberField",
  "EnvelopeEditor",
  "Fader",
  "GainReductionMeter",
  "Keyboard",
  "Knob",
  "ModMatrixGrid",
  "ValueReadout",
  "WaveformDisplay",
  "XYPad",
]);

function walkFiles(root: string, relativeDirectory: string): Array<string> {
  const directory = path.join(root, relativeDirectory);
  if (!fs.existsSync(directory)) {
    return [];
  }

  return fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const relativePath = path.join(relativeDirectory, entry.name);
      return entry.isDirectory() ? walkFiles(root, relativePath) : [relativePath];
    })
    .sort();
}

function toPosix(relativePath: string): string {
  return relativePath.split(path.sep).join("/");
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

function toSnake(name: string): string {
  return toSlug(name).replaceAll("-", "_");
}

function findFocusedTest(root: string, runtime: "svelte" | "react", name: string): string {
  const directory =
    runtime === "svelte" ? "packages/svelte/components/test" : "packages/react/components/test";
  const files = walkFiles(root, directory).filter((file) => /\.(ts|tsx|svelte)$/.test(file));
  const escapedName = escapeRegExp(name);
  const directPattern =
    runtime === "svelte"
      ? new RegExp(`from\\s+["']\\.\\./src/${escapedName}\\.svelte["']`)
      : new RegExp(`from\\s+["']\\.\\./src/${escapedName}["']`);
  const barrelPattern = new RegExp(`from\\s+["']\\.\\./src(?:/index)?["']`);
  const componentPattern = new RegExp(`\\b${escapedName}\\b`);
  const matches = files.filter((file) => {
    const source = read(root, file);
    return (
      directPattern.test(source) ||
      (runtime === "react" && barrelPattern.test(source) && componentPattern.test(source))
    );
  });

  if (matches.length === 0) {
    throw new Error(`No focused ${runtime} test import found for ${name}.`);
  }

  matches.sort((left, right) => {
    const leftName = path.basename(left);
    const rightName = path.basename(right);
    const leftDirect = leftName.startsWith(name) ? 0 : 1;
    const rightDirect = rightName.startsWith(name) ? 0 : 1;
    return leftDirect - rightDirect || left.localeCompare(right);
  });
  const first = matches[0];
  if (first === undefined) {
    throw new Error(`No test file found for ${name}.`);
  }
  return toPosix(first);
}

function findRustSpec(root: string, name: string): string {
  const specName = RUST_SPEC_OVERRIDES.get(name) ?? `${name}Spec`;
  const files = walkFiles(root, "packages/contracts/components/src").filter((file) =>
    file.endsWith(".rs"),
  );
  const pattern = new RegExp(`\\bpub\\s+struct\\s+${escapeRegExp(specName)}\\b`);
  const match = files.find((file) => pattern.test(read(root, file)));

  if (match === undefined) {
    throw new Error(`No Rust spec found for ${name} (${specName}).`);
  }
  return toPosix(match);
}

function findRenderModule(root: string, name: string): string {
  const module =
    RENDER_MODULE_OVERRIDES.get(name) ??
    (AUDIO_RENDER_COMPONENTS.has(name) ? "audio" : toSnake(name));
  const relativePath = `packages/render/src/${module}.rs`;

  if (!exists(root, relativePath)) {
    throw new Error(`No poodle-render module found for ${name} (${relativePath}).`);
  }
  return relativePath;
}

function parseVisualSkipped(root: string): Set<string> {
  const source = read(root, "test/visual/config.ts");
  const start = source.indexOf("export const SKIPPED");
  const end = source.indexOf("};", start);
  if (start < 0 || end < 0) {
    throw new Error("Could not locate the visual skip list.");
  }
  return new Set(
    [...source.slice(start, end).matchAll(/^\s*"([^"]+)":/gm)].flatMap((match) =>
      match[1] !== undefined ? [match[1]] : [],
    ),
  );
}

function expectedComponentRow(
  root: string,
  component: LiveComponent,
  visualSkipped: Set<string>,
  portableCount: number,
  nucleusRows: Map<string, NucleusReceiptRow>,
): ComponentRow {
  const { name, slug, portable } = component;
  const contractPath = `docs/contracts/components/${slug}.md`;
  const svelteIndexPath = svelteExportBarrel(root, name);
  const svelteSourcePath = `packages/svelte/components/src/${name}.svelte`;
  const svelteRegistryPath = "packages/svelte/preview/src/specimens/registry.ts";
  const reactIndexPath = reactExportBarrel(root, name);
  const reactRegistryPath = "packages/react/preview/src/gallery/specimen-map.ts";
  const gpuiRegistryPath = "packages/gpui/preview/src/specimens/mod.rs";
  const nativeProofPath = "packages/gpui/native-accessibility-proof.json";
  const visualInventoryPath = "test/visual/fixtures/button-visual-inventory.json";
  const visualSummaryPath = "docs/evidence/visual/g15-047-button-comparison/summary.json";
  const visualRunPath = "test/visual/run.ts";

  if (!exists(root, contractPath)) {
    throw new Error(`Missing contract for ${name}: ${contractPath}.`);
  }
  if (!exists(root, svelteSourcePath)) {
    throw new Error(`Missing Svelte implementation for ${name}.`);
  }

  const svelteTestPath = findFocusedTest(root, "svelte", name);
  const reactExports = parseReactPublicExports(root);
  const reactSource = reactExports.get(name);
  if (reactSource === undefined) {
    throw new Error(`React export missing for ${name}.`);
  }
  const reactSourcePath = resolveSourceFile(root, "packages/react/components/src", reactSource);
  if (reactSourcePath === undefined) {
    throw new Error(`React implementation missing for ${name}: ${reactSource}.`);
  }
  const reactTestPath = findFocusedTest(root, "react", name);

  const base: ComponentRow = {
    Component: name,
    Contract: cell("present", `${pathRef(contractPath)}`),
    "Svelte surface": cell(
      "focused",
      `implementation ${pathRef(svelteSourcePath)}; export ${pathRef(svelteIndexPath, name)}; specimen ${pathRef(svelteRegistryPath, slug)}; focused test ${pathRef(svelteTestPath)}`,
    ),
    "React surface": cell(
      "focused",
      `implementation ${pathRef(`packages/react/components/src/${reactSourcePath}`)}; export ${pathRef(reactIndexPath, name)}; specimen ${pathRef(reactRegistryPath, slug)}; focused test ${pathRef(reactTestPath)}`,
    ),
    "Shared Rust surface": "",
    "GPUI construction": "",
    "GPUI mounted behaviour": "",
    "Web accessibility": cell(
      "focused",
      `Svelte axe case ${pathRef("test/a11y/component-a11y.test.ts", `${name} has no axe violations`)}`,
    ),
    "GPUI accessibility": "",
    "Web visual": "",
    "GPUI visual": "",
    "Known deltas": "",
  };

  const contractSource = read(root, contractPath);
  const deltaHeading = contractSource.match(
    /^#{2,4}\s+(?:\d+(?:[a-z])?\.\s+)?(Known Deltas|Known Differences)\s*$/m,
  );
  base["Known deltas"] =
    deltaHeading === null
      ? cell("not-applicable", `no runtime delta section in ${pathRef(contractPath)}`)
      : cell(
          "present",
          `${pathRef(contractPath, deltaHeading[1])}; status and runtime reason are contract-owned`,
        );

  if (!portable) {
    if (ROSTER_NATIVE_DEFERRED_NAMES.includes(name)) {
      const reason = `native implementation of ${name} is deferred to its follow-up task`;
      base["Shared Rust surface"] = cell(
        "deferred",
        `${reason}; no Rust spec or renderer is claimed in this task`,
      );
      base["GPUI construction"] = cell(
        "deferred",
        `${reason}; ${name} is outside the ${portableCount}-route native probe`,
      );
      base["GPUI mounted behaviour"] = cell(
        "deferred",
        `${reason}; no GPUI mounted target is claimed`,
      );
      base["GPUI accessibility"] = cell(
        "deferred",
        `${reason}; no GPUI accessibility target is claimed`,
      );
      base["GPUI visual"] = cell("deferred", `${reason}; no GPUI pixel target is claimed`);
    } else {
      base["Shared Rust surface"] = cell(
        "not-applicable",
        `${pathRef(contractPath, "MeterSurface")}; web-only by the fixed native boundary`,
      );
      base["GPUI construction"] = cell(
        "not-applicable",
        `MeterSurface is excluded from the ${portableCount}-route native probe`,
      );
      base["GPUI mounted behaviour"] = cell(
        "not-applicable",
        `MeterSurface is web-only and has no GPUI mounted target`,
      );
      base["GPUI accessibility"] = cell(
        "not-applicable",
        `MeterSurface is web-only and has no GPUI accessibility target`,
      );
      base["GPUI visual"] = cell(
        "not-applicable",
        `MeterSurface is web-only and has no GPUI pixel target`,
      );
    }
  } else {
    const specPath = findRustSpec(root, name);
    const renderPath = findRenderModule(root, name);
    const gpuiSource = read(root, gpuiRegistryPath);
    const sharedSpecimensPath = "packages/specimens/src/lib.rs";
    const sharedSpecimensSource = read(root, sharedSpecimensPath);
    const routePattern = new RegExp(`"${escapeRegExp(slug)}"\\s*=>`);
    const sharedSlugPattern = new RegExp(`=>\\s*"${escapeRegExp(slug)}"`);
    const routePath = routePattern.test(gpuiSource)
      ? gpuiRegistryPath
      : gpuiSource.includes("Specimen::from_slug") && sharedSlugPattern.test(sharedSpecimensSource)
        ? sharedSpecimensPath
        : null;
    if (routePath === null) {
      throw new Error(`GPUI specimen route missing for ${name}: ${slug}.`);
    }

    base["Shared Rust surface"] = cell(
      "present",
      `spec ${pathRef(specPath, RUST_SPEC_OVERRIDES.get(name) ?? `${name}Spec`)}; renderer ${pathRef(renderPath)}`,
    );
    base["GPUI construction"] = cell(
      "focused",
      `route ${pathRef(routePath, slug)}; ${pathRef("packages/gpui/preview/src/specimen_probe.rs")} via effigy probe:gpui-specimens (${portableCount}/${portableCount} routes)`,
    );

    const nucleus = nucleusRows.get(name);
    if (nucleus?.receipt !== undefined && nucleus.receiptPath !== undefined) {
      base["GPUI mounted behaviour"] = cell(
        "mounted",
        `validated ${pathRef(nucleus.receiptPath, "proof_level")}; ${pathRef(nucleus.receiptPath, "production_path_observation")}; receipt schema ${NUCLEUS_RECEIPT_SCHEMA}`,
      );
    } else if (nucleus !== undefined) {
      const expected =
        nucleus.entry.expected_test === null ? "no named test yet" : nucleus.entry.expected_test;
      base["GPUI mounted behaviour"] = cell(
        "missing",
        `expected ${pathRef(NUCLEUS_MANIFEST_PATH, nucleus.entry.scenario_id)} via ${nucleus.entry.expected_selector} (${expected}); no validated M1 receipt`,
      );
    } else {
      const expectedMountedMap: ReadonlyMap<string, string | Array<string>> = new Map(
        Object.entries(EXPECTED_MOUNTED_BEHAVIOUR_TESTS),
      );
      const mountedTests = expectedMountedMap.get(name);
      base["GPUI mounted behaviour"] =
        mountedTests === undefined
          ? cell("missing", `no validated M1 receipt; expected map has no entry for ${name}`)
          : cell(
              "missing",
              `expected-only ${(Array.isArray(mountedTests) ? mountedTests : [mountedTests])
                .map((testName) => pathRef(HEADLESS_TEST_FILE, testName))
                .join("; ")}; no validated execution receipt`,
            );
    }
    base["GPUI accessibility"] =
      nucleus?.a1Receipt !== undefined && nucleus.a1ReceiptPath !== undefined
        ? cell(
            "mounted",
            `validated ${pathRef(nucleus.a1ReceiptPath, "proof_level")}; ${pathRef(nucleus.a1ReceiptPath, "accessibility")}; paired GPUI node-tree and Svelte DOM snapshots ${pathRef(nucleus.a1Receipt.accessibility?.gpui_snapshot_path ?? "", "nodes")} and ${pathRef(nucleus.a1Receipt.accessibility?.svelte_snapshot_path ?? "", "nodes")} for ${pathRef(nucleus.a1Receipt.accessibility?.scenario_path ?? "", "actions")}; not broad native assistive-technology proof (A2)`,
          )
        : cell(
            "manual",
            `${pathRef(nativeProofPath, "currentPosture")}; spec and bounded mounted evidence are not broad native assistive-technology proof`,
          );
    if (nucleus?.v1Receipt !== undefined && nucleus.v1ReceiptPath !== undefined) {
      const visual = nucleus.v1Receipt;
      const okPairs = visual.pairs.filter((pair) => pair.ok).length;
      const retainedButton =
        name === "Button"
          ? `; retained ${pathRef(visualInventoryPath)} and ${pathRef(visualSummaryPath)} (18 Button fixtures; GPUI capture operator-approved, non-activating, and windowed)`
          : "";
      base["GPUI visual"] = cell(
        "compared",
        `validated ${pathRef(nucleus.v1ReceiptPath, "proof_level")}; Lab run ${visual.lab_bundle.run_id} ${visual.pairs.length} pair verdicts (${okPairs} ok) in ${pathRef(`${visual.lab_bundle.dir}/summary.json`, "runId")}; ${visual.finding_count} findings retained as open evidence${retainedButton}`,
      );
    } else if (name === "Button") {
      base["GPUI visual"] = cell(
        "compared",
        `${pathRef(visualInventoryPath)} and ${pathRef(visualSummaryPath)}; 18 Button fixtures across Svelte, React, and GPUI; GPUI capture is operator-approved, non-activating, and windowed`,
      );
    } else {
      base["GPUI visual"] = cell(
        "missing",
        `Button-only comparison boundary; no GPUI comparison fixture for ${name} in ${pathRef(visualInventoryPath)}`,
      );
    }
  }

  base["Web visual"] =
    name === "Button"
      ? cell(
          "compared",
          `${pathRef(visualInventoryPath)} and ${pathRef(visualSummaryPath)}; Svelte↔React exact comparison for the accepted 18-case Button inventory`,
        )
      : visualSkipped.has(slug)
        ? cell(
            "manual",
            `${pathRef("test/visual/config.ts")}; SKIPPED includes ${slug}; no deterministic Svelte↔React sweep claim`,
          )
        : cell(
            "focused",
            `effigy test:visual-sweep via ${pathRef(visualRunPath)}; Svelte↔React route sweep for ${slug}; final visual acceptance remains manual`,
          );

  base["Web accessibility"] =
    name === "MeterSurface"
      ? cell(
          "focused",
          `Svelte axe case ${pathRef("test/a11y/component-a11y.test.ts", `${name} has no axe violations`)}`,
        )
      : base["Web accessibility"];

  return base;
}

export function deriveRows(
  root = ROOT,
  nucleusRows = deriveNucleusReceiptRows(root),
): Array<ComponentRow> {
  const roster = deriveLiveRoster(root);
  const svelteExports = parseSveltePublicExports(root);
  const svelteRegistry = read(root, "packages/svelte/preview/src/specimens/registry.ts");
  const reactRegistry = read(root, "packages/react/preview/src/gallery/specimen-map.ts");
  const visualSkipped = parseVisualSkipped(root);

  for (const component of roster) {
    if (!svelteExports.has(component.name)) {
      throw new Error(`Svelte export disappeared for ${component.name}.`);
    }
    const slugPattern = new RegExp(`["']?${escapeRegExp(component.slug)}["']?\\s*:`);
    if (!slugPattern.test(svelteRegistry)) {
      throw new Error(`Svelte specimen route missing for ${component.name}.`);
    }
    if (!slugPattern.test(reactRegistry)) {
      throw new Error(`React specimen route missing for ${component.name}.`);
    }
  }

  const portableCount = roster.filter((component) => component.portable).length;
  const nucleusByName = new Map(nucleusRows.map((row) => [row.entry.name, row]));
  return roster.map((component) =>
    expectedComponentRow(root, component, visualSkipped, portableCount, nucleusByName),
  );
}
