import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { missingNoticeMarkers } from "./license-compliance-policy.ts";

type TomlValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<TomlValue>
  | { [key: string]: TomlValue };
type TomlTable = { [key: string]: TomlValue };
function table(value: unknown): value is TomlTable {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateCargoLicense(source: string, path: string): Array<string> {
  const manifest: unknown = Bun.TOML.parse(source);
  return table(manifest) && table(manifest.package) && manifest.package.license === "MIT"
    ? []
    : [`${path}: expected package license = "MIT"`];
}

export function validateDenyLicense(source: string, hasBzip2: boolean): Array<string> {
  const manifest: unknown = Bun.TOML.parse(source);
  const allow = table(manifest) && table(manifest.licenses) ? manifest.licenses.allow : undefined;
  if (!Array.isArray(allow) || !allow.every((item) => typeof item === "string")) {
    throw new Error("deny.toml: licenses.allow must be an array of strings");
  }
  return !hasBzip2 && allow.includes("bzip2-1.0.6")
    ? ["deny.toml: bzip2-1.0.6 is allowed, but no lockfile resolves it."]
    : [];
}

function main(): void {
  const errors: Array<string> = [];
  const list = Bun.spawnSync(["git", "ls-files", "-z"], {
    stdout: "pipe",
    stderr: "pipe",
  });

  if (list.exitCode !== 0) {
    throw new Error("Unable to enumerate tracked files with git ls-files.");
  }

  const paths = new TextDecoder().decode(list.stdout).split("\0").filter(Boolean);
  const packagePaths = paths.filter((path) => basename(path) === "package.json");
  const cargoPaths = paths.filter((path) => basename(path) === "Cargo.toml");
  const rootLicense = readFileSync("LICENSE", "utf8");

  for (const path of packagePaths) {
    const manifest: unknown = JSON.parse(readFileSync(path, "utf8"));
    const license =
      typeof manifest === "object" && manifest !== null && "license" in manifest
        ? manifest.license
        : undefined;
    const poodleRelease =
      typeof manifest === "object" && manifest !== null && "poodleRelease" in manifest
        ? manifest.poodleRelease
        : undefined;
    const publicIntent =
      typeof poodleRelease === "object" && poodleRelease !== null && "publicIntent" in poodleRelease
        ? poodleRelease.publicIntent
        : undefined;

    if (license !== "MIT") {
      errors.push(`${path}: expected license "MIT"`);
    }

    if (publicIntent !== true) {
      continue;
    }

    const packageLicensePath = join(dirname(path), "LICENSE");
    try {
      if (readFileSync(packageLicensePath, "utf8") !== rootLicense) {
        errors.push(`${packageLicensePath}: does not match the repository LICENSE`);
      }
    } catch {
      errors.push(`${packageLicensePath}: public package license is missing`);
    }
  }

  for (const path of cargoPaths) {
    errors.push(...validateCargoLicense(readFileSync(path, "utf8"), path));
  }

  const coreManifest: unknown = JSON.parse(readFileSync("packages/core/package.json", "utf8"));
  const coreFiles =
    typeof coreManifest === "object" &&
    coreManifest !== null &&
    "files" in coreManifest &&
    Array.isArray(coreManifest.files)
      ? coreManifest.files
      : undefined;
  if (!coreFiles?.includes("THIRD_PARTY_NOTICES.md")) {
    errors.push("packages/core/package.json: THIRD_PARTY_NOTICES.md is missing from files");
  }

  const requiredNotices = [
    {
      path: "packages/core/THIRD_PARTY_NOTICES.md",
      markers: ["Lucide Icons 1.85.0", "ISC License", "Cole Bemis"],
    },
    {
      path: "packages/render/assets/icons/LICENSE.txt",
      markers: ["Lucide Icons and Contributors", "ISC License", "Cole Bemis"],
    },
    {
      path: "packages/gpui/preview/assets/fonts/LICENSE.txt",
      markers: ["The Inter Project Authors", "SIL OPEN FONT LICENSE Version 1.1"],
    },
    {
      path: "THIRD_PARTY_NOTICES.md",
      markers: ["Lucide 1.85.0", "canonical Poodle manifest", "Inter 4.001"],
    },
  ];

  // Notice truth is bidirectional. A marker list only catches a notice that went
  // missing; it cannot catch a notice for a crate that left the graph, which is
  // exactly the drift g16.006 had to repair. So derive the claim from the locks:
  // if no lockfile resolves the crate, no tracked source may still name it.
  const lockPaths = paths.filter((path) => basename(path) === "Cargo.lock");
  const noticeSweepPaths = paths.filter(
    (path) =>
      basename(path) === "THIRD_PARTY_NOTICES.md" ||
      path === "deny.toml" ||
      path === "docs/knowledge/specs/022-packaging-versioning-and-release-channel-rules.md",
  );

  const bzip2ResolvedIn = lockPaths.filter((lockPath) => {
    const lock = readFileSync(lockPath, "utf8");
    return lock.includes('name = "libbz2-rs-sys"');
  });

  if (bzip2ResolvedIn.length > 0) {
    const markers = [
      "bzip2 and libbzip2 License v1.0.6",
      "Copyright (C) 2019-2020 Federico Mena Quintero",
      "Copyright (C) 2021 Micah Snyder",
      "Copyright (C) 2024-2025 Trifecta Tech Foundation and contributors",
      "bzip2/libbzip2 version 1.1.0",
    ];
    requiredNotices.push(
      { path: "THIRD_PARTY_NOTICES.md", markers },
      {
        path: "packages/gpui/node-backend/THIRD_PARTY_NOTICES.md",
        markers,
      },
    );
  } else {
    // A notice surface describes the current graph. If bzip2 leaves every
    // resolved graph, reject both the stale notice and its unused allowance.
    for (const path of noticeSweepPaths) {
      // A tracked path can be absent from the working tree mid-change. A file
      // that does not exist cannot claim anything, and `requiredNotices` below
      // is what reports a notice that was supposed to be there.
      let source: string;
      try {
        source = readFileSync(path, "utf8");
      } catch {
        continue;
      }
      if (/bzip2|libbz2/i.test(source)) {
        errors.push(`${path}: still claims bzip2, which no lockfile resolves.`);
      }
    }
  }

  errors.push(
    ...validateDenyLicense(readFileSync("deny.toml", "utf8"), bzip2ResolvedIn.length > 0),
  );

  for (const notice of requiredNotices) {
    try {
      const source = readFileSync(notice.path, "utf8");
      for (const marker of missingNoticeMarkers(source, notice.markers)) {
        errors.push(`${notice.path}: missing required marker ${JSON.stringify(marker)}`);
      }
    } catch {
      errors.push(`${notice.path}: required third-party notice is missing`);
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }

  console.log(
    `License compliance clean: ${packagePaths.length} package manifests, ${cargoPaths.length} Cargo manifests, and ${requiredNotices.length} notice surfaces.`,
  );
}

if (import.meta.main) {
  main();
}
