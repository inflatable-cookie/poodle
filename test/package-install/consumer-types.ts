import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

import { isUnparsedObject, parseObject } from "../fixtures/json";
import { runResult } from "./command";
import { runTypeProof } from "./type-proof";
import type { TypeProofCase } from "./type-proof";

const PACKED_TYPE_PROOF_DIR = "packed-types";
const PACKED_TYPE_PROOF_DIAGNOSTIC =
  "error TS2339: Property 'branchCount' does not exist on type 'HistoryEntry'.";
/**
 * The packed v3 `HistoryEntry` type proof (g16.033).
 *
 * A source-only correction can look identical to a corrected package. This
 * compiles a real consumer against the installed tarballs on both public
 * Svelte import paths: `continuationCount`
 * must typecheck, and the retired v2 `branchCount` must fail — unsuppressed,
 * with the exact diagnostic named here rather than "the compiler said no".
 */
async function provePackedHistoryEntryTypes(consumerRoot: string) {
  const cases = [
    { outcome: "pass", file: "history-entry-positive.ts", config: "tsconfig.positive.json" },
    {
      outcome: "fail",
      importPath: "@inflatable-cookie/poodle-svelte",
      file: "history-entry-root-negative.ts",
      config: "tsconfig.root-negative.json",
      diagnostic: PACKED_TYPE_PROOF_DIAGNOSTIC,
    },
    {
      outcome: "fail",
      importPath: "@inflatable-cookie/poodle-svelte/types",
      file: "history-entry-types-negative.ts",
      config: "tsconfig.types-negative.json",
      diagnostic: PACKED_TYPE_PROOF_DIAGNOSTIC,
    },
  ] satisfies Array<TypeProofCase>;
  const result = await runTypeProof(consumerRoot, cases);
  return {
    compiler: "consumer/node_modules/.bin/tsc",
    importPaths: result.negatives.map((item) => item.importPath),
    positive: result.positives[0],
    expectedFailures: result.negatives,
    sourceImports: false,
    workspaceAliases: false,
    declarationTextSubstitute: false,
  };
}

const PACKED_SLIDER_VARIANT_DIAGNOSTIC = "Type '\"standard\"' is not assignable";

async function provePackedSliderVariantTypes(consumerRoot: string) {
  const installedReactTypes = join(
    consumerRoot,
    "node_modules",
    "@inflatable-cookie",
    "poodle-react",
    "dist",
    "types.d.ts",
  );
  const installedReactIndex = join(
    consumerRoot,
    "node_modules",
    "@inflatable-cookie",
    "poodle-react",
    "dist",
    "index.d.ts",
  );
  if (!existsSync(installedReactTypes) || !existsSync(installedReactIndex)) {
    throw new Error(
      "the packed React tarball omitted dist/types.d.ts or dist/index.d.ts; the SliderVariant React type proof cannot run",
    );
  }

  const publicPositives = [
    { file: "slider-variant-positive.ts", config: "tsconfig.slider-positive.json" },
  ] as const;
  const mappedReactPositives = [
    {
      file: "slider-variant-react-positive.ts",
      config: "tsconfig.slider-react-positive.json",
    },
  ] as const;
  const publicNegatives = [
    {
      importPath: "@inflatable-cookie/poodle-svelte",
      file: "slider-variant-root-negative.ts",
      config: "tsconfig.slider-root-negative.json",
    },
    {
      importPath: "@inflatable-cookie/poodle-svelte/types",
      file: "slider-variant-types-negative.ts",
      config: "tsconfig.slider-types-negative.json",
    },
  ] as const;
  const mappedReactNegatives = [
    {
      importPath: "@inflatable-cookie/poodle-react",
      file: "slider-variant-react-negative.ts",
      config: "tsconfig.slider-react-negative.json",
    },
  ] as const;
  const result = await runTypeProof(consumerRoot, [
    ...[...publicPositives, ...mappedReactPositives].map((item) => ({
      ...item,
      outcome: "pass" as const,
    })),
    ...[...publicNegatives, ...mappedReactNegatives].map((item) => ({
      ...item,
      outcome: "fail" as const,
      diagnostic: PACKED_SLIDER_VARIANT_DIAGNOSTIC,
    })),
  ]);
  const negativeEvidence = result.negatives.map((item) => ({
    ...item,
    compilerPathsMapped: false,
  }));
  return {
    compiler: "consumer/node_modules/.bin/tsc",
    importPaths: [...publicNegatives, ...mappedReactNegatives].map(
      (negative) => negative.importPath,
    ),
    publicSpecifierCompile: {
      files: publicPositives.map((item) => item.file),
      sourceImports: false,
      workspaceAliases: false,
      compilerPathsMapped: false,
    },
    reactPackageAssignability: {
      files: [
        ...mappedReactPositives.map((item) => item.file),
        ...mappedReactNegatives.map((item) => item.file),
      ],
      reason: "installed package exports resolve the compiled public types",
      compilerPathsMapped: false,
      valueBarrelCompiled: false,
      sourceImports: false,
      workspaceAliases: false,
    },
    expectedFailures: negativeEvidence,
    sourceImports: false,
    workspaceAliases: false,
    declarationTextSubstitute: false,
  };
}

const PACKED_TREE_REORDER_DIAGNOSTIC = "Types of property 'onReorder' are incompatible.";
const PACKED_CORE_ROOT_TREE_REORDER_DIAGNOSTIC =
  "error TS2305: Module '\"@inflatable-cookie/poodle-core\"' has no exported member 'TreeReorderAuthority'.";
const REACT_PUBLIC_SPECIFIER = "@inflatable-cookie/poodle-react";
const REACT_ROOT_RESOLVE_CONFIG = "tsconfig.tree-react-root-resolve.json";
const REACT_ROOT_RESOLVE_FILE = "tree-reorder-react-root-resolve.ts";

async function proveInstalledReactPublicRoot(consumerRoot: string, compiler: string) {
  const packageRoot = realpathSync(
    join(consumerRoot, "node_modules", "@inflatable-cookie", "poodle-react"),
  );
  const manifestPath = join(packageRoot, "package.json");
  const { exports } = parseObject(readFileSync(manifestPath, "utf8"), manifestPath);
  const rootExport = isUnparsedObject(exports) ? exports["."] : undefined;
  const typesEntry = isUnparsedObject(rootExport) ? rootExport.types : undefined;
  if (typesEntry !== "./dist/index.d.ts") {
    throw new Error(
      `installed React package types export is ${JSON.stringify(typesEntry)}, not ./dist/index.d.ts`,
    );
  }
  const indexPath = realpathSync(join(packageRoot, "dist", "index.d.ts"));
  const typesPath = realpathSync(join(packageRoot, "dist", "types.d.ts"));
  const process = Bun.spawn(
    [
      compiler,
      "--project",
      join(PACKED_TYPE_PROOF_DIR, REACT_ROOT_RESOLVE_CONFIG),
      "--traceResolution",
      "--pretty",
      "false",
      "--noEmit",
    ],
    { cwd: consumerRoot, stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  const trace = `${stdout}\n${stderr}`;
  const fromProbe = `Resolving module '${REACT_PUBLIC_SPECIFIER}' from '${realpathSync(
    join(consumerRoot, PACKED_TYPE_PROOF_DIR, REACT_ROOT_RESOLVE_FILE),
  )}'`;
  if (!trace.includes(fromProbe)) {
    throw new Error(
      `TypeScript did not resolve ${REACT_PUBLIC_SPECIFIER} from ${REACT_ROOT_RESOLVE_FILE} with no paths map`,
    );
  }
  const resolvedMarker = `Module name '${REACT_PUBLIC_SPECIFIER}' was successfully resolved to '`;
  const resolvedStart = trace.indexOf(resolvedMarker);
  if (resolvedStart < 0) {
    throw new Error(
      `TypeScript did not report a successful resolution for ${REACT_PUBLIC_SPECIFIER}`,
    );
  }
  const resolvedFrom = resolvedStart + resolvedMarker.length;
  const resolvedFile = trace.slice(resolvedFrom, trace.indexOf("'", resolvedFrom));
  if (realpathSync(resolvedFile) !== indexPath) {
    throw new Error(
      `public specifier resolved to ${resolvedFile}, not the installed types entry ${indexPath}`,
    );
  }
  if (realpathSync(resolvedFile) === typesPath) {
    throw new Error(
      "public specifier resolved through a types.ts paths bypass, not package exports",
    );
  }
  return {
    specifier: REACT_PUBLIC_SPECIFIER,
    packageTypesExport: typesEntry,
    compilerResolvedFile: "node_modules/@inflatable-cookie/poodle-react/dist/index.d.ts",
    resolvedVia: "package.json exports types + tsc --traceResolution (no paths)",
    resolveConfig: REACT_ROOT_RESOLVE_CONFIG,
    compilerPathsMapped: false,
    valueBarrelCompileExitCode: exitCode,
    valueBarrelCompiled: false,
  };
}

async function provePackedTreeReorderTypes(consumerRoot: string) {
  const installedReactTypes = join(
    consumerRoot,
    "node_modules",
    "@inflatable-cookie",
    "poodle-react",
    "dist",
    "types.d.ts",
  );
  if (!existsSync(installedReactTypes)) {
    throw new Error(
      "the packed React tarball omitted dist/types.d.ts; the Tree reorder React type proof cannot run",
    );
  }

  const publicPositives = [
    { file: "tree-reorder-positive.ts", config: "tsconfig.tree-positive.json" },
  ] as const;
  const mappedReactPositives = [
    { file: "tree-reorder-react-positive.ts", config: "tsconfig.tree-react-positive.json" },
  ] as const;
  const svelteAndCoreNegatives = [
    {
      importPath: "@inflatable-cookie/poodle-svelte",
      file: "tree-reorder-root-negative.ts",
      config: "tsconfig.tree-root-negative.json",
    },
    {
      importPath: "@inflatable-cookie/poodle-svelte/types",
      file: "tree-reorder-types-negative.ts",
      config: "tsconfig.tree-types-negative.json",
    },
  ] as const;
  // The core package root no longer exports TreeReorder*; the types live on
  // `/internal`, so the public root must refuse to resolve them.
  const coreRootNegative = {
    importPath: "@inflatable-cookie/poodle-core",
    file: "tree-reorder-core-negative.ts",
    config: "tsconfig.tree-core-negative.json",
    diagnostic: PACKED_CORE_ROOT_TREE_REORDER_DIAGNOSTIC,
  } as const;
  const mappedReactNegatives = [
    {
      importPath: REACT_PUBLIC_SPECIFIER,
      file: "tree-reorder-react-negative.tsx",
      config: "tsconfig.tree-react-negative.json",
    },
  ] as const;

  const result = await runTypeProof(consumerRoot, [
    ...[...publicPositives, ...mappedReactPositives].map((item) => ({
      ...item,
      outcome: "pass" as const,
    })),
    ...[...svelteAndCoreNegatives, ...mappedReactNegatives].map((item) => ({
      ...item,
      outcome: "fail" as const,
      diagnostic: PACKED_TREE_REORDER_DIAGNOSTIC,
    })),
    { ...coreRootNegative, outcome: "fail" as const },
  ]);
  const negativeEvidence = result.negatives.map((item) => ({
    ...item,
    compilerPathsMapped: false,
  }));
  return {
    compiler: "consumer/node_modules/.bin/tsc",
    importPaths: [...svelteAndCoreNegatives, coreRootNegative, ...mappedReactNegatives].map(
      (negative) => negative.importPath,
    ),
    publicSpecifierCompile: {
      files: publicPositives.map((item) => item.file),
      sourceImports: false,
      workspaceAliases: false,
      compilerPathsMapped: false,
    },
    reactPackageAssignability: {
      files: [
        ...mappedReactPositives.map((item) => item.file),
        ...mappedReactNegatives.map((item) => item.file),
      ],
      reason: "installed package exports resolve the compiled public types",
      compilerPathsMapped: false,
      valueBarrelCompiled: false,
      sourceImports: false,
      workspaceAliases: false,
    },
    reactPublicRoot: await proveInstalledReactPublicRoot(consumerRoot, result.compiler),
    expectedFailures: negativeEvidence,
    sourceImports: false,
    workspaceAliases: false,
    declarationTextSubstitute: false,
    compilerPathsMapped: false,
    valueBarrelCompiled: false,
  };
}

type DeclarationSurfaceProof = {
  resolution: "bundler" | "nodenext";
  compiler: string;
  sourceImports: false;
  pathsAliases: false;
  workspaceAliases: false;
};

export async function proveDeclarationSurface(consumerRoot: string) {
  const installedDeclarationSurface = join(consumerRoot, "declaration-surface");
  mkdirSync(installedDeclarationSurface);
  await Bun.write(
    join(installedDeclarationSurface, "probe.ts"),
    `import type { ComponentProps } from "svelte";
import { Button as SvelteButton, Select as SvelteSelect } from "@inflatable-cookie/poodle-svelte";
import SvelteButtonDirect from "@inflatable-cookie/poodle-svelte/Button.svelte";
import SvelteSelectDirect from "@inflatable-cookie/poodle-svelte/Select.svelte";
import type { AgentMessage as SvelteMessage, MarkdownRenderer as SvelteMarkdownRenderer } from "@inflatable-cookie/poodle-svelte/markdown";
import type { ButtonProps, SelectProps } from "@inflatable-cookie/poodle-react";
import { Button as ReactButton, Select as ReactSelect } from "@inflatable-cookie/poodle-react";
import { Button as ReactButtonDirect } from "@inflatable-cookie/poodle-react/Button";
import { Select as ReactSelectDirect } from "@inflatable-cookie/poodle-react/Select";
import type { AgentMessage as ReactMessage, MarkdownRenderer as ReactMarkdownRenderer } from "@inflatable-cookie/poodle-react/markdown";

const svelteButton: ComponentProps<typeof SvelteButton> = {};
const svelteButtonDirect: ComponentProps<typeof SvelteButtonDirect> = { disabled: true };
const svelteSelect: ComponentProps<typeof SvelteSelect> = { options: [] };
const svelteSelectDirect: ComponentProps<typeof SvelteSelectDirect> = { options: [] };
const reactButton: ButtonProps = {};
const reactSelect: SelectProps = { options: [] };
const reactMessage: typeof ReactMessage | null = null;
const svelteMessage: typeof SvelteMessage | null = null;
const reactMarkdownRenderer: typeof ReactMarkdownRenderer | null = null;
const svelteMarkdownRenderer: typeof SvelteMarkdownRenderer | null = null;
void SvelteButton; void SvelteSelect; void SvelteButtonDirect; void SvelteSelectDirect;
void ReactButton; void ReactSelect; void ReactButtonDirect; void ReactSelectDirect;
void svelteButton; void svelteButtonDirect; void svelteSelect; void svelteSelectDirect;
void reactButton; void reactSelect; void reactMessage; void svelteMessage;
void reactMarkdownRenderer; void svelteMarkdownRenderer;
`,
  );
  const declarationSurfaceProof: Array<DeclarationSurfaceProof> = [];
  for (const resolution of ["bundler", "nodenext"] as const) {
    const compilerOptions =
      resolution === "bundler"
        ? { module: "ESNext", moduleResolution: "Bundler" }
        : { module: "NodeNext", moduleResolution: "NodeNext" };
    const configPath = join(installedDeclarationSurface, `tsconfig.${resolution}.json`);
    await Bun.write(
      configPath,
      `${JSON.stringify(
        {
          compilerOptions: {
            ...compilerOptions,
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            types: [],
          },
          files: ["probe.ts"],
        },
        null,
        2,
      )}\n`,
    );
    const compiler = join(consumerRoot, "node_modules", ".bin", "tsc");
    const compile = await runResult(
      [compiler, "--project", configPath, "--pretty", "false"],
      consumerRoot,
    );
    if (compile.exitCode !== 0 || compile.stdout.trim() || compile.stderr.trim()) {
      throw new Error(
        `installed declarations failed under ${resolution}:\n${compile.stdout}${compile.stderr}`,
      );
    }
    declarationSurfaceProof.push({
      resolution,
      compiler: realpathSync(compiler),
      sourceImports: false,
      pathsAliases: false,
      workspaceAliases: false,
    });
  }
  return declarationSurfaceProof;
}

export async function provePackedComponentTypes(consumerRoot: string) {
  return {
    packedHistoryEntryProof: await provePackedHistoryEntryTypes(consumerRoot),
    packedSliderVariantProof: await provePackedSliderVariantTypes(consumerRoot),
    packedTreeReorderProof: await provePackedTreeReorderTypes(consumerRoot),
  };
}
