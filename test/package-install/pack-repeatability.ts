import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

import { parseObject, requireObject } from "../fixtures/json";
import { buildCore } from "../../scripts/web-distribution/core-build";
import { buildReact } from "../../scripts/web-distribution/react-build";
import { buildSvelte } from "../../scripts/web-distribution/svelte-build";
import { packedMemberMissing } from "./archive-membership";
import { runCapture } from "./command";
import { resolvePackArchivePath } from "./pack-archives";
import { sortedUnique } from "./scope";

type PackageManifest = {
  name: string;
  version: string;
  files?: Array<string>;
  exports?: unknown;
  sideEffects?: Array<string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  main?: unknown;
  module?: unknown;
  svelte?: unknown;
};

const packages = [
  {
    name: "@inflatable-cookie/poodle-core",
    directory: "packages/core",
    requiredFiles: ["package.json", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md"],
  },
  {
    name: "@inflatable-cookie/poodle-svelte",
    directory: "packages/svelte/components",
    requiredFiles: ["package.json", "README.md", "LICENSE"],
  },
  {
    name: "@inflatable-cookie/poodle-react",
    directory: "packages/react/components",
    requiredFiles: ["package.json", "README.md", "LICENSE"],
  },
] as const;

type PackageEntry = (typeof packages)[number];

export type PackedPackage = PackageEntry & {
  manifest: PackageManifest;
  archivePath: string;
};

type PackedBoundaryEvidence = {
  archiveFileCount: number;
  requiredFiles: Array<string>;
  declaredExportTargets: Array<string>;
  wildcardExportMatches: Record<string, number>;
};

function assertNoCheckoutTarballs(repoRoot: string): void {
  for (const packageEntry of packages) {
    const directory = join(repoRoot, packageEntry.directory);
    const tarballs = readdirSync(directory).filter((name) => name.endsWith(".tgz"));
    if (tarballs.length > 0) {
      throw new Error(
        `${packageEntry.directory} contains pack tarballs in the checkout: ${tarballs.join(", ")}`,
      );
    }
  }
}

function normalizeArchiveEntry(entry: string): string {
  return entry.replace(/\/$/, "");
}

function normalizePackagePath(path: string): string {
  return path.replace(/^\.\//, "");
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

function archiveMatches(archiveEntries: Array<string>, packagePath: string): Array<string> {
  const pattern = new RegExp(`^package/${packagePath.split("*").map(escapeRegExp).join("[^/]+")}$`);
  return archiveEntries.filter((entry) => pattern.test(entry));
}

function collectExportTargets(value: unknown): Array<string> {
  if (typeof value === "string") {
    return [normalizePackagePath(value)];
  }
  if (Array.isArray(value)) {
    return value.flatMap(collectExportTargets);
  }
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectExportTargets);
  }
  return [];
}

export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

type FileInventoryEntry = { path: string; bytes: number; sha256: string };

function fileInventory(root: string): Array<FileInventoryEntry> {
  const entries: Array<FileInventoryEntry> = [];
  const visit = (directory: string, prefix: string) => {
    for (const name of readdirSync(directory).sort()) {
      const fullPath = join(directory, name);
      const relativePath = prefix ? `${prefix}/${name}` : name;
      if (statSync(fullPath).isDirectory()) {
        visit(fullPath, relativePath);
      } else {
        const bytes = readFileSync(fullPath);
        entries.push({
          path: relativePath,
          bytes: bytes.byteLength,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        });
      }
    }
  };
  visit(root, "");
  return entries;
}

function assertExportConditionShape(packageEntry: PackageEntry, exports: unknown): void {
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item);
      }
      return;
    }
    if (!value || typeof value !== "object") {
      return;
    }
    const keys = Object.keys(value);
    if (keys.some((key) => ["types", "browser", "import", "default"].includes(key))) {
      const typeIndex = keys.indexOf("types");
      if (typeIndex >= 0 && keys.some((key, index) => index < typeIndex && key !== "types")) {
        throw new Error(
          `${packageEntry.name} places the types condition after a runtime condition`,
        );
      }
      if (packageEntry.name.endsWith("poodle-svelte")) {
        if (keys.includes("import")) {
          throw new Error("Svelte archive exports must not include an import condition");
        }
        if (keys.includes("svelte")) {
          throw new Error("Svelte archive exports must not include a svelte condition");
        }
        if (keys.includes("browser") && keys.indexOf("browser") > keys.indexOf("default")) {
          throw new Error("Svelte browser condition must precede default");
        }
      }
      if (packageEntry.name.endsWith("poodle-react") && keys.includes("browser")) {
        throw new Error("React archive exports must not include a browser condition");
      }
    }
    for (const child of Object.values(value)) {
      visit(child);
    }
  };
  visit(exports);
}

function inspectPackedBoundary(
  packageEntry: PackageEntry,
  manifest: PackageManifest,
  archiveEntries: Array<string>,
): PackedBoundaryEvidence {
  if (manifest.main || manifest.module || manifest.svelte) {
    throw new Error(`${packageEntry.name} archive retains a source/runtime fallback field`);
  }
  for (const dependencySet of [manifest.dependencies, manifest.peerDependencies]) {
    for (const [name, version] of Object.entries(dependencySet ?? {})) {
      if (
        version.startsWith("workspace:") ||
        version.startsWith("file:") ||
        version.startsWith("npm:")
      ) {
        throw new Error(`${packageEntry.name} archive retains a non-published ${name} dependency`);
      }
    }
  }
  assertExportConditionShape(packageEntry, manifest.exports);
  if (JSON.stringify(manifest.sideEffects) !== JSON.stringify(["**/*.css"])) {
    throw new Error(`${packageEntry.name} archive changed its sideEffects contract`);
  }

  const requiredFiles = [...packageEntry.requiredFiles, ...(manifest.files ?? [])];
  const missingRequiredFiles = requiredFiles.filter((file) => {
    const normalized = normalizePackagePath(file);
    if (normalized.includes("*")) {
      return archiveMatches(archiveEntries, normalized).length === 0;
    }
    return packedMemberMissing(archiveEntries, normalized);
  });
  if (missingRequiredFiles.length > 0) {
    throw new Error(
      `${packageEntry.name} tarball omitted required file(s): ${missingRequiredFiles.join(", ")}`,
    );
  }

  const declaredExportTargets = sortedUnique(collectExportTargets(manifest.exports));
  const missingExportTargets = declaredExportTargets.filter((target) => {
    if (target.includes("*")) {
      return archiveMatches(archiveEntries, target).length === 0;
    }
    return !archiveEntries.includes(`package/${target}`);
  });
  if (missingExportTargets.length > 0) {
    throw new Error(
      `${packageEntry.name} tarball omitted declared export target(s): ${missingExportTargets.join(", ")}`,
    );
  }

  const forbiddenArchiveFiles = archiveEntries.filter(
    (entry) =>
      entry.startsWith("package/src/") ||
      entry.includes("/src/") ||
      entry.startsWith("package/node_modules/") ||
      entry.startsWith("package/.git/") ||
      entry.endsWith(".map") ||
      (!entry.endsWith(".d.ts") && /\.(ts|tsx|svelte)$/.test(entry)),
  );
  if (forbiddenArchiveFiles.length > 0) {
    throw new Error(
      `${packageEntry.name} archive contains source or map members: ${forbiddenArchiveFiles.join(", ")}`,
    );
  }
  const nonDistRuntimeFiles = declaredExportTargets.filter(
    (target) => !target.startsWith("dist/") && !target.includes("*"),
  );
  if (nonDistRuntimeFiles.length > 0) {
    throw new Error(
      `${packageEntry.name} exports outside compiled dist: ${nonDistRuntimeFiles.join(", ")}`,
    );
  }

  const wildcardExportMatches = Object.fromEntries(
    declaredExportTargets
      .filter((target) => target.includes("*"))
      .map((target) => [target, archiveMatches(archiveEntries, target).length]),
  );
  return {
    archiveFileCount: archiveEntries.length,
    requiredFiles: sortedUnique(requiredFiles),
    declaredExportTargets,
    wildcardExportMatches,
  };
}

function optionalStringMap(value: unknown, field: string): Record<string, string> | undefined {
  if (value === undefined) {
    return undefined;
  }
  const entries: Array<[string, string]> = [];
  for (const [name, specifier] of Object.entries(requireObject(value, field))) {
    if (typeof specifier !== "string") {
      throw new Error(`Expected a string for ${field}.${name}`);
    }
    entries.push([name, specifier]);
  }
  return Object.fromEntries(entries);
}

function optionalStringList(value: unknown, field: string): Array<string> | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === "string")) {
    throw new Error(`Expected an array of strings for ${field}`);
  }
  return value;
}

function readPackageManifests(repoRoot: string) {
  const packageManifests = new Map<string, PackageManifest>();
  for (const packageEntry of packages) {
    const manifestPath = join(repoRoot, packageEntry.directory, "package.json");
    const manifest = parseObject(readFileSync(manifestPath, "utf8"), manifestPath);
    if (
      manifest.name !== packageEntry.name ||
      typeof manifest.version !== "string" ||
      manifest.version.length === 0
    ) {
      throw new Error(
        `${packageEntry.directory} must declare ${packageEntry.name} and a non-empty version`,
      );
    }
    packageManifests.set(packageEntry.name, {
      name: packageEntry.name,
      version: manifest.version,
      files: optionalStringList(manifest.files, `${manifestPath} files`),
      exports: manifest.exports,
      sideEffects: optionalStringList(manifest.sideEffects, `${manifestPath} sideEffects`),
      dependencies: optionalStringMap(manifest.dependencies, `${manifestPath} dependencies`),
      peerDependencies: optionalStringMap(
        manifest.peerDependencies,
        `${manifestPath} peerDependencies`,
      ),
      main: manifest.main,
      module: manifest.module,
      svelte: manifest.svelte,
    });
  }
  return packageManifests;
}

async function packPackages({
  repoRoot,
  destination,
  packageManifests,
}: {
  repoRoot: string;
  destination: string;
  packageManifests: ReadonlyMap<string, PackageManifest>;
}): Promise<Array<PackedPackage>> {
  const packed: Array<PackedPackage> = [];
  for (const packageEntry of packages) {
    const manifest = packageManifests.get(packageEntry.name);
    if (!manifest) {
      throw new Error(`Missing manifest for ${packageEntry.name}`);
    }
    const packOutput = await runCapture(
      ["bun", "pm", "pack", "--destination", destination, "--quiet"],
      join(repoRoot, packageEntry.directory),
    );
    packed.push({
      ...packageEntry,
      manifest,
      archivePath: resolvePackArchivePath(packageEntry.name, packOutput, destination),
    });
  }
  assertNoCheckoutTarballs(repoRoot);
  return packed;
}

async function buildAndPack({
  repoRoot,
  destination,
  packageManifests,
}: Parameters<typeof packPackages>[0]) {
  await buildCore(repoRoot);
  await buildSvelte(repoRoot);
  await buildReact(repoRoot);
  const distInventories = Object.fromEntries(
    packages.map((packageEntry) => [
      packageEntry.name,
      fileInventory(join(repoRoot, packageEntry.directory, "dist")),
    ]),
  );
  const packedPackages = await packPackages({ repoRoot, destination, packageManifests });
  return { distInventories, packedPackages };
}

function assertRepeatable(
  first: Awaited<ReturnType<typeof buildAndPack>>,
  second: Awaited<ReturnType<typeof buildAndPack>>,
) {
  if (JSON.stringify(first.distInventories) !== JSON.stringify(second.distInventories)) {
    throw new Error("repeated clean package builds produced different dist inventories or hashes");
  }
  for (let index = 0; index < first.packedPackages.length; index += 1) {
    const firstArchive = first.packedPackages[index];
    const secondArchive = second.packedPackages[index];
    if (!firstArchive || !secondArchive) {
      throw new Error(`missing archive in repeated pack at index ${index}`);
    }
    if (sha256File(firstArchive.archivePath) !== sha256File(secondArchive.archivePath)) {
      throw new Error(`${firstArchive.name} repeated pack produced different archive bytes`);
    }
  }
}

function readDistGraph(entryPath: string): string {
  const seen = new Set<string>();
  const parts: Array<string> = [];
  const visit = (file: string): void => {
    if (seen.has(file) || !existsSync(file)) {
      return;
    }
    seen.add(file);
    const source = readFileSync(file, "utf8");
    parts.push(source);
    for (const match of source.matchAll(/from "(\.\/[^"]+)"/g)) {
      if (match[1] !== undefined) {
        visit(join(dirname(file), match[1]));
      }
    }
  };
  visit(entryPath);
  return parts.join("\n");
}

function assertCssAndParserGraphs(repoRoot: string) {
  // A shared module (the Markdown content path) may be emitted as a stable
  // `dist/chunks/*` file that the public entry re-exports. The proof is about
  // the transitive direct-entry graph, so follow relative imports one level
  // at a time instead of assuming each public file is self-contained.

  const graphs = {
    svelte: {
      button: readFileSync(
        join(repoRoot, "packages/svelte/components/dist/Button.client.js"),
        "utf8",
      ),
      select: readFileSync(
        join(repoRoot, "packages/svelte/components/dist/Select.client.js"),
        "utf8",
      ),
      markdownMessage: readDistGraph(
        join(repoRoot, "packages/svelte/components/dist/AgentMessage.client.js"),
      ),
      markdownEditor: readDistGraph(
        join(repoRoot, "packages/svelte/components/dist/MarkdownEditor.client.js"),
      ),
      root: readFileSync(join(repoRoot, "packages/svelte/components/dist/index.client.js"), "utf8"),
    },
    react: {
      button: readFileSync(join(repoRoot, "packages/react/components/dist/Button.js"), "utf8"),
      select: readFileSync(join(repoRoot, "packages/react/components/dist/Select.js"), "utf8"),
      markdownMessage: readDistGraph(
        join(repoRoot, "packages/react/components/dist/AgentMessage.js"),
      ),
      markdownEditor: readDistGraph(
        join(repoRoot, "packages/react/components/dist/MarkdownEditor.js"),
      ),
      root: readFileSync(join(repoRoot, "packages/react/components/dist/index.js"), "utf8"),
    },
  };
  for (const [framework, graph] of Object.entries(graphs)) {
    const styleStem = framework === "svelte" ? "poodle-core/styles/" : "poodle-core/styles/";
    if (
      !graph.button.includes(`${styleStem}button.css`) ||
      !graph.select.includes(`${styleStem}select.css`)
    ) {
      throw new Error(`${framework} direct control graph omitted its core-owned stylesheet`);
    }
    if (
      !graph.markdownMessage.includes(`${styleStem}agent-message.css`) ||
      !graph.markdownEditor.includes(`${styleStem}markdown-editor.css`)
    ) {
      throw new Error(`${framework} markdown graph omitted its core-owned stylesheet`);
    }
    if (
      graph.button.includes("marked") ||
      graph.select.includes("marked") ||
      graph.root.includes("marked")
    ) {
      throw new Error(`${framework} ordinary control/root graph reached the markdown parser`);
    }
    if (
      !graph.markdownMessage.includes('from "marked"') ||
      !graph.markdownEditor.includes('from "marked"')
    ) {
      throw new Error(`${framework} markdown graph lost its explicit marked edge`);
    }
  }
  return {
    svelte: {
      button: "button.css",
      select: "select.css",
      markdown: ["agent-message.css", "markdown-editor.css"],
    },
    react: {
      button: "button.css",
      select: "select.css",
      markdown: ["agent-message.css", "markdown-editor.css"],
    },
    ordinaryParserImport: false,
    markdownParserImport: true,
  };
}

async function inspectPackedPackages({
  repoRoot,
  exactSourceCommit,
  packedPackages,
}: {
  repoRoot: string;
  exactSourceCommit: string;
  packedPackages: ReadonlyArray<PackedPackage>;
}) {
  const packedBoundaries = new Map<string, PackedBoundaryEvidence>();
  const packedBuildReceiptHashes = new Map<string, string>();
  const packedNoticeHashes = new Map<string, string>();
  for (const packedPackage of packedPackages) {
    const archiveEntries = (await runCapture(["tar", "-tzf", packedPackage.archivePath], repoRoot))
      .split("\n")
      .filter(Boolean)
      .map(normalizeArchiveEntry);
    packedBoundaries.set(
      packedPackage.name,
      inspectPackedBoundary(packedPackage, packedPackage.manifest, archiveEntries),
    );
    const receiptText = await runCapture(
      ["tar", "-xOf", packedPackage.archivePath, "package/dist/.poodle-build.json"],
      repoRoot,
    );
    const receipt = parseObject(receiptText, `${packedPackage.name} build receipt`);
    if (receipt.sourceCommit !== exactSourceCommit) {
      throw new Error(
        `${packedPackage.name} build receipt points at ${receipt.sourceCommit ?? "missing"}, not ${exactSourceCommit}`,
      );
    }
    if (
      receiptText.includes(repoRoot) ||
      receiptText.includes("timestamp") ||
      /\d{4}-\d{2}-\d{2}T/.test(receiptText)
    ) {
      throw new Error(`${packedPackage.name} build receipt contains a path or timestamp`);
    }
    packedBuildReceiptHashes.set(
      packedPackage.name,
      createHash("sha256").update(receiptText).digest("hex"),
    );
    if (packedPackage.name === "@inflatable-cookie/poodle-core") {
      const noticeText = await runCapture(
        ["tar", "-xOf", packedPackage.archivePath, "package/THIRD_PARTY_NOTICES.md"],
        repoRoot,
      );
      packedNoticeHashes.set(
        packedPackage.name,
        createHash("sha256").update(noticeText).digest("hex"),
      );
    }
  }
  return { packedBoundaries, packedBuildReceiptHashes, packedNoticeHashes };
}

export async function provePackRepeatability({
  repoRoot,
  runRoot,
  exactSourceCommit,
  archiveCertificate,
}: {
  repoRoot: string;
  runRoot: string;
  exactSourceCommit: string;
  archiveCertificate: boolean;
}) {
  const packRoot = join(runRoot, "packs");
  const firstPackRoot = join(packRoot, "first");
  const secondPackRoot = join(packRoot, "second");
  mkdirSync(firstPackRoot, { recursive: true });
  mkdirSync(secondPackRoot);

  const packageManifests = readPackageManifests(repoRoot);
  const first = await buildAndPack({ repoRoot, destination: firstPackRoot, packageManifests });
  // Archive certificates install the single archive set that publish will use.
  const second = archiveCertificate
    ? first
    : await buildAndPack({ repoRoot, destination: secondPackRoot, packageManifests });
  if (!archiveCertificate) {
    assertRepeatable(first, second);
  }

  const { packedPackages } = second;
  const cssParserProof = assertCssAndParserGraphs(repoRoot);
  const archiveEvidence = await inspectPackedPackages({
    repoRoot,
    exactSourceCommit,
    packedPackages,
  });
  return {
    packedPackages,
    cssParserProof,
    ...archiveEvidence,
    repeatability: {
      buildPasses: archiveCertificate ? 1 : 2,
      packPasses: archiveCertificate ? 1 : 2,
      distInventoriesEqual: true,
      archiveBytesEqual: true,
      firstDistInventorySha256: createHash("sha256")
        .update(JSON.stringify(first.distInventories))
        .digest("hex"),
      secondDistInventorySha256: createHash("sha256")
        .update(JSON.stringify(second.distInventories))
        .digest("hex"),
    },
  };
}
