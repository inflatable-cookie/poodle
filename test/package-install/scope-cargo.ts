import {
  LOCKSTEP_CARGO_LOCK_PATHS,
  LOCKSTEP_CARGO_MANIFEST_PATHS,
  assertCargoLockVersionTransition,
  cargoPackageIdentity,
} from "../../scripts/release-versioning";
import { isDeepStrictEqual } from "node:util";
import { requireValue } from "../fixtures/require-value";

import { runCapture } from "./command";
import type { CandidatePolicy } from "./historical-scope";
import { gitShowFile, sortedUnique } from "./scope-git";

export function isCargoManifestOrLockPath(path: string): boolean {
  return (
    path === "Cargo.toml" ||
    path === "Cargo.lock" ||
    /^(?:packages|scripts)\/[^/]+(?:\/[^/]+)*\/Cargo\.(?:toml|lock)$/.test(path)
  );
}

function isCargoTomlPath(path: string): boolean {
  return isCargoManifestOrLockPath(path) && path.endsWith(".toml");
}

function looksLikeCargoManifest(text: string): boolean {
  return text.split(/\r?\n/).some((line) => /^\s*\[[^\]]+\]\s*(?:#.*)?$/.test(line));
}

function cargoTableName(line: string): string | null {
  const match = /^\s*\[([^\]]+)\]\s*(?:#.*)?$/.exec(line);
  return match?.[1]?.trim() ?? null;
}

function cargoBareKeyValue(line: string): { key: string; value: string } | null {
  const match = /^\s*([A-Za-z0-9_.-]+)\s*=\s*(.*?)\s*(?:#.*)?$/.exec(line);
  if (match?.[1] === undefined || match[2] === undefined) {
    return null;
  }
  return { key: match[1], value: match[2].trim() };
}

function isPackageVersionSection(section: string): boolean {
  return section === "package" || section === "workspace.package";
}

function isPatchOrReplaceSection(section: string): boolean {
  return (
    section === "patch" ||
    section === "replace" ||
    section.startsWith("patch.") ||
    section.startsWith("replace.")
  );
}

function cargoSectionKey(text: string, section: string, key: string): string | undefined {
  let current = "";
  for (const line of text.split(/\r?\n/)) {
    const name = cargoTableName(line);
    if (name !== null) {
      current = name;
      continue;
    }
    if (current !== section) {
      continue;
    }
    const kv = cargoBareKeyValue(line);
    if (kv?.key === key) {
      return kv.value;
    }
  }
  return undefined;
}

function cargoPackageVersionSignal(text: string): string {
  return JSON.stringify({
    packageVersion:
      cargoSectionKey(text, "package", "version") ??
      cargoSectionKey(text, "package", "version.workspace"),
    workspacePackageVersion:
      cargoSectionKey(text, "workspace.package", "version") ??
      cargoSectionKey(text, "workspace.package", "version.workspace"),
  });
}

function unquoteTomlValue(value: string): string {
  return value.replace(/^"(.*)"$/, "$1");
}

function hasInlineTransportKey(line: string): boolean {
  return /(?:^|\{|,)\s*(?:source|registry)\s*=/.test(line);
}

function cargoTransportFingerprint(text: string): string {
  const parts: Array<string> = [];
  let section = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const name = cargoTableName(line);
    if (name !== null) {
      section = name;
      if (isPatchOrReplaceSection(section)) {
        parts.push(`[${section}]`);
      }
      continue;
    }
    if (isPatchOrReplaceSection(section)) {
      parts.push(`${section}|${line}`);
      continue;
    }
    const kv = cargoBareKeyValue(line);
    if (
      isPackageVersionSection(section) &&
      kv &&
      (kv.key === "publish" || kv.key === "registry" || kv.key === "source")
    ) {
      parts.push(`${section}|${kv.key}=${kv.value}`);
      continue;
    }
    if (!isPackageVersionSection(section) && hasInlineTransportKey(line)) {
      parts.push(`${section}|${line}`);
    }
  }
  return parts.sort().join("\n");
}

function isEffectivelyPublishable(text: string): boolean {
  const publish =
    cargoSectionKey(text, "package", "publish") ??
    cargoSectionKey(text, "workspace.package", "publish");
  return publish === undefined || unquoteTomlValue(publish) !== "false";
}

function newManifestHasDisallowedTransport(text: string): boolean {
  const allowed = new Set(["package|publish=false", "workspace.package|publish=false"]);
  const fingerprint = cargoTransportFingerprint(text);
  if (fingerprint.length === 0) {
    return false;
  }
  return fingerprint.split("\n").some((part) => !allowed.has(part));
}

function ordinaryCargoForbiddenLabels(before: string | null, after: string | null): Array<string> {
  // Dependency changes may remove local paths from a crate's graph. Compare
  // package identity and transport separately so that cleanup stays ordinary.
  const labels: Array<string> = [];
  if (before !== null && after !== null) {
    if (cargoPackageVersionSignal(before) !== cargoPackageVersionSignal(after)) {
      labels.push("version");
    }
    if (cargoTransportFingerprint(before) !== cargoTransportFingerprint(after)) {
      labels.push("registry");
    }
    return [...new Set(labels)];
  }
  if (
    after !== null &&
    (isEffectivelyPublishable(after) || newManifestHasDisallowedTransport(after))
  ) {
    labels.push("registry");
  }
  return labels;
}

export async function ordinaryCargoForbiddenSurfaces(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
): Promise<Array<{ path: string; surface: string }>> {
  const forbidden: Array<{ path: string; surface: string }> = [];
  for (const path of changedPaths) {
    if (!isCargoTomlPath(path)) {
      continue;
    }
    const before = await gitShowFile(checkoutRoot, requiredBaseCommit, path);
    const after = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (
      (before !== null && !looksLikeCargoManifest(before)) ||
      (after !== null && !looksLikeCargoManifest(after))
    ) {
      throw new Error(`certification scope rejected unparsable Cargo manifest: ${path}`);
    }
    for (const surface of ordinaryCargoForbiddenLabels(before, after)) {
      forbidden.push({ path, surface });
    }
  }
  return forbidden;
}

export function cargoSectionForLine(text: string, lineNumber: number): string {
  let section = "";
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const match = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (match?.[1] !== undefined) {
      section = match[1];
    }
    if (index + 1 === lineNumber) {
      return section;
    }
  }
  return section;
}

type CargoDiffLine = { line: string; lineNumber: number };

export function parseCargoDiffLines(diff: string) {
  let nextLineNumber = 0;
  const added: Array<CargoDiffLine> = [];
  const removed: Array<string> = [];
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      nextLineNumber = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("+++") || line.startsWith("---")) {
      continue;
    }
    if (line.startsWith("+")) {
      added.push({ line: line.slice(1), lineNumber: nextLineNumber });
      nextLineNumber += 1;
      continue;
    }
    if (line.startsWith("-")) {
      removed.push(line.slice(1));
      continue;
    }
    if (line.startsWith(" ")) {
      nextLineNumber += 1;
    }
  }
  return { added, removed };
}

const INLINE_CARGO_REQUIREMENT_SECTIONS = new Set([
  "dependencies",
  "dev-dependencies",
  "build-dependencies",
]);

type InlineCargoRequirement = {
  section: string;
  name: string;
  version: string | null;
  path: string | null;
  fields: CargoTomlTable;
};

type CargoTomlValue = string | number | boolean | null | Array<CargoTomlValue> | CargoTomlTable;
type CargoTomlTable = { [key: string]: CargoTomlValue };

function isCargoTomlValue(value: unknown): value is CargoTomlValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isCargoTomlValue);
  }
  return isCargoTomlTable(value);
}

function isCargoTomlTable(value: unknown): value is CargoTomlTable {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.values(value).every(isCargoTomlValue)
  );
}

function parseInlineCargoRequirement(line: string): Omit<InlineCargoRequirement, "section"> | null {
  const match = /^\s*(poodle-[A-Za-z0-9_-]+)\s*=\s*\{/.exec(line);
  if (match?.[1] === undefined) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = Bun.TOML.parse(`[candidate-dependencies]\n${line}`);
  } catch {
    return null;
  }
  if (!isCargoTomlTable(parsed) || !isCargoTomlTable(parsed["candidate-dependencies"])) {
    return null;
  }
  const fields = parsed["candidate-dependencies"][match[1]];
  if (!isCargoTomlTable(fields)) {
    return null;
  }

  return {
    name: match[1],
    version: typeof fields.version === "string" ? fields.version : null,
    path: typeof fields.path === "string" ? fields.path : null,
    fields,
  };
}

type CandidateCargoRequirement = {
  name: string;
  path: string;
  fields: CargoTomlTable;
};

function parseCandidateCargoRequirement(
  line: string,
  version: string,
): CandidateCargoRequirement | null {
  const requirement = parseInlineCargoRequirement(line);
  if (requirement?.version !== version || requirement.path === null) {
    return null;
  }
  return { name: requirement.name, path: requirement.path, fields: requirement.fields };
}

function cargoRequirementFieldsWithoutIdentity(fields: CargoTomlTable): CargoTomlTable {
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => key !== "version" && key !== "path"),
  );
}

function hasInlineCargoTransportKey(line: string): boolean {
  const requirement = parseInlineCargoRequirement(line);
  return (
    requirement !== null &&
    ["source", "registry", "registry-index", "git", "branch", "tag", "rev"].some((key) =>
      Object.hasOwn(requirement.fields, key),
    )
  );
}

/**
 * Every intra-repository Poodle requirement a Cargo manifest carries, keyed by
 * owning dependency section and crate name. Version-carrying requirements must
 * move `sourceVersion` -> `targetVersion`; path-only requirements must stay
 * byte-identical in identity. The section is part of the key because Cargo
 * legalises the same crate in more than one dependency table, and a
 * name-only key would let a correct later `[dev-dependencies]` entry shadow a
 * stale runtime `[dependencies]` entry.
 */
export function cargoIntraRepoRequirements(text: string): Map<string, InlineCargoRequirement> {
  const requirements = new Map<string, InlineCargoRequirement>();
  let section = "";
  for (const raw of text.split(/\r?\n/)) {
    const table = cargoTableName(raw);
    if (table !== null) {
      section = table;
      continue;
    }
    if (!INLINE_CARGO_REQUIREMENT_SECTIONS.has(section)) {
      continue;
    }
    const requirement = parseInlineCargoRequirement(raw);
    if (!requirement) {
      continue;
    }
    const key = `${section}:${requirement.name}`;
    if (requirements.has(key)) {
      throw new Error(
        `candidate scope rejected duplicate intra-repository Cargo requirement ${requirement.name} in [${section}]`,
      );
    }
    requirements.set(key, { section, ...requirement });
  }
  return requirements;
}

export async function assertCandidateCargoManifestHonesty(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
  policy: Pick<CandidatePolicy, "sourceVersion" | "targetVersion" | "cargoManifestPaths">,
): Promise<void> {
  const cargoPaths = policy.cargoManifestPaths;
  for (const path of cargoPaths) {
    if (!changedPaths.includes(path)) {
      continue;
    }
    const baseText = await runCapture(
      ["git", "show", `${requiredBaseCommit}:${path}`],
      checkoutRoot,
    );
    const sourceText = await runCapture(["git", "show", `${sourceCommit}:${path}`], checkoutRoot);
    const beforePackage = cargoPackageIdentity(baseText, path);
    const afterPackage = cargoPackageIdentity(sourceText, path);
    if (beforePackage.name !== afterPackage.name) {
      throw new Error(`candidate scope rejected renamed Cargo package in ${path}`);
    }
    const diff = await runCapture(
      ["git", "diff", "--no-ext-diff", "--unified=0", requiredBaseCommit, sourceCommit, "--", path],
      checkoutRoot,
    );
    const { added, removed } = parseCargoDiffLines(diff);
    const changedLineText = [...removed, ...added.map(({ line }) => line)];
    const transportLines = changedLineText.filter(
      (line) =>
        /^\s*(?:publish|registry|source)\s*=/.test(line) ||
        /^\s*\[(?:patch|replace)(?:\.|\])/.test(line) ||
        hasInlineCargoTransportKey(line),
    );
    if (transportLines.length > 0) {
      throw new Error(
        `candidate scope rejected Cargo publication/registry/source content in ${path}: ${transportLines.join(", ")}`,
      );
    }
    if (removed.length !== added.length) {
      throw new Error(
        `candidate scope rejected unpaired Cargo manifest content in ${path}; only version and exact intra-repository Poodle requirements may change`,
      );
    }
    for (const [index, oldLine] of removed.entries()) {
      const { line: newLine, lineNumber } = requireValue(
        added[index],
        `added Cargo line ${index + 1} in ${path}`,
      );
      const section = cargoSectionForLine(sourceText, lineNumber);
      const packageVersionChange =
        section === "package" &&
        oldLine === `version = "${policy.sourceVersion}"` &&
        newLine === `version = "${policy.targetVersion}"`;
      const oldRequirement = parseCandidateCargoRequirement(oldLine, policy.sourceVersion);
      const newRequirement = parseCandidateCargoRequirement(newLine, policy.targetVersion);
      const dependencyVersionChange =
        INLINE_CARGO_REQUIREMENT_SECTIONS.has(section) &&
        oldRequirement !== null &&
        newRequirement !== null &&
        oldRequirement.name === newRequirement.name &&
        oldRequirement.path === newRequirement.path &&
        isDeepStrictEqual(
          cargoRequirementFieldsWithoutIdentity(oldRequirement.fields),
          cargoRequirementFieldsWithoutIdentity(newRequirement.fields),
        );
      if (!packageVersionChange && !dependencyVersionChange) {
        throw new Error(
          `candidate scope rejected unauthorized Cargo manifest change in ${path}: ${oldLine} -> ${newLine}; only [package] version and same-identity intra-repository Poodle requirement version changes may appear`,
        );
      }
    }
    if (beforePackage.version !== policy.sourceVersion) {
      throw new Error(
        `candidate scope requires ${path} to begin at version ${policy.sourceVersion}`,
      );
    }
    if (afterPackage.version !== policy.targetVersion) {
      throw new Error(`candidate scope requires ${path} package version ${policy.targetVersion}`);
    }
    const beforeRequirements = cargoIntraRepoRequirements(baseText);
    const afterRequirements = cargoIntraRepoRequirements(sourceText);
    for (const key of sortedUnique([...beforeRequirements.keys(), ...afterRequirements.keys()])) {
      const beforeRequirement = beforeRequirements.get(key);
      const afterRequirement = afterRequirements.get(key);
      const { section, name } = requireValue(
        beforeRequirement ?? afterRequirement,
        `dependency at ${key}`,
      );
      if (!beforeRequirement || !afterRequirement) {
        throw new Error(
          `candidate scope rejected added or removed intra-repository Cargo requirement ${name} in [${section}] of ${path}`,
        );
      }
      if (beforeRequirement.path !== afterRequirement.path) {
        throw new Error(
          `candidate scope rejected retargeted intra-repository Cargo requirement ${name} in [${section}] of ${path}`,
        );
      }
      if (afterRequirement.version === null) {
        if (beforeRequirement.version !== null) {
          throw new Error(
            `candidate scope rejected version removal from intra-repository Cargo requirement ${name} in [${section}] of ${path}`,
          );
        }
        continue;
      }
      if (
        beforeRequirement.version !== policy.sourceVersion ||
        afterRequirement.version !== policy.targetVersion
      ) {
        throw new Error(
          `candidate scope requires intra-repository Cargo requirement ${name} in [${section}] of ${path} to move ${policy.sourceVersion} -> ${policy.targetVersion}, found ${beforeRequirement.version} -> ${afterRequirement.version}`,
        );
      }
    }
  }
}

/** Require every tracked Cargo lock to carry only the same local crate transition. */
export async function assertCandidateCargoLockHonesty(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
  sourceVersion: string,
  targetVersion: string,
): Promise<void> {
  const crateNames = new Set<string>();
  for (const path of LOCKSTEP_CARGO_MANIFEST_PATHS) {
    const baseText = await gitShowFile(checkoutRoot, requiredBaseCommit, path);
    const sourceText = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (baseText === null || sourceText === null) {
      throw new Error(`candidate scope requires ${path} at both commits`);
    }
    const before = cargoPackageIdentity(baseText, path);
    const after = cargoPackageIdentity(sourceText, path);
    if (
      before.name !== after.name ||
      before.version !== sourceVersion ||
      after.version !== targetVersion
    ) {
      throw new Error(
        `candidate scope requires ${path} to carry the coordinated ${sourceVersion} -> ${targetVersion} transition`,
      );
    }
    crateNames.add(before.name);
  }
  for (const path of LOCKSTEP_CARGO_LOCK_PATHS) {
    if (!changedPaths.includes(path)) {
      throw new Error(`candidate scope requires coordinated Cargo lock update ${path}`);
    }
    const before = await gitShowFile(checkoutRoot, requiredBaseCommit, path);
    const after = await gitShowFile(checkoutRoot, sourceCommit, path);
    if (before === null || after === null) {
      throw new Error(`candidate scope requires ${path} at both commits`);
    }
    assertCargoLockVersionTransition(before, after, crateNames, sourceVersion, targetVersion, path);
  }
}
