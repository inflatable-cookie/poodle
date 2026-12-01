// Spec 071: `packages/release-manifest.json` is the one machine-readable npm
// publication authority. Scripts, the archive certificate and the release
// workflow checker derive the publication set and the candidate identity
// manifest name from here instead of repeating package paths.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export type NpmPublicationPackage = {
  name: string;
  path: string;
};

export type NpmPublicationAuthority = {
  candidateManifestName: string;
  packages: Array<NpmPublicationPackage>;
};

export function readNpmPublicationAuthority(root: string): NpmPublicationAuthority {
  const manifestPath = join(root, "packages/release-manifest.json");
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
  const authority =
    typeof manifest === "object" && manifest !== null && "npmPublication" in manifest
      ? manifest.npmPublication
      : undefined;
  if (typeof authority !== "object" || authority === null) {
    throw new Error("release manifest must declare npmPublication authority");
  }
  const candidateManifestName =
    "candidateManifestName" in authority ? authority.candidateManifestName : undefined;
  if (typeof candidateManifestName !== "string" || candidateManifestName === "") {
    throw new Error("release manifest npmPublication must name its candidate identity manifest");
  }
  const rawPackages = "packages" in authority ? authority.packages : undefined;
  if (!Array.isArray(rawPackages) || rawPackages.length === 0) {
    throw new Error("release manifest npmPublication must list at least one package");
  }
  const packages = rawPackages.map((rawCandidate): NpmPublicationPackage => {
    const candidate: unknown = rawCandidate;
    if (
      typeof candidate !== "object" ||
      candidate === null ||
      !("name" in candidate) ||
      !("path" in candidate) ||
      typeof candidate.name !== "string" ||
      typeof candidate.path !== "string"
    ) {
      throw new Error("release manifest npmPublication packages need a name and a path");
    }
    return { name: candidate.name, path: candidate.path };
  });
  return { candidateManifestName, packages };
}
