import type { CandidatePolicy } from "./historical-scope";
import { gitShowFile } from "./scope-git";

export const CHANGELOG_PATH = "CHANGELOG.md";
export const RELEASE_NOTE_PATH = /^docs\/release-notes\/[^/]+\.md$/;

export type ChangelogInventory = {
  preamble: string;
  releases: Array<{ version: string; date: string; entries: Array<string> }>;
  links: Array<{ label: string; target: string }>;
};

function normalizedChangelogEntry(lines: Array<string>): string {
  return lines
    .join(" ")
    .replace(/^\s*-\s+/, "")
    .replace(/^\*\*(?:Release status|Release posture|Downstream checks)\.\*\*\s+/, "")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/**
 * Parse the release-semantic inventory from the repository's Keep a Changelog
 * shape. Structural headings, wrapping, and the three prose-to-entry labels
 * used by changelog cleanup are syntax; versions, dates, links, and entry text
 * are not. Unsupported shapes throw so ordinary scope fails closed.
 */
export function changelogInventory(text: string): ChangelogInventory {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  if (lines[0] !== "# Changelog") {
    throw new Error("missing changelog title");
  }

  const preambleLines: Array<string> = [];
  const links: Array<{ label: string; target: string }> = [];
  const releases: Array<{ version: string; date: string; entries: Array<string> }> = [];
  let release: { version: string; date: string; entries: Array<string> } | null = null;
  let entryLines: Array<string> = [];
  let sawUnreleased = false;
  let sawReferenceLinks = false;
  const preparedUnpublishedVersions = new Set<string>();
  const changelogSections = new Set([
    "Added",
    "Added and changed",
    "Breaking",
    "Changed",
    "Deprecated",
    "Downstream checks",
    "Fixed",
    "Removed",
    "Security",
  ]);

  const flushEntry = () => {
    const entry = normalizedChangelogEntry(entryLines);
    entryLines = [];
    if (!entry) {
      return;
    }
    if (!release) {
      throw new Error("changelog entry outside a release");
    }
    if (release.version === "Unreleased" && entry === "Nothing yet.") {
      return;
    }
    release.entries.push(entry);
  };

  for (const line of lines.slice(1)) {
    const releaseHeading = /^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2})(?: \((.+)\))?)?$/.exec(line);
    if (releaseHeading?.[1] !== undefined) {
      if (sawReferenceLinks) {
        throw new Error("release found after changelog links");
      }
      flushEntry();
      const version = releaseHeading[1];
      const date = releaseHeading[2] ?? "";
      const annotation = releaseHeading[3];
      if ((version === "Unreleased") !== (date === "")) {
        throw new Error("invalid changelog release heading");
      }
      if (annotation !== undefined) {
        if (annotation !== "prepared — unpublished" || version === "Unreleased") {
          throw new Error("unsupported changelog release annotation");
        }
        preparedUnpublishedVersions.add(version);
      }
      if (releases.some((candidate) => candidate.version === version)) {
        throw new Error("duplicate changelog release");
      }
      release = { version, date, entries: [] };
      releases.push(release);
      if (version === "Unreleased") {
        sawUnreleased = true;
      }
      continue;
    }
    const link = /^\[([^\]]+)\]:\s+(\S+)\s*$/.exec(line);
    if (link?.[1] !== undefined && link[2] !== undefined) {
      flushEntry();
      sawReferenceLinks = true;
      links.push({ label: link[1], target: link[2] });
      continue;
    }
    const sectionHeading = /^###\s+(.+)$/.exec(line);
    if (sectionHeading?.[1] !== undefined) {
      if (sawReferenceLinks || !changelogSections.has(sectionHeading[1])) {
        throw new Error("unsupported changelog section");
      }
      flushEntry();
      if (!release) {
        throw new Error("changelog section outside a release");
      }
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      throw new Error("unsupported changelog heading");
    }
    if (!release) {
      preambleLines.push(line);
      continue;
    }
    if (sawReferenceLinks && line.trim() !== "") {
      throw new Error("content found after changelog links");
    }
    if (line.trim() === "") {
      flushEntry();
      continue;
    }
    if (/^-\s+/.test(line)) {
      flushEntry();
    }
    entryLines.push(line);
  }
  flushEntry();

  if (!sawUnreleased || releases[0]?.version !== "Unreleased") {
    throw new Error("missing leading Unreleased section");
  }
  const unreleased = releases[0];
  if (unreleased.entries.length > 0) {
    throw new Error("Unreleased is not empty");
  }
  for (const version of preparedUnpublishedVersions) {
    const annotatedRelease = releases.find((candidate) => candidate.version === version);
    if (
      !annotatedRelease?.entries.some(
        (entry) =>
          entry.includes("was prepared") &&
          (entry.includes("unpublished") || entry.includes("never tagged or published")),
      )
    ) {
      throw new Error("release annotation lacks matching entry payload");
    }
  }
  if (links.length !== releases.length) {
    throw new Error("release links are incomplete");
  }
  const linkLabels = new Set(links.map(({ label }) => label));
  if (
    linkLabels.size !== links.length ||
    releases.some(({ version }) => !linkLabels.has(version))
  ) {
    throw new Error("release links do not match releases");
  }

  return {
    preamble: preambleLines.join(" ").replaceAll(/\s+/g, " ").trim(),
    releases: releases.map(({ version, date, entries }) => ({
      version,
      date,
      entries: [...entries].sort(),
    })),
    links: [...links].sort((left, right) => left.label.localeCompare(right.label)),
  };
}

function isChangelogMaintenanceRange(changedPaths: Array<string>): boolean {
  return changedPaths.length === 1 && changedPaths[0] === CHANGELOG_PATH;
}

export async function ordinaryChangelogMaintenancePermitted(
  checkoutRoot: string,
  requiredBaseCommit: string,
  sourceCommit: string,
  changedPaths: Array<string>,
): Promise<boolean> {
  if (!isChangelogMaintenanceRange(changedPaths)) {
    return false;
  }
  const before = await gitShowFile(checkoutRoot, requiredBaseCommit, CHANGELOG_PATH);
  const after = await gitShowFile(checkoutRoot, sourceCommit, CHANGELOG_PATH);
  if (before === null || after === null) {
    return false;
  }
  try {
    return JSON.stringify(changelogInventory(before)) === JSON.stringify(changelogInventory(after));
  } catch {
    return false;
  }
}

export async function assertCandidateReleaseHonesty(
  checkoutRoot: string,
  sourceCommit: string,
  policy: CandidatePolicy,
): Promise<void> {
  const changelog = await gitShowFile(checkoutRoot, sourceCommit, CHANGELOG_PATH);
  if (changelog === null) {
    throw new Error(`closed candidate scope requires ${CHANGELOG_PATH}`);
  }
  let inventory: ChangelogInventory;
  try {
    inventory = changelogInventory(changelog);
  } catch (error) {
    throw new Error(
      `closed candidate scope rejected unparsable ${CHANGELOG_PATH}: ${String(error)}`,
      { cause: error },
    );
  }
  const release = inventory.releases.find(({ version }) => version === policy.targetVersion);
  if (!release) {
    throw new Error(`closed candidate scope requires a ${policy.targetVersion} changelog release`);
  }
  const link = inventory.links.find(({ label }) => label === policy.targetVersion);
  if (!link || link.target !== policy.releaseNotePath) {
    throw new Error(
      `closed candidate scope requires the ${policy.targetVersion} changelog link to ${policy.releaseNotePath}`,
    );
  }
  const notes = await gitShowFile(checkoutRoot, sourceCommit, policy.releaseNotePath);
  if (notes === null || notes.trim() === "") {
    throw new Error(
      `closed candidate scope requires staged release notes at ${policy.releaseNotePath}`,
    );
  }
}
