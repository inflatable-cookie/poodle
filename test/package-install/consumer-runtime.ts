import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";

import { parseObject } from "../fixtures/json";
import { run, runCapture, runResult } from "./command";
import { declaredPackageNames, lockedTransitiveOverrides } from "./consumer-lock";
import { proveDeclarationSurface, provePackedComponentTypes } from "./consumer-types";
import type { PackedPackage } from "./pack-repeatability";
import { FROZEN_COMPONENT_COUNT } from "./roster";
import type { WebPackageRoster } from "./roster";

function importProofTest(roster: WebPackageRoster, coreSubpaths: Array<string>): string {
  const frameworkProof = (
    framework: "svelte" | "react",
    rootIdentifier: "svelteRoot" | "reactRoot",
  ) => {
    const frameworkRoster = roster[framework];
    return `
  it("imports the exact frozen ${framework} component roster from the packed root", () => {
    const expectedComponents = ${JSON.stringify(frameworkRoster.componentNames)};
    const expectedRootExports = ${JSON.stringify(frameworkRoster.rootRuntimeNames)};
    const nonComponentRootExports = new Set(${JSON.stringify(frameworkRoster.nonComponentRootNames)});
    const actualRootExports = Object.keys(${rootIdentifier}).sort();
    const missingComponents = expectedComponents.filter((name) => !(name in ${rootIdentifier}));
    const actualComponents = actualRootExports.filter((name) => !nonComponentRootExports.has(name));
    const extraComponents = actualComponents.filter((name) => !expectedComponents.includes(name));
    const missingRootExports = expectedRootExports.filter((name) => !actualRootExports.includes(name));
    const extraRootExports = actualRootExports.filter((name) => !expectedRootExports.includes(name));

    expect(expectedComponents).toHaveLength(${FROZEN_COMPONENT_COUNT});
    expect({ missingComponents, extraComponents }).toEqual({
      missingComponents: [],
      extraComponents: [],
    });
    expect({ missingRootExports, extraRootExports }).toEqual({
      missingRootExports: [],
      extraRootExports: [],
    });
  });`;
  };

  const publicImportSpecifiers = [
    ...coreSubpaths.map((subpath) =>
      subpath ? `@inflatable-cookie/poodle-core/${subpath}` : "@inflatable-cookie/poodle-core",
    ),
    "@inflatable-cookie/poodle-svelte/types",
  ];
  const coreImportChecks = publicImportSpecifiers
    .map((specifier) => {
      return `    [${JSON.stringify(specifier)}, () => import(${JSON.stringify(specifier)})],`;
    })
    .join("\n");

  return `import { describe, expect, it } from "vitest";
import * as svelteRoot from "@inflatable-cookie/poodle-svelte";
import * as reactRoot from "@inflatable-cookie/poodle-react";

  describe("packed public root reachability", () => {${frameworkProof("svelte", "svelteRoot")}${frameworkProof("react", "reactRoot")}

  it("resolves every declared exact core public subpath from the packed root", async () => {
    const checks = [
${coreImportChecks}
    ] as const;
    const failures: string[] = [];
    for (const [specifier, load] of checks) {
      try {
        await load();
      } catch (error) {
        failures.push(specifier + ": " + String(error));
      }
    }
    expect(failures).toEqual([]);
  });
});
`;
}

function assertInstalledRootOutsideSource(
  installedRoot: string,
  sourceRoot: string,
  packageName: string,
): void {
  if (installedRoot === sourceRoot || installedRoot.startsWith(`${sourceRoot}/`)) {
    throw new Error(`${packageName} resolved to sibling source: ${installedRoot}`);
  }
}

async function installConsumer({
  repoRoot,
  consumerRoot,
  roster,
  packedPackages,
  tarballDependencies,
}: {
  repoRoot: string;
  consumerRoot: string;
  roster: WebPackageRoster;
  packedPackages: ReadonlyArray<PackedPackage>;
  tarballDependencies: Record<string, string>;
}) {
  const consumerDependencies = {
    ...tarballDependencies,
    react: "18.0.0",
    "react-dom": "18.0.0",
    svelte: "5.56.8",
    marked: "^18.0.9",
    // g18.012: the consumer chooses its own grammar packages. Exactly one is
    // installed here; the EditorLanguageRegistry fixture proves unselected
    // grammars stay absent from this isolated install graph.
    "@codemirror/lang-json": "6.0.2",
  };
  const consumerDevDependencies = {
    "@sveltejs/vite-plugin-svelte": "6.2.1",
    "@testing-library/react": "16.3.0",
    "@testing-library/svelte": "5.4.2",
    "@types/react": "18.3.18",
    "@types/react-dom": "18.3.5",
    "happy-dom": "20.11.1",
    typescript: "7.0.2",
    vite: "7.3.1",
    vitest: "4.1.10",
  };
  const consumerManifest = {
    name: "@inflatable-cookie/poodle-packed-install-proof",
    private: true,
    type: "module",
    dependencies: consumerDependencies,
    overrides: {
      ...lockedTransitiveOverrides({
        lockText: readFileSync(join(repoRoot, "bun.lock"), "utf8"),
        declaredNames: declaredPackageNames(consumerDependencies, consumerDevDependencies),
      }),
      ...tarballDependencies,
    },
    devDependencies: consumerDevDependencies,
  };
  await Bun.write(
    join(consumerRoot, "package.json"),
    `${JSON.stringify(consumerManifest, null, 2)}\n`,
  );
  cpSync(join(import.meta.dir, "fixture"), consumerRoot, { recursive: true });

  const coreManifest = packedPackages.find(
    ({ name }) => name === "@inflatable-cookie/poodle-core",
  )?.manifest;
  if (!coreManifest || !coreManifest.exports || typeof coreManifest.exports !== "object") {
    throw new Error("Core package manifest must declare its public exports");
  }
  const coreSubpaths = Object.keys(coreManifest.exports)
    .filter((subpath) => subpath !== "./styles/*" && subpath !== "./icons/*")
    .map((subpath) => (subpath === "." ? "" : subpath.replace(/^\.\//, "")));
  await Bun.write(
    join(consumerRoot, "PackedRosterReachability.test.ts"),
    importProofTest(roster, coreSubpaths),
  );

  await run(["bun", "install", "--ignore-scripts"], consumerRoot);
  for (const packageEntry of packedPackages) {
    const installedManifestPath = join(
      consumerRoot,
      "node_modules",
      ...packageEntry.name.split("/"),
      "package.json",
    );
    const installedRoot = realpathSync(resolve(installedManifestPath, ".."));
    const sourceRoot = realpathSync(join(repoRoot, packageEntry.directory));
    assertInstalledRootOutsideSource(installedRoot, sourceRoot, packageEntry.name);
    const installedManifest = readFileSync(installedManifestPath, "utf8");
    if (installedManifest.includes("workspace:")) {
      throw new Error(`${packageEntry.name} retained a workspace dependency in its tarball`);
    }
    for (const requiredFile of packageEntry.requiredFiles) {
      if (!existsSync(join(installedRoot, requiredFile))) {
        throw new Error(`${packageEntry.name} omitted required package file ${requiredFile}`);
      }
    }
  }
  return coreSubpaths;
}

async function proveServerResolution(consumerRoot: string) {
  const cssLoader = join(consumerRoot, "css-load.mjs");
  await Bun.write(
    cssLoader,
    `export async function load(url, context, nextLoad) {
  if (url.endsWith(".css") || url.includes(".css?")) {
    return { format: "module", shortCircuit: true, source: "export default {};\\n" };
  }
  return nextLoad(url, context);
}
`,
  );
  const cssRegister = join(consumerRoot, "css-register.mjs");
  await Bun.write(
    cssRegister,
    `import { register } from "node:module";
register(new URL("./css-load.mjs", import.meta.url));
`,
  );

  const ssrProbe = join(consumerRoot, "installed-ssr-probe.mjs");
  await Bun.write(
    ssrProbe,
    `import { render as renderSvelte } from "svelte/server";
import { renderToString } from "react-dom/server";
import React from "react";
import { Button as SvelteButton, Select as SvelteSelect } from "@inflatable-cookie/poodle-svelte";
import SvelteButtonDirect from "@inflatable-cookie/poodle-svelte/Button.svelte";
import SvelteSelectDirect from "@inflatable-cookie/poodle-svelte/Select.svelte";
import { AgentMessage, AgentPlan, AgentPlanRecord, AgentTranscript, MarkdownEditor, MarkdownRenderer } from "@inflatable-cookie/poodle-svelte/markdown";
import { Button as ReactButton, Select as ReactSelect } from "@inflatable-cookie/poodle-react";
import { Button as ReactButtonDirect } from "@inflatable-cookie/poodle-react/Button";
import { Select as ReactSelectDirect } from "@inflatable-cookie/poodle-react/Select";
import { AgentMessage as ReactMessage, AgentPlan as ReactPlan, AgentPlanRecord as ReactRecord, AgentTranscript as ReactTranscript, MarkdownEditor as ReactEditor, MarkdownRenderer as ReactMarkdownRenderer } from "@inflatable-cookie/poodle-react/markdown";

const svelteRendered = [
  renderSvelte(SvelteButton), renderSvelte(SvelteSelect, { props: { options: [] } }),
  renderSvelte(SvelteButtonDirect), renderSvelte(SvelteSelectDirect, { props: { options: [] } }),
  renderSvelte(AgentMessage, { props: { markdown: "ssr" } }), renderSvelte(AgentPlan, { props: { plan: "ssr" } }),
  renderSvelte(AgentPlanRecord, { props: { plan: "ssr", status: "accepted" } }), renderSvelte(AgentTranscript, { props: { items: [] } }),
  renderSvelte(MarkdownEditor),
  renderSvelte(MarkdownRenderer, { props: { value: "# ssr" } }),
];
const reactRendered = [
  renderToString(React.createElement(ReactButton)), renderToString(React.createElement(ReactSelect, { options: [] })),
  renderToString(React.createElement(ReactButtonDirect)), renderToString(React.createElement(ReactSelectDirect, { options: [] })),
  renderToString(React.createElement(ReactMessage, { markdown: "ssr" })), renderToString(React.createElement(ReactPlan, { plan: "ssr" })),
  renderToString(React.createElement(ReactRecord, { plan: "ssr", status: "accepted" })), renderToString(React.createElement(ReactTranscript, { items: [] })),
  renderToString(React.createElement(ReactEditor)),
  renderToString(React.createElement(ReactMarkdownRenderer, { value: "# ssr" })),
];
if (svelteRendered.some((entry) => !entry.body) || reactRendered.some((entry) => entry.length === 0)) {
  throw new Error("installed SSR probe produced an empty render");
}
process.stdout.write(JSON.stringify({ svelte: svelteRendered.length, react: reactRendered.length }));
`,
  );
  await run(["node", ssrProbe], consumerRoot, {
    NODE_OPTIONS: [globalThis.process.env.NODE_OPTIONS, `--import ${cssRegister}`]
      .filter(Boolean)
      .join(" "),
  });
  await run(["node", "--conditions=development", "dev-ssr-probe.mjs"], consumerRoot, {
    NODE_OPTIONS: [globalThis.process.env.NODE_OPTIONS, `--import ${cssRegister}`]
      .filter(Boolean)
      .join(" "),
  });

  const defaultResolutionProbe = join(consumerRoot, "default-resolution-probe.mjs");
  await Bun.write(
    defaultResolutionProbe,
    `const resolved = [
  import.meta.resolve("@inflatable-cookie/poodle-svelte"),
  import.meta.resolve("@inflatable-cookie/poodle-svelte/Button.svelte"),
  import.meta.resolve("@inflatable-cookie/poodle-react"),
  import.meta.resolve("@inflatable-cookie/poodle-react/Button"),
];
if (resolved.some((entry) => entry.includes("client") || entry.includes("src/"))) {
  throw new Error("default/worker-like resolution selected a client or source path");
}
process.stdout.write(JSON.stringify(resolved));
`,
  );
  await runCapture(["node", defaultResolutionProbe], consumerRoot);

  const clientSsrNegative = join(consumerRoot, "client-ssr-negative.mjs");
  await Bun.write(
    clientSsrNegative,
    `import { render } from "svelte/server";
import { Button } from "@inflatable-cookie/poodle-svelte";
try {
  render(Button, { props: {} }).body;
  throw new Error("client artifact rendered through svelte/server");
} catch (error) {
  if (String(error).includes("client artifact rendered")) throw error;
  process.stdout.write("expected client/server rejection: " + String(error));
}
`,
  );
  const clientSsrResult = await runResult(
    ["node", "--conditions=browser", clientSsrNegative],
    consumerRoot,
    { NODE_OPTIONS: `--import ${cssRegister}` },
  );
  if (
    clientSsrResult.exitCode !== 0 ||
    !clientSsrResult.stdout.includes("expected client/server rejection")
  ) {
    throw new Error(
      `direct client SSR rejection was not observed:\n${clientSsrResult.stdout}${clientSsrResult.stderr}`,
    );
  }
  return { cssRegister, clientSsrRejection: clientSsrResult.stdout.trim() };
}

function portable(repoRoot: string, value: string): string {
  return value.replaceAll(repoRoot, "<clean-checkout>").trim();
}

async function proveBelowFloor({
  repoRoot,
  runRoot,
  cssRegister,
  tarballDependencies,
}: {
  repoRoot: string;
  runRoot: string;
  cssRegister: string;
  tarballDependencies: Record<string, string>;
}) {
  // Svelte 5.38.6 lacks the runtime export that the 5.56.8 compiled client calls.
  const BELOW_FLOOR_RUNTIME_SIGNATURE = "$.delegated is not a function";
  const belowFloorRoot = join(runRoot, "below-floor");
  mkdirSync(belowFloorRoot);
  await Bun.write(
    join(belowFloorRoot, "package.json"),
    `${JSON.stringify(
      {
        name: "poodle-below-floor-negative",
        private: true,
        type: "module",
        dependencies: {
          "@inflatable-cookie/poodle-core": tarballDependencies["@inflatable-cookie/poodle-core"],
          "@inflatable-cookie/poodle-svelte":
            tarballDependencies["@inflatable-cookie/poodle-svelte"],
          marked: "^18.0.9",
          svelte: "5.38.6",
          "happy-dom": "20.11.1",
        },
        overrides: {
          "@inflatable-cookie/poodle-core": tarballDependencies["@inflatable-cookie/poodle-core"],
        },
      },
      null,
      2,
    )}\n`,
  );
  const belowFloorInstall = await runResult(["bun", "install", "--ignore-scripts"], belowFloorRoot);
  if (belowFloorInstall.exitCode !== 0) {
    throw new Error(
      `below-floor consumer did not install, so no runtime floor was tested:\n${portable(
        repoRoot,
        `${belowFloorInstall.stdout}${belowFloorInstall.stderr}`,
      )}`,
    );
  }
  // Bun's peer solver prefers the package's declared floor. Re-pin the
  // disposable consumer after installation so this negative really runs the
  // named below-floor runtime rather than a peer-compatible substitution.
  await run(["bun", "add", "--exact", "--no-save", "svelte@5.38.6"], belowFloorRoot);
  const installedSvelteVersion = parseObject(
    readFileSync(join(belowFloorRoot, "node_modules/svelte/package.json"), "utf8"),
    "below-floor Svelte manifest",
  );
  if (installedSvelteVersion.version !== "5.38.6") {
    throw new Error(
      `below-floor consumer resolved Svelte ${installedSvelteVersion.version ?? "missing"}`,
    );
  }
  // The probe exits 0 only when Svelte 5.38.6 runs the 5.56.8 compiled client.
  // It exits 1 with the runtime error otherwise, and the harness accepts only
  // the known missing-runtime-export signature as the floor failure.
  const belowFloorProbe = join(belowFloorRoot, "probe.mjs");
  await Bun.write(
    belowFloorProbe,
    `import { Window } from "happy-dom";
const window = new Window();
Object.assign(globalThis, { window, document: window.document });
Object.defineProperty(globalThis, "navigator", { configurable: true, value: window.navigator });
Object.defineProperty(globalThis, "getComputedStyle", { configurable: true, value: window.getComputedStyle.bind(window) });
for (const name of ["Element", "HTMLElement", "SVGElement", "Node", "Text", "Comment", "Document", "DocumentFragment", "HTMLInputElement", "HTMLButtonElement", "HTMLSelectElement", "HTMLDivElement", "HTMLTextAreaElement", "Event", "CustomEvent", "KeyboardEvent", "FocusEvent", "PointerEvent", "DOMRect", "MutationObserver", "ResizeObserver"]) {
  Object.defineProperty(globalThis, name, { configurable: true, value: window[name] });
}
try {
  const { mount } = await import("svelte");
  const { default: Select } = await import("@inflatable-cookie/poodle-svelte/Select.svelte");
  mount(Select, { target: document.body, props: { native: false, options: [] } });
  document.querySelector("button")?.dispatchEvent(new Event("click", { bubbles: true }));
  process.stdout.write("below-floor client executed\\n");
} catch (error) {
  process.stderr.write(String(error));
  process.exitCode = 1;
}
`,
  );
  const belowFloorProbeResult = await runResult(
    ["node", "--conditions=browser", belowFloorProbe],
    belowFloorRoot,
    {
      NODE_OPTIONS: `--import ${cssRegister}`,
    },
  );
  const belowFloorOutput = portable(
    repoRoot,
    `${belowFloorProbeResult.stdout}${belowFloorProbeResult.stderr}`,
  );
  if (belowFloorProbeResult.exitCode === 0) {
    throw new Error(
      `Svelte below-floor negative did not fail: 5.38.6 executed the 5.56.8 compiled client:\n${belowFloorOutput}`,
    );
  }
  if (!belowFloorOutput.includes(BELOW_FLOOR_RUNTIME_SIGNATURE)) {
    throw new Error(
      `Svelte below-floor negative failed for an unexpected reason:\n${belowFloorOutput}`,
    );
  }
  return belowFloorOutput;
}

async function proveMissingMarked({
  repoRoot,
  runRoot,
  tarballDependencies,
}: {
  repoRoot: string;
  runRoot: string;
  tarballDependencies: Record<string, string>;
}) {
  const missingMarkedRoot = join(runRoot, "missing-marked");
  mkdirSync(missingMarkedRoot);
  await Bun.write(
    join(missingMarkedRoot, "package.json"),
    `${JSON.stringify(
      {
        name: "poodle-missing-marked-negative",
        private: true,
        type: "module",
        dependencies: {
          "@inflatable-cookie/poodle-core": tarballDependencies["@inflatable-cookie/poodle-core"],
          "@inflatable-cookie/poodle-svelte":
            tarballDependencies["@inflatable-cookie/poodle-svelte"],
          svelte: "5.56.8",
        },
        overrides: {
          "@inflatable-cookie/poodle-core": tarballDependencies["@inflatable-cookie/poodle-core"],
        },
      },
      null,
      2,
    )}\n`,
  );
  await run(["bun", "install", "--ignore-scripts"], missingMarkedRoot);
  const missingMarkedProbe = await runResult(
    [
      "node",
      "--input-type=module",
      "-e",
      'await import("@inflatable-cookie/poodle-svelte/markdown")',
    ],
    missingMarkedRoot,
  );
  const missingMarkedFailure = portable(
    repoRoot,
    `${missingMarkedProbe.stdout}${missingMarkedProbe.stderr}`,
  );
  if (missingMarkedProbe.exitCode === 0 || !/marked/i.test(missingMarkedFailure)) {
    throw new Error(`missing marked did not fail clearly:\n${missingMarkedFailure}`);
  }
  return missingMarkedFailure;
}

export async function proveConsumerRuntime({
  repoRoot,
  runRoot,
  roster,
  packedPackages,
}: {
  repoRoot: string;
  runRoot: string;
  roster: WebPackageRoster;
  packedPackages: ReadonlyArray<PackedPackage>;
}) {
  const consumerRoot = join(runRoot, "consumer");
  mkdirSync(consumerRoot);
  const tarballDependencies = Object.fromEntries(
    packedPackages.map((packedPackage) => [
      packedPackage.name,
      `file:${packedPackage.archivePath}`,
    ]),
  );

  const coreSubpaths = await installConsumer({
    repoRoot,
    consumerRoot,
    roster,
    packedPackages,
    tarballDependencies,
  });
  const { cssRegister, clientSsrRejection } = await proveServerResolution(consumerRoot);
  const belowFloorFailure = await proveBelowFloor({
    repoRoot,
    runRoot,
    cssRegister,
    tarballDependencies,
  });
  const missingMarkedFailure = await proveMissingMarked({ repoRoot, runRoot, tarballDependencies });
  const declarationSurfaceProof = await proveDeclarationSurface(consumerRoot);
  await run(["node", "node_modules/vitest/vitest.mjs", "run"], consumerRoot, {
    NODE_ENV: "test",
    NODE_OPTIONS: [globalThis.process.env.NODE_OPTIONS, `--import ${cssRegister}`]
      .filter(Boolean)
      .join(" "),
  });

  return {
    coreSubpaths,
    clientSsrRejection,
    belowFloorFailure,
    missingMarkedFailure,
    declarationSurfaceProof,
    ...(await provePackedComponentTypes(consumerRoot)),
  };
}
