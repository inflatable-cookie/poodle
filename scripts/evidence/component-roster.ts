import fs from "node:fs";
import path from "node:path";
import { canonicalComponents } from "../../packages/svelte/preview/src/generated/catalogue/catalogue";
import { assertPublicBarrelAgrees } from "../component-denominator";
import { read, ROOT } from "./repository";

export type LiveComponent = {
  name: string;
  slug: string;
  portable: boolean;
};

function isFile(root: string, relativePath: string): boolean {
  try {
    return fs.statSync(path.join(root, relativePath)).isFile();
  } catch {
    return false;
  }
}

export function toSlug(name: string): string {
  return name
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replaceAll(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();
}

function parseSvelteExports(source: string): Map<string, string> {
  const exports = new Map<string, string>();
  const pattern = /export\s*\{\s*default\s+as\s+(\w+)\s*\}\s+from\s+"\.\/([^"]+\.svelte)"/g;

  for (const match of source.matchAll(pattern)) {
    if (match[1] !== undefined && match[2] !== undefined) {
      exports.set(match[1], match[2]);
    }
  }

  return exports;
}

function parseReactExports(source: string): Map<string, string> {
  const exports = new Map<string, string>();
  const pattern = /export\s*\{([\s\S]*?)\}\s*from\s+"\.\/([^"]+)"/g;

  for (const match of source.matchAll(pattern)) {
    const block = match[1];
    const target = match[2];
    if (block === undefined || target === undefined) {
      continue;
    }
    const names = new Set(
      [...block.matchAll(/\b([A-Z][A-Za-z0-9]*)\b/g)].flatMap((entry) =>
        entry[1] !== undefined ? [entry[1]] : [],
      ),
    );
    for (const name of names) {
      exports.set(name, target);
    }
  }

  return exports;
}

export function parseSveltePublicExports(root: string): Map<string, string> {
  const exports = parseSvelteExports(read(root, "packages/svelte/components/src/index.ts"));
  for (const [name, source] of parseSvelteExports(
    read(root, "packages/svelte/components/src/markdown.ts"),
  )) {
    exports.set(name, source);
  }
  return exports;
}

export function parseReactPublicExports(root: string): Map<string, string> {
  const exports = parseReactExports(read(root, "packages/react/components/src/index.ts"));
  for (const [name, source] of parseReactExports(
    read(root, "packages/react/components/src/markdown.ts"),
  )) {
    exports.set(name, source);
  }
  return exports;
}

export function svelteExportBarrel(root: string, name: string): string {
  const markdown = parseSvelteExports(read(root, "packages/svelte/components/src/markdown.ts"));
  return markdown.has(name)
    ? "packages/svelte/components/src/markdown.ts"
    : "packages/svelte/components/src/index.ts";
}

export function reactExportBarrel(root: string, name: string): string {
  const markdown = parseReactExports(read(root, "packages/react/components/src/markdown.ts"));
  return markdown.has(name)
    ? "packages/react/components/src/markdown.ts"
    : "packages/react/components/src/index.ts";
}

export function resolveSourceFile(
  root: string,
  directory: string,
  sourcePath: string,
): string | undefined {
  const candidates = [
    sourcePath,
    `${sourcePath}.tsx`,
    `${sourcePath}.ts`,
    `${sourcePath}.jsx`,
    `${sourcePath}.js`,
  ];
  return candidates.find((candidate) => isFile(root, `${directory}/${candidate}`));
}

export function deriveLiveRoster(root = ROOT): Array<LiveComponent> {
  const svelteExports = parseSveltePublicExports(root);
  const canonicalByName = new Map(
    canonicalComponents.map((component) => [component.displayName, component]),
  );
  const entries = [...svelteExports.keys()].map((name) => ({
    name,
    slug: canonicalByName.get(name)?.slug ?? toSlug(name),
    portable: canonicalByName.has(name),
  }));

  // The expected public and portable counts come from the generated catalogue;
  // this is the agreement check that the barrel still carries exactly those
  // names plus the declared web-only supplement.
  assertPublicBarrelAgrees(entries.map((entry) => entry.name));

  return entries;
}
