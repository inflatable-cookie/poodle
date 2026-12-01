import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { auditPackageDependencies } from "./audit";
import {
  CORE_FILES,
  CORE_FORBIDDEN_MODULES,
  CORE_PACKAGE_DIR,
  CORE_PACKAGE_NAME,
  assertCoreInventoriesMatchDisk,
  coreAssetCopies,
  coreLibraryEntries,
  corePackageExports,
  corePublicCssFiles,
  corePublicDeclarationFiles,
  corePublicJsFiles,
  readCorePackageVersion,
} from "./core-contract";
import { buildPackage } from "./driver";
import type { PackageBuildSpec } from "./types";

export function findRepoRoot(start: string = import.meta.dir): string {
  let current = start;
  while (true) {
    try {
      readFileSync(join(current, "bun.lock"));
      return current;
    } catch {
      const parent = dirname(current);
      if (parent === current) {
        throw new Error("could not find repository root from web-distribution driver");
      }
      current = parent;
    }
  }
}

export function coreBuildSpec(repoRoot: string): PackageBuildSpec {
  assertCoreInventoriesMatchDisk(repoRoot);
  return {
    packageDir: CORE_PACKAGE_DIR,
    packageName: CORE_PACKAGE_NAME,
    version: readCorePackageVersion(repoRoot),
    lanes: ["single"],
    cssPolicy: "core-owned",
    markdownPolicy: "none",
    entries: coreLibraryEntries(),
    assets: coreAssetCopies(),
    declarationTsconfig: "tsconfig.build.json",
    forbiddenModules: [...CORE_FORBIDDEN_MODULES],
  };
}

export function corePublicFiles(): Array<string> {
  return [...corePublicJsFiles(), ...corePublicCssFiles(), ...corePublicDeclarationFiles()];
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

export function assertCoreManifest(repoRoot: string): void {
  const parsed: unknown = JSON.parse(
    readFileSync(join(repoRoot, CORE_PACKAGE_DIR, "package.json"), "utf8"),
  );
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("core package.json must be an object");
  }
  const manifest = new Map<string, unknown>(Object.entries(parsed));
  const expectedExports = corePackageExports();
  if (JSON.stringify(manifest.get("exports")) !== JSON.stringify(expectedExports)) {
    throw new Error("packages/core/package.json exports do not match spec 070");
  }
  const bin = manifest.get("bin");
  if (
    typeof bin !== "object" ||
    bin === null ||
    !("poodle-icons" in bin) ||
    bin["poodle-icons"] !== "./dist/icons/build.mjs"
  ) {
    throw new Error("bin.poodle-icons must target ./dist/icons/build.mjs");
  }
  if (JSON.stringify(manifest.get("files")) !== JSON.stringify(CORE_FILES)) {
    throw new Error("core files must be dist plus package docs and licences");
  }
  if (JSON.stringify(manifest.get("sideEffects")) !== JSON.stringify(["**/*.css"])) {
    throw new Error('core sideEffects must be ["**/*.css"]');
  }
  auditPackageDependencies(
    {
      dependencies: stringMap(manifest.get("dependencies")),
      devDependencies: stringMap(manifest.get("devDependencies")),
      peerDependencies: stringMap(manifest.get("peerDependencies")),
      optionalDependencies: stringMap(manifest.get("optionalDependencies")),
    },
    CORE_FORBIDDEN_MODULES,
  );
}

export async function buildCore(repoRoot: string = findRepoRoot()) {
  assertCoreManifest(repoRoot);
  return buildPackage(repoRoot, coreBuildSpec(repoRoot), corePublicFiles());
}

if (import.meta.main) {
  await buildCore();
}
