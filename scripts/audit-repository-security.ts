import { existsSync, lstatSync, readFileSync, readlinkSync, statSync } from "node:fs";
import type { Stats } from "node:fs";
import { basename } from "node:path";
import {
  secretPatternHits,
  validateCargoLockSources,
  validateCargoManifestSources,
} from "./repository-security-policy.ts";

const errors: Array<string> = [];
const lifecycleHooks = new Set([
  "install",
  "postinstall",
  "postpack",
  "preinstall",
  "prepack",
  "prepare",
  "prepublish",
  "prepublishOnly",
]);
const sensitiveName =
  /(?:^|\/)(?:\.env(?:\..+)?|credentials?|secrets?)(?:$|\.)|\.(?:jks|kdbx|key|keystore|p12|pem|pfx)$/i;
const environmentExample = /(?:^|\/)\.env(?:\.[^/]+)?\.example$/;

const tracked = Bun.spawnSync(
  ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  {
    stdout: "pipe",
    stderr: "pipe",
  },
);
if (tracked.exitCode !== 0) {
  throw new Error("Unable to enumerate tracked files with git ls-files.");
}

const paths = new TextDecoder().decode(tracked.stdout).split("\0").filter(Boolean);

// Cargo.lock is ignored for library crates, but the codegen and GPUI graph
// lockfiles are reviewed source evidence even when a local checkout generated one
// before it was staged. Keep their exact Git pairs inside this audit surface.
for (const lockPath of [
  "packages/codegen/Cargo.lock",
  "packages/gpui/node-backend/Cargo.lock",
  "packages/gpui/preview/Cargo.lock",
]) {
  if (existsSync(lockPath) && !paths.includes(lockPath)) {
    paths.push(lockPath);
  }
}

for (const path of paths) {
  // `git ls-files --cached` includes paths deleted in an uncommitted change.
  // Audit the working tree that would be committed without crashing on them.
  // `lstatSync` describes the tracked entry itself, so a symlink is never
  // followed just to learn that it exists.
  let entry: Stats;
  try {
    entry = lstatSync(path);
  } catch {
    continue;
  }

  if (sensitiveName.test(path) && !environmentExample.test(path)) {
    errors.push(`${path}: credential-like filename is tracked`);
  }

  // A tracked symlink's link text is tracked content, so audit the link itself
  // instead of whatever it points at. `readFileSync` follows the link, and a
  // link to a directory (`.claude/skills/impeccable` ->
  // `.agents/skills/impeccable`) threw `EISDIR` and aborted the walk (g18.033).
  // Skipping symlinks would drop evidence, so only the target read is skipped
  // when the target is not a regular file.
  if (entry.isSymbolicLink()) {
    const linkText = readlinkSync(path);
    for (const label of secretPatternHits(linkText)) {
      errors.push(`${path}: symlink target contains a ${label} pattern`);
    }
    let target: Stats;
    try {
      target = statSync(path);
    } catch {
      // Dangling link: its text was audited above and there is no target to
      // read, so keep walking rather than throwing.
      continue;
    }
    if (!target.isFile()) {
      continue;
    }
  } else if (!entry.isFile()) {
    // A gitlink/submodule entry is a directory in the working tree; it has no
    // auditable file bytes.
    continue;
  }

  const bytes = readFileSync(path);
  if (bytes.includes(0)) {
    continue;
  }
  const source = bytes.toString("utf8");
  for (const label of secretPatternHits(source)) {
    errors.push(`${path}: contains a ${label} pattern`);
  }

  // `Cargo.toml.template` is the dual-dependency proof's manifest with one
  // placeholder path; it declares a real `gpui` requirement and must obey the
  // same source policy, or the proof could be quietly overridden.
  if (basename(path) === "Cargo.toml" || basename(path) === "Cargo.toml.template") {
    errors.push(...validateCargoManifestSources(path, source));
  }

  if (basename(path) === "Cargo.lock") {
    errors.push(...validateCargoLockSources(path, source));
  }

  if (basename(path) !== "package.json") {
    continue;
  }
  const rawManifest: unknown = JSON.parse(source);
  if (typeof rawManifest !== "object" || rawManifest === null || Array.isArray(rawManifest)) {
    errors.push(`${path}: package.json must be a JSON object`);
    continue;
  }
  const manifestMap = new Map<string, unknown>(Object.entries(rawManifest));
  const stringMap = (key: string): Record<string, string> | undefined => {
    const value = manifestMap.get(key);
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return undefined;
    }
    const entries: Array<[string, string]> = [];
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === "string") {
        entries.push([k, v]);
      }
    }
    return Object.fromEntries(entries);
  };
  for (const hook of Object.keys(stringMap("scripts") ?? {})) {
    if (lifecycleHooks.has(hook)) {
      errors.push(`${path}: declares lifecycle hook "${hook}"`);
    }
  }
  for (const dependencies of [
    stringMap("dependencies"),
    stringMap("devDependencies"),
    stringMap("optionalDependencies"),
    stringMap("peerDependencies"),
  ]) {
    for (const [name, source] of Object.entries(dependencies ?? {})) {
      if (/^(?:git\+|github:|https?:\/\/)/.test(source)) {
        errors.push(`${path}: dependency ${name} uses a remote source`);
      }
    }
  }
}

if (errors.length > 0) {
  throw new Error(errors.join("\n"));
}

console.log(
  `Security hygiene clean: ${paths.length} repository files, no credential patterns, lifecycle hooks, or remote dependencies.`,
);
