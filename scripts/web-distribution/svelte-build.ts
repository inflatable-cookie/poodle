import { readFileSync } from "node:fs";
import { join } from "node:path";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { parseSync, Visitor } from "vite";
import type { Plugin } from "vite";

import { auditPackageDependencies, auditStagedDist } from "./audit";
import { buildCore, findRepoRoot } from "./core-build";
import { generateSvelteComponentDeclarations } from "./copy-svelte-declarations";
import { buildViteLibrary } from "./vite-library";
import type { ViteLibraryGraph } from "./vite-library";
import { readLockedTools } from "./lockfile";
import {
  assertReceiptCoversViteSources,
  assertTypeScriptAuthority,
  packageRelativeViteSources,
  receiptPath,
  writeReceipt,
} from "./receipt";
import { createStagingDir, discardStaging, publishStaging } from "./staging";
import {
  FORBIDDEN_GRAMMAR_MODULES,
  SVELTE_EXTERNAL_MODULES,
  SVELTE_PACKAGE_DIR,
  SVELTE_PACKAGE_NAME,
  assertSvelteInventoriesMatchDisk,
  readPackageVersion,
  svelteDualEntries,
  svelteEditorAdapterEntry,
  sveltePackageExports,
  sveltePublicFiles,
  svelteTypesEntry,
  shellFiles,
  shellSideEffects,
} from "./shell-contract";
import type { BuiltPackage, PackageBuildSpec } from "./types";

function mergeGraphs(graphs: Array<ViteLibraryGraph>): ViteLibraryGraph {
  return {
    moduleIds: graphs.flatMap((graph) => graph.moduleIds),
    specifiers: graphs.flatMap((graph) => graph.specifiers),
  };
}

export function svelteBuildSpec(repoRoot: string): PackageBuildSpec {
  assertSvelteInventoriesMatchDisk(repoRoot);
  const types = svelteTypesEntry();
  const adapter = svelteEditorAdapterEntry();
  const entries = [...svelteDualEntries(), types, adapter].sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  return {
    packageDir: SVELTE_PACKAGE_DIR,
    packageName: SVELTE_PACKAGE_NAME,
    version: readPackageVersion(repoRoot, SVELTE_PACKAGE_DIR),
    lanes: ["client", "server"],
    cssPolicy: "core-owned",
    markdownPolicy: "optional-peer-on-./markdown",
    entries,
    assets: [],
    declarationTsconfig: "tsconfig.declarations.json",
    forbiddenModules: [...FORBIDDEN_GRAMMAR_MODULES],
    externalModules: [...SVELTE_EXTERNAL_MODULES],
  };
}

export function sveltePackagePlugins(compilerOptions: { dev?: boolean } = {}) {
  return [
    svelte({
      compilerOptions: { css: "external", ...compilerOptions },
      onwarn: (warning, handler) => {
        if (warning.code.startsWith("a11y_")) {
          return;
        }
        handler(warning);
      },
    }),
  ];
}

export function supplySvelteServerComponentContext(code: string, id: string): string | undefined {
  const { errors, program } = parseSync(`${id}.js`, code);
  const component = program.body.find(
    (node) => node.type === "ExportDefaultDeclaration",
  )?.declaration;
  if (
    errors.length > 0 ||
    component?.type !== "FunctionDeclaration" ||
    !component.id ||
    !component.body ||
    component.params[0]?.type !== "Identifier" ||
    component.params[0].name !== "$$renderer"
  ) {
    throw new Error(`Unexpected Svelte server component output in ${id}`);
  }
  const owner = component.id.name;
  const [firstStatement] = component.body.body;
  let insertion: number | undefined;
  new Visitor({
    CallExpression: (node) => {
      const { callee } = node;
      if (callee.type !== "MemberExpression") {
        return;
      }
      const { property } = callee;
      const method =
        property.type === "Identifier"
          ? property.name
          : property.type === "Literal"
            ? property.value
            : undefined;
      if (method !== "component") {
        return;
      }
      if (
        callee.computed ||
        callee.object.type !== "Identifier" ||
        callee.object.name !== "$$renderer" ||
        firstStatement?.type !== "ExpressionStatement" ||
        firstStatement.expression !== node ||
        node.arguments.length !== 1 ||
        node.arguments[0]?.type !== "ArrowFunctionExpression" ||
        code.slice(node.arguments[0].end, node.end).trim() !== ")"
      ) {
        throw new Error(
          `Cannot supply the owning component to the Svelte server renderer in ${id}`,
        );
      }
      insertion = node.arguments[0].end;
    },
  }).visit(program);
  if (insertion !== undefined) {
    // Dev-compiled consumer snippets read the rendering component's identity.
    return `${code.slice(0, insertion)}, ${owner}${code.slice(insertion)}`;
  }
}

function svelteServerComponentContext(): Plugin {
  return {
    name: "poodle-svelte-server-component-context",
    enforce: "post",
    transform: {
      filter: { id: /\.svelte$/ },
      handler: supplySvelteServerComponentContext,
    },
  };
}

function stringMap(value: unknown): Record<string, string> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const entries: Array<[string, string]> = [];
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") {
      entries.push([key, item]);
    }
  }
  return Object.fromEntries(entries);
}

export function assertSvelteManifest(repoRoot: string): void {
  const parsed: unknown = JSON.parse(
    readFileSync(join(repoRoot, SVELTE_PACKAGE_DIR, "package.json"), "utf8"),
  );
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Svelte package.json must be an object");
  }
  const manifest = new Map<string, unknown>(Object.entries(parsed));
  const exportsValue = manifest.get("exports");
  const peerDependencies = stringMap(manifest.get("peerDependencies"));
  const peerDependenciesMeta = manifest.get("peerDependenciesMeta");
  const markedPeerMeta =
    typeof peerDependenciesMeta === "object" &&
    peerDependenciesMeta !== null &&
    "marked" in peerDependenciesMeta
      ? peerDependenciesMeta.marked
      : undefined;
  const dependencies = stringMap(manifest.get("dependencies"));
  const devDependencies = stringMap(manifest.get("devDependencies"));
  const optionalDependencies = stringMap(manifest.get("optionalDependencies"));

  if (JSON.stringify(exportsValue) !== JSON.stringify(sveltePackageExports())) {
    throw new Error("packages/svelte/components/package.json exports do not match spec 070");
  }
  if (manifest.has("svelte")) {
    throw new Error("Svelte package must not have a top-level svelte field");
  }
  if (JSON.stringify(exportsValue).includes('"import"')) {
    throw new Error("Svelte exports must not include an import condition");
  }
  if (JSON.stringify(exportsValue).includes('"svelte"')) {
    throw new Error("Svelte exports must not include a svelte condition");
  }
  if (JSON.stringify(manifest.get("files")) !== JSON.stringify(shellFiles())) {
    throw new Error("Svelte files must be dist plus package docs");
  }
  if (JSON.stringify(manifest.get("sideEffects")) !== JSON.stringify(shellSideEffects())) {
    throw new Error('Svelte sideEffects must be ["**/*.css"]');
  }
  if (peerDependencies?.svelte !== ">=5.56.8 <6") {
    throw new Error("Svelte peer floor must be >=5.56.8 <6");
  }
  if (peerDependencies?.marked !== "^18.0.9") {
    throw new Error("marked must be an optional Svelte peer");
  }
  if (
    typeof markedPeerMeta !== "object" ||
    markedPeerMeta === null ||
    !("optional" in markedPeerMeta) ||
    markedPeerMeta.optional !== true
  ) {
    throw new Error("marked Svelte peer must be optional");
  }
  if (dependencies?.marked) {
    throw new Error("marked must not be a hard Svelte dependency");
  }
  // g18.012: language support is consumer-owned. A grammar package in any
  // dependency section re-introduces the closed catalogue.
  auditPackageDependencies(
    { dependencies, devDependencies, peerDependencies, optionalDependencies },
    [...FORBIDDEN_GRAMMAR_MODULES, "react", "react-dom"],
  );
}

export async function buildSvelte(repoRoot: string = findRepoRoot()): Promise<BuiltPackage> {
  await buildCore(repoRoot);
  assertSvelteManifest(repoRoot);
  const spec = svelteBuildSpec(repoRoot);
  const packageRoot = join(repoRoot, spec.packageDir);
  const stagedDir = createStagingDir(packageRoot);
  try {
    return await buildSvelteStaged(repoRoot, spec, packageRoot, stagedDir);
  } catch (error) {
    discardStaging(stagedDir);
    throw error;
  }
}

async function buildSvelteStaged(
  repoRoot: string,
  spec: PackageBuildSpec,
  packageRoot: string,
  stagedDir: string,
): Promise<BuiltPackage> {
  const outDir = stagedDir;
  const dual = svelteDualEntries();
  const types = svelteTypesEntry();
  const adapter = svelteEditorAdapterEntry();
  const dualEntries: Record<string, string> = {};
  for (const entry of dual) {
    dualEntries[entry.name] = join(packageRoot, entry.source);
  }
  // types and the editor adapter are single-lane client entries; vite requires
  // entry maps in sorted name order.
  const clientEntries = new Map<string, string>(Object.entries(dualEntries));
  for (const entry of [types, adapter]) {
    clientEntries.set(entry.name, join(packageRoot, entry.source));
  }
  const sortedClientNames = [...clientEntries.keys()].sort();
  const orderedClientEntries: Record<string, string> = {};
  for (const name of sortedClientNames) {
    const entryPath = clientEntries.get(name);
    if (entryPath !== undefined) {
      orderedClientEntries[name] = entryPath;
    }
  }
  const client = await buildViteLibrary({
    root: packageRoot,
    outDir,
    entries: orderedClientEntries,
    fileName: (entryName) =>
      entryName === "types" || entryName === "editor-codemirror"
        ? `${entryName}.js`
        : `${entryName}.client.js`,
    externals: spec.externalModules,
    plugins: sveltePackagePlugins(),
    chunkFileNames: "chunks/[name].client.js",
  });
  const server = await buildViteLibrary({
    root: packageRoot,
    outDir,
    entries: dualEntries,
    fileName: (entryName) => `${entryName}.server.js`,
    externals: spec.externalModules,
    plugins: [...sveltePackagePlugins({ dev: false }), svelteServerComponentContext()],
    ssr: true,
    chunkFileNames: "chunks/[name].server.js",
  });
  const graph = mergeGraphs([client, server]);
  const viteSources = packageRelativeViteSources(packageRoot, graph.moduleIds);
  assertTypeScriptAuthority(viteSources);

  generateSvelteComponentDeclarations(packageRoot, stagedDir);

  const tools = readLockedTools(repoRoot);
  const receipt = writeReceipt({ repoRoot, packageRoot, spec, tools, distDir: stagedDir });
  assertReceiptCoversViteSources(receipt.inputs, viteSources);
  auditStagedDist({
    distDir: stagedDir,
    publicFiles: sveltePublicFiles(),
    forbiddenModules: spec.forbiddenModules,
    moduleIds: graph.moduleIds,
    specifiers: graph.specifiers,
  });

  const publishedDir = publishStaging(packageRoot, stagedDir);
  return {
    packageDir: spec.packageDir,
    distDir: publishedDir,
    receipt,
    receiptPath: receiptPath(packageRoot),
  };
}

if (import.meta.main) {
  await buildSvelte();
}
