import { readFileSync } from "node:fs";
import { join } from "node:path";

import { auditPackageDependencies } from "./audit";
import { buildCore, findRepoRoot } from "./core-build";
import { buildPackage } from "./driver";
import {
  FORBIDDEN_GRAMMAR_MODULES,
  REACT_EXTERNAL_MODULES,
  REACT_PACKAGE_DIR,
  REACT_PACKAGE_NAME,
  assertReactInventoriesMatchDisk,
  reactLibraryEntries,
  reactPackageExports,
  reactPublicFiles,
  readPackageVersion,
  shellFiles,
  shellSideEffects,
} from "./shell-contract";
import type { PackageBuildSpec } from "./types";

export function reactBuildSpec(repoRoot: string): PackageBuildSpec {
  assertReactInventoriesMatchDisk(repoRoot);
  return {
    packageDir: REACT_PACKAGE_DIR,
    packageName: REACT_PACKAGE_NAME,
    version: readPackageVersion(repoRoot, REACT_PACKAGE_DIR),
    lanes: ["single"],
    cssPolicy: "core-owned",
    markdownPolicy: "optional-peer-on-./markdown",
    entries: reactLibraryEntries(),
    assets: [],
    declarationTsconfig: "tsconfig.build.json",
    forbiddenModules: [...FORBIDDEN_GRAMMAR_MODULES],
    externalModules: [...REACT_EXTERNAL_MODULES],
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

export function assertReactManifest(repoRoot: string): void {
  const parsed: unknown = JSON.parse(
    readFileSync(join(repoRoot, REACT_PACKAGE_DIR, "package.json"), "utf8"),
  );
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("React package.json must be an object");
  }
  const manifest = new Map<string, unknown>(Object.entries(parsed));
  const publishConfig = manifest.get("publishConfig");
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

  if (manifest.get("private") !== true) {
    throw new Error("React package must remain private");
  }
  if (
    typeof publishConfig === "object" &&
    publishConfig !== null &&
    "access" in publishConfig &&
    publishConfig.access === "public"
  ) {
    throw new Error("React package must not be public");
  }
  const exportsValue = manifest.get("exports");
  if (JSON.stringify(exportsValue) !== JSON.stringify(reactPackageExports())) {
    throw new Error("packages/react/components/package.json exports do not match spec 070");
  }
  if (JSON.stringify(exportsValue).includes('"browser"')) {
    throw new Error("React exports must not include a browser condition");
  }
  if (JSON.stringify(manifest.get("files")) !== JSON.stringify(shellFiles())) {
    throw new Error("React files must be dist plus package docs");
  }
  if (JSON.stringify(manifest.get("sideEffects")) !== JSON.stringify(shellSideEffects())) {
    throw new Error('React sideEffects must be ["**/*.css"]');
  }
  if (peerDependencies?.marked !== "^18.0.9") {
    throw new Error("marked must be an optional React peer");
  }
  if (
    typeof markedPeerMeta !== "object" ||
    markedPeerMeta === null ||
    !("optional" in markedPeerMeta) ||
    markedPeerMeta.optional !== true
  ) {
    throw new Error("marked React peer must be optional");
  }
  if (dependencies?.marked) {
    throw new Error("marked must not be a hard React dependency");
  }
  // g18.012: language support is consumer-owned. A grammar package in any
  // dependency section re-introduces the closed catalogue.
  auditPackageDependencies(
    { dependencies, devDependencies, peerDependencies, optionalDependencies },
    [...FORBIDDEN_GRAMMAR_MODULES, "svelte"],
  );
}

export async function buildReact(repoRoot: string = findRepoRoot()) {
  await buildCore(repoRoot);
  assertReactManifest(repoRoot);
  return buildPackage(repoRoot, reactBuildSpec(repoRoot), reactPublicFiles());
}

if (import.meta.main) {
  await buildReact();
}
