import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { activatePinnedBun } from "../../scripts/pinned-bun";
import { runInstalledPackageProof } from "./certificate";
import { materializeCertificationCheckout } from "./clean-checkout";
import { run, runCapture } from "./command";
import {
  CERTIFICATION_SCOPE_MODE_ENV,
  readInstalledScopeMode,
  requireExactCommit,
  resolveCertificationHead,
} from "./scope";

async function runFromCleanCheckout({
  repoRoot,
  artifactRoot,
  archiveCertificate,
  archiveOutputDir,
}: {
  repoRoot: string;
  artifactRoot: string;
  archiveCertificate: boolean;
  archiveOutputDir: string | undefined;
}): Promise<void> {
  const scopeMode = readInstalledScopeMode(globalThis.process.env[CERTIFICATION_SCOPE_MODE_ENV]);
  const checkedOutCommit = (await runCapture(["git", "rev-parse", "HEAD"], repoRoot)).trim();
  // g18.006 review repair: a `pull_request` checkout is GitHub's synthetic
  // merge commit, so trusting `HEAD` named a commit the branch never had and
  // rejected every correct candidate. Certify the real candidate head the merge
  // wraps, resolving deterministically and failing closed for any other merge.
  const proofCommit = await resolveCertificationHead(repoRoot, checkedOutCommit);
  // The real branch base is the merge-base with origin/main for both modes.
  // Candidate mode additionally requires the certified source to be the direct
  // one-commit child of that base (assertDirectCandidateSource), so evidence
  // heads and hidden prior candidate commits are rejected as candidate sources.
  const requiredBaseCommit = requireExactCommit(
    (await runCapture(["git", "merge-base", proofCommit, "origin/main"], repoRoot)).trim(),
    "required base commit",
  );
  const commonGitDir = resolve(
    repoRoot,
    (await runCapture(["git", "rev-parse", "--git-common-dir"], repoRoot)).trim(),
  );
  const bareRoot = mkdtempSync(join(artifactRoot, "web-pack-install-bare-"));
  const checkoutRoot = mkdtempSync(join(artifactRoot, "web-pack-install-checkout-"));
  // Clone through a bare repository so ignored artifacts in this attached
  // worktree cannot become part of the clean certification checkout.
  await materializeCertificationCheckout({
    sourceGitDir: commonGitDir,
    bareRoot,
    checkoutRoot,
    proofCommit,
    requiredBaseCommit,
  });
  const clonedCommit = (await runCapture(["git", "rev-parse", "HEAD"], checkoutRoot)).trim();
  if (clonedCommit !== proofCommit) {
    throw new Error(`clean certification checkout moved from ${proofCommit} to ${clonedCommit}`);
  }
  await run(["bun", "install", "--frozen-lockfile", "--ignore-scripts"], checkoutRoot);
  const env = {
    POODLE_WEB_PACK_INSTALL_INNER: "1",
    POODLE_WEB_PACK_INSTALL_BASE_COMMIT: requiredBaseCommit,
    [CERTIFICATION_SCOPE_MODE_ENV]: scopeMode,
  };
  if (archiveCertificate) {
    Object.assign(env, { POODLE_WEB_PACK_INSTALL_ARCHIVE_CERTIFICATE: "1" });
    if (archiveOutputDir) {
      Object.assign(env, { POODLE_WEB_PACK_INSTALL_ARCHIVE_OUT: resolve(archiveOutputDir) });
    }
  }
  const output = await runCapture(
    ["bun", "test/package-install/web-preview.ts"],
    checkoutRoot,
    env,
  );
  process.stdout.write(output);
}

async function main() {
  const repoRoot = resolve(import.meta.dir, "../..");
  const innerRun = globalThis.process.env.POODLE_WEB_PACK_INSTALL_INNER === "1";
  const archiveCertificate =
    globalThis.process.env.POODLE_WEB_PACK_INSTALL_ARCHIVE_CERTIFICATE === "1";
  const archiveOutputDir = globalThis.process.env.POODLE_WEB_PACK_INSTALL_ARCHIVE_OUT;
  const bun = activatePinnedBun({
    label: archiveCertificate ? "release:web-archive" : "test:web-pack-install",
    repoRoot,
  });
  try {
    // TypeScript traces print real paths, including macOS's /private prefix.
    const artifactRoot = realpathSync(mkdtempSync(join(tmpdir(), "poodle-web-pack-install-")));
    if (innerRun) {
      const runRoot = mkdtempSync(join(artifactRoot, "web-pack-install-"));
      await runInstalledPackageProof({ repoRoot, runRoot, archiveCertificate, archiveOutputDir });
    } else {
      try {
        await runFromCleanCheckout({
          repoRoot,
          artifactRoot,
          archiveCertificate,
          archiveOutputDir,
        });
      } finally {
        rmSync(artifactRoot, { recursive: true, force: true });
      }
    }
  } finally {
    bun.cleanup();
  }
}

if (import.meta.main) {
  await main();
}
