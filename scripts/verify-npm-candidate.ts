// g18.032 / spec 071: publish-time identity verification.
//
// Publish mode never rebuilds. It downloads the candidate archive set and
// verifies, before any npm mutation, that the manifest binds the tag, the
// source commit, the version, the exact package set from
// `packages/release-manifest.json`, and the SHA-256 of every tarball.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { readNpmPublicationAuthority } from "./npm-publication";

export type CandidateManifest = {
  schema: string;
  sourceCommit: string;
  version: string;
  packages: Array<{
    name: string;
    path: string;
    tarball: string;
    version: string;
    sha256: string;
  }>;
};

export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

type TarballIdentity = { name: string; version: string };

function parseTarballManifest(tarballPath: string): TarballIdentity {
  const child = Bun.spawnSync(["tar", "-xOf", tarballPath, "package/package.json"], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (child.exitCode !== 0) {
    throw new Error(`candidate tarball ${basename(tarballPath)} has no package/package.json`);
  }
  const manifest: unknown = JSON.parse(child.stdout.toString());
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("name" in manifest) ||
    !("version" in manifest) ||
    typeof manifest.name !== "string" ||
    typeof manifest.version !== "string"
  ) {
    throw new Error(`candidate tarball ${basename(tarballPath)} has no name/version`);
  }
  return { name: manifest.name, version: manifest.version };
}

function parseCandidateManifest(raw: unknown): CandidateManifest {
  if (
    typeof raw !== "object" ||
    raw === null ||
    !("schema" in raw) ||
    !("sourceCommit" in raw) ||
    !("version" in raw) ||
    !("packages" in raw) ||
    typeof raw.schema !== "string" ||
    typeof raw.sourceCommit !== "string" ||
    typeof raw.version !== "string" ||
    !Array.isArray(raw.packages)
  ) {
    throw new Error("candidate identity manifest is malformed");
  }
  const packages: CandidateManifest["packages"] = [];
  for (const rawItem of raw.packages) {
    const item: unknown = rawItem;
    if (
      typeof item !== "object" ||
      item === null ||
      !("name" in item) ||
      !("path" in item) ||
      !("version" in item) ||
      !("tarball" in item) ||
      !("sha256" in item) ||
      typeof item.name !== "string" ||
      typeof item.path !== "string" ||
      typeof item.version !== "string" ||
      typeof item.tarball !== "string" ||
      typeof item.sha256 !== "string"
    ) {
      throw new Error("candidate identity manifest package entry is malformed");
    }
    packages.push({
      name: item.name,
      path: item.path,
      version: item.version,
      tarball: item.tarball,
      sha256: item.sha256,
    });
  }
  return {
    schema: raw.schema,
    sourceCommit: raw.sourceCommit,
    version: raw.version,
    packages,
  };
}

export function verifyNpmCandidate(args: {
  root: string;
  manifestPath: string;
  archiveDir: string;
  tagVersion?: string;
  sourceCommit?: string;
}): CandidateManifest {
  if (!existsSync(args.manifestPath)) {
    throw new Error(`candidate identity manifest not found: ${args.manifestPath}`);
  }
  const manifest = parseCandidateManifest(JSON.parse(readFileSync(args.manifestPath, "utf8")));
  if (manifest.schema !== "poodle.npm-candidate.v1") {
    throw new Error(`unexpected candidate identity schema: ${manifest.schema}`);
  }
  if (args.tagVersion !== undefined && manifest.version !== args.tagVersion) {
    throw new Error(`candidate version ${manifest.version} does not match tag ${args.tagVersion}`);
  }
  if (args.sourceCommit !== undefined && manifest.sourceCommit !== args.sourceCommit) {
    throw new Error(
      `candidate source commit ${manifest.sourceCommit} does not match the tag commit ${args.sourceCommit}`,
    );
  }
  const authority = readNpmPublicationAuthority(args.root);
  const expected = new Map(authority.packages.map((entry) => [entry.name, entry.path]));
  if (manifest.packages.length !== authority.packages.length) {
    throw new Error(
      `candidate publishes ${manifest.packages.length} packages; release authority declares ${authority.packages.length}`,
    );
  }
  const seen = new Set<string>();
  for (const entry of manifest.packages) {
    if (seen.has(entry.name)) {
      throw new Error(`candidate manifest repeats ${entry.name}`);
    }
    seen.add(entry.name);
    const expectedPath = expected.get(entry.name);
    if (expectedPath === undefined) {
      throw new Error(`candidate publishes ${entry.name}, which is not in the release authority`);
    }
    if (entry.path !== expectedPath) {
      throw new Error(
        `candidate declares ${entry.name} at ${entry.path}, expected ${expectedPath}`,
      );
    }
    if (entry.version !== manifest.version) {
      throw new Error(
        `candidate ${entry.name} is ${entry.version}, expected lockstep ${manifest.version}`,
      );
    }
    const tarballPath = join(args.archiveDir, entry.tarball);
    if (basename(tarballPath) !== entry.tarball || !existsSync(tarballPath)) {
      throw new Error(`candidate tarball missing: ${entry.tarball}`);
    }
    const digest = sha256File(tarballPath);
    if (digest !== entry.sha256) {
      throw new Error(
        `candidate tarball ${entry.tarball} hash ${digest} does not match manifest ${entry.sha256}`,
      );
    }
    const packed = parseTarballManifest(tarballPath);
    if (packed.name !== entry.name || packed.version !== entry.version) {
      throw new Error(
        `candidate tarball ${entry.tarball} contains ${packed.name}@${packed.version}, expected ${entry.name}@${entry.version}`,
      );
    }
  }
  const stray = readdirSync(args.archiveDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".tgz"))
    .map((entry) => entry.name)
    .filter((name) => !manifest.packages.some((entry) => entry.tarball === name));
  if (stray.length > 0) {
    throw new Error(`candidate archive set carries unexpected tarballs: ${stray.join(", ")}`);
  }
  return manifest;
}

function cliValue(args: Array<string>, flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const root = resolve(cliValue(argv, "--root") ?? process.cwd());
  const manifestPath = resolve(
    cliValue(argv, "--manifest") ?? join(root, "release-artifacts/poodle-npm-candidate.json"),
  );
  const archiveDir = resolve(cliValue(argv, "--dir") ?? join(root, "release-artifacts"));
  const tagVersion = cliValue(argv, "--tag-version");
  const sourceCommit = cliValue(argv, "--source-commit");
  const manifest = verifyNpmCandidate({ root, manifestPath, archiveDir, tagVersion, sourceCommit });
  for (const entry of manifest.packages) {
    process.stdout.write(`${entry.name}@${entry.version} ${entry.sha256} ${entry.tarball}\n`);
  }
}
