/** Shared lockstep release surfaces and Cargo lockfile version handling. */

export const LOCKSTEP_JS_MANIFEST_PATHS = [
  "package.json",
  "packages/core/package.json",
  "packages/svelte/components/package.json",
  "packages/react/components/package.json",
] as const;

export const LOCKSTEP_CARGO_MANIFEST_PATHS = [
  "packages/codegen/Cargo.toml",
  "packages/contracts/adapter/Cargo.toml",
  "packages/contracts/components/Cargo.toml",
  "packages/contracts/conformance/Cargo.toml",
  "packages/contracts/events/Cargo.toml",
  "packages/contracts/headless/Cargo.toml",
  "packages/contracts/ir/Cargo.toml",
  "packages/contracts/layout/Cargo.toml",
  "packages/contracts/markdown/Cargo.toml",
  "packages/contracts/node/Cargo.toml",
  "packages/contracts/style/Cargo.toml",
  "packages/contracts/tokens/Cargo.toml",
  "packages/gpui/adapter/Cargo.toml",
  "packages/gpui/node-backend/Cargo.toml",
  "packages/gpui/preview/Cargo.toml",
  "packages/render/Cargo.toml",
  "packages/specimens/Cargo.toml",
] as const;

export const LOCKSTEP_CARGO_LOCK_PATHS = [
  "packages/codegen/Cargo.lock",
  "packages/gpui/node-backend/Cargo.lock",
  "packages/gpui/preview/Cargo.lock",
] as const;

/** The install-smoke lock records the linked Svelte package's core range. */
export const SVELTE_SMOKE_LOCK_PATH = "packages/svelte/install-smoke/bun.lock";

export const CHANGELOG_PATH = "CHANGELOG.md";

/** The reference-link definition binding a changelog release to its notes. */
export function changelogLinkLine(version: string): string {
  return `[${version}]: docs/release-notes/${version}.md`;
}

/**
 * Append the target version's changelog link at the end of `CHANGELOG.md`,
 * after the existing link definitions. A line already present is left as is;
 * a conflicting definition for the target fails naming the expected link.
 */
export function updateChangelogLinkText(text: string, targetVersion: string): string {
  const expected = changelogLinkLine(targetVersion);
  const existing = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith(`[${targetVersion}]:`));
  if (existing.some((line) => line === expected)) {
    return text;
  }
  if (existing.length > 0) {
    throw new Error(
      `${CHANGELOG_PATH} already defines ${existing[0]}; release bump requires the changelog link ${expected}`,
    );
  }
  const base = text === "" || text.endsWith("\n") ? text : `${text}\n`;
  return `${base}${expected}\n`;
}

function smokeLockEntry(range: string): string {
  return `"@inflatable-cookie/poodle-core": "${range}"`;
}

/** Move that one recorded range; every other byte of the lock stays. */
export function updateSmokeLockText(
  text: string,
  sourceRange: string,
  targetRange: string,
): string {
  if (!text.includes(smokeLockEntry(sourceRange))) {
    throw new Error(`${SVELTE_SMOKE_LOCK_PATH} must record poodle-core as ${sourceRange}`);
  }
  return text.replaceAll(smokeLockEntry(sourceRange), smokeLockEntry(targetRange));
}

export type CargoPackageIdentity = { name: string; version: string };
export type UpdatedCargoManifest = { text: string; name: string };

type TomlValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<TomlValue>
  | { [key: string]: TomlValue };
type TomlTable = { [key: string]: TomlValue };

function isTable(value: unknown): value is TomlTable {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseCargoToml(text: string, label: string): TomlTable {
  let parsed: unknown;
  try {
    parsed = Bun.TOML.parse(text);
  } catch (error) {
    throw new Error(`${label} has invalid TOML`, { cause: error });
  }
  if (!isTable(parsed)) {
    throw new Error(`${label} must parse to a TOML table`);
  }
  return parsed;
}

function readPackageIdentity(value: unknown, label: string): CargoPackageIdentity {
  if (
    !isTable(value) ||
    typeof value.name !== "string" ||
    !value.name ||
    typeof value.version !== "string" ||
    !value.version
  ) {
    throw new Error(`${label} must declare package name and version`);
  }
  return { name: value.name, version: value.version };
}

export function cargoPackageIdentity(text: string, label: string): CargoPackageIdentity {
  const document = parseCargoToml(text, label);
  return readPackageIdentity(document.package, `${label} [package]`);
}

export function updateCargoManifestText(
  text: string,
  path: string,
  sourceVersion: string,
  targetVersion: string,
): UpdatedCargoManifest {
  const identity = cargoPackageIdentity(text, path);
  if (identity.version !== sourceVersion) {
    throw new Error(`${path} must be at ${sourceVersion}, found ${identity.version}`);
  }
  const lines = text.split("\n");
  let section = "";
  let packageVersions = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) {
      continue;
    }
    if (/^\s*\[\[/.test(line)) {
      section = "";
      continue;
    }
    const table = /^\s*\[([^\]]+)\]\s*(?:#.*)?$/.exec(line);
    if (table?.[1] !== undefined) {
      section = table[1];
      continue;
    }
    if (section === "package") {
      const version = /^(\s*version\s*=\s*)"([^"]+)"(\s*(?:#.*)?)$/.exec(line);
      if (version) {
        if (version[2] !== sourceVersion) {
          throw new Error(`${path} package version must be ${sourceVersion}, found ${version[2]}`);
        }
        lines[index] = `${version[1]}"${targetVersion}"${version[3]}`;
        packageVersions += 1;
      }
    }
    const dependency = /^(\s*poodle-[A-Za-z0-9_-]+\s*=\s*\{)(.*)(\}\s*(?:#.*)?)$/.exec(line);
    const depAttrs = dependency?.[2];
    if (!dependency || depAttrs === undefined || !/\bpath\s*=\s*"[^"]+"/.test(depAttrs)) {
      continue;
    }
    const version = /\bversion\s*=\s*"([^"]+)"/.exec(depAttrs);
    if (!version) {
      continue;
    }
    if (version[1] !== sourceVersion) {
      throw new Error(
        `${path} internal path dependency must be ${sourceVersion}, found ${version[1]}`,
      );
    }
    const attrs = depAttrs.replace(/\bversion\s*=\s*"[^"]+"/, `version = "${targetVersion}"`);
    lines[index] = `${dependency[1]}${attrs}${dependency[3]}`;
  }
  if (packageVersions !== 1) {
    throw new Error(`${path} must have exactly one [package] version`);
  }
  return { text: lines.join("\n"), name: identity.name };
}

type CargoLockBlock = CargoPackageIdentity & {
  source: string | null;
  start: number;
  end: number;
};

function cargoLockBlocks(text: string, label: string): Array<CargoLockBlock> {
  const document = parseCargoToml(text, label);
  const packages = document.package;
  if (!Array.isArray(packages) || packages.length === 0) {
    throw new Error(`${label} has no Cargo package entries`);
  }
  // Locate the original text only for edits that must preserve lockfile formatting.
  const starts = [
    ...text.matchAll(
      /^[ \t]*\[\[[ \t]*(?:package|"package"|'package')[ \t]*\]\][ \t]*(?:#[^\r\n]*)?\r?$/gm,
    ),
  ].map((match) => match.index);
  if (starts.length !== packages.length) {
    throw new Error(`${label} package entries cannot be located for a version edit`);
  }
  return packages.map((entry: unknown, index) => {
    const identity = readPackageIdentity(entry, `${label} package entry ${index + 1}`);
    const source = isTable(entry) ? entry.source : undefined;
    if (source !== undefined && typeof source !== "string") {
      throw new Error(`${label} package ${identity.name} has an invalid source`);
    }
    const start = starts[index];
    if (start === undefined) {
      throw new Error(`${label} package ${identity.name} start offset is missing`);
    }
    return { ...identity, source: source ?? null, start, end: starts[index + 1] ?? text.length };
  });
}

const LOCK_VERSION_LINE =
  /^([ \t]*version[ \t]*=[ \t]*)(["'])([^"']+)\2([ \t]*(?:#[^\r\n]*)?\r?)$/m;

function rewriteLockDependencyVersions(
  block: string,
  crateNames: ReadonlySet<string>,
  sourceVersion: string,
  targetVersion: string,
): string {
  return block.replaceAll(
    /"(poodle-[A-Za-z0-9_-]+)( [^"]+)?"/g,
    (whole, name: string, suffix: string | undefined = "") => {
      if (!crateNames.has(name) || !suffix.startsWith(" ")) {
        return whole;
      }
      const tail = suffix.slice(1);
      const versionPrefix = `${sourceVersion} `;
      const targetPrefix = `${targetVersion} `;
      if (tail === sourceVersion) {
        return `"${name} ${targetVersion}"`;
      }
      if (tail === targetVersion) {
        return whole;
      }
      if (tail.startsWith(versionPrefix)) {
        return `"${name} ${targetVersion}${tail.slice(sourceVersion.length)}"`;
      }
      if (tail.startsWith(targetPrefix)) {
        return whole;
      }
      throw new Error(`Cargo.lock dependency ${name} carries unexpected version ${tail}`);
    },
  );
}

/** Update only local Poodle package versions and their explicitly versioned lock references. */
export function updateCargoLockText(
  text: string,
  crateNames: ReadonlySet<string>,
  sourceVersion: string,
  targetVersion: string,
  label: string,
): string {
  let next = "";
  let cursor = 0;
  let changedPackages = 0;
  for (const entry of cargoLockBlocks(text, label)) {
    next += text.slice(cursor, entry.start);
    let block = text.slice(entry.start, entry.end);
    if (crateNames.has(entry.name) && entry.source === null) {
      if (entry.version !== sourceVersion) {
        throw new Error(
          `${label} requires local ${entry.name} at ${sourceVersion}, found ${entry.version}`,
        );
      }
      if (LOCK_VERSION_LINE.exec(block)?.[3] !== sourceVersion) {
        throw new Error(`${label} has no version line for ${entry.name}`);
      }
      block = block.replace(
        LOCK_VERSION_LINE,
        (_line, prefix, quote, _version, suffix) =>
          `${prefix}${quote}${targetVersion}${quote}${suffix}`,
      );
      block = rewriteLockDependencyVersions(block, crateNames, sourceVersion, targetVersion);
      changedPackages += 1;
    } else if (entry.name.startsWith("poodle-") && entry.source === null) {
      throw new Error(`${label} contains unrecognized local Poodle crate ${entry.name}`);
    }
    next += block;
    cursor = entry.end;
  }
  next += text.slice(cursor);
  if (changedPackages === 0) {
    throw new Error(`${label} contains no local Poodle crates to bump`);
  }
  return next;
}

/** Prove two Cargo locks differ only by the coordinated local Poodle version transition. */
export function assertCargoLockVersionTransition(
  before: string,
  after: string,
  crateNames: ReadonlySet<string>,
  sourceVersion: string,
  targetVersion: string,
  label: string,
): void {
  const beforeBlocks = cargoLockBlocks(before, `${label} base`);
  const afterBlocks = cargoLockBlocks(after, `${label} candidate`);
  const beforeLocal = beforeBlocks.filter(
    (entry) => crateNames.has(entry.name) && entry.source === null,
  );
  const afterLocal = afterBlocks.filter(
    (entry) => crateNames.has(entry.name) && entry.source === null,
  );
  if (beforeLocal.length === 0 || beforeLocal.length !== afterLocal.length) {
    throw new Error(`${label} must retain its local Poodle package set`);
  }
  const beforeNames = beforeLocal.map(({ name }) => name).sort();
  const afterNames = afterLocal.map(({ name }) => name).sort();
  if (beforeNames.some((name, index) => name !== afterNames[index])) {
    throw new Error(`${label} must retain its local Poodle package identities`);
  }
  for (const entry of beforeLocal) {
    if (entry.version !== sourceVersion) {
      throw new Error(
        `${label} base requires local ${entry.name} at ${sourceVersion}, found ${entry.version}`,
      );
    }
  }
  for (const entry of afterLocal) {
    if (entry.version !== targetVersion) {
      throw new Error(
        `${label} candidate requires local ${entry.name} at ${targetVersion}, found ${entry.version}`,
      );
    }
  }

  const canonical = (
    text: string,
    entries: Array<CargoLockBlock>,
    expectedVersion: string,
  ): string => {
    let result = "";
    let cursor = 0;
    for (const entry of entries) {
      result += text.slice(cursor, entry.start);
      let block = text.slice(entry.start, entry.end);
      if (crateNames.has(entry.name) && entry.source === null) {
        block = block.replace(LOCK_VERSION_LINE, "$1$2<lockstep>$2$4");
        block = block.replaceAll(
          /"(poodle-[A-Za-z0-9_-]+) ([^"]+)"/g,
          (whole, name: string, suffix: string) => {
            if (!crateNames.has(name)) {
              return whole;
            }
            const version = suffix.split(" ", 1)[0];
            if (version !== expectedVersion) {
              throw new Error(
                `${label} dependency ${name} must be ${expectedVersion}, found ${suffix}`,
              );
            }
            return `"${name} <lockstep>${suffix.slice(version.length)}"`;
          },
        );
      }
      result += block;
      cursor = entry.end;
    }
    return result + text.slice(cursor);
  };
  if (
    canonical(before, beforeBlocks, sourceVersion) !== canonical(after, afterBlocks, targetVersion)
  ) {
    throw new Error(`${label} contains changes beyond local Poodle version entries`);
  }
}

export function semverTuple(version: string): [number, number, number] | null {
  const match = /^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  return match ? [0, Number(match[1]), Number(match[2])] : null;
}

export function comparePreOneVersions(left: string, right: string): number {
  const a = semverTuple(left);
  const b = semverTuple(right);
  if (!a || !b) {
    throw new Error(`expected pre-1.0 X.Y.Z versions, received ${left} and ${right}`);
  }
  return a[1] - b[1] || a[2] - b[2];
}
