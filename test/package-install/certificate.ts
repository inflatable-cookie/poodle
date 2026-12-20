import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { readNpmPublicationAuthority } from "../../scripts/npm-publication";
import { pinnedBunVersion } from "../../scripts/pinned-bun";
import { runCapture } from "./command";
import { proveConsumerRuntime } from "./consumer-runtime";
import { provePackRepeatability, sha256File } from "./pack-repeatability";
import type { PackedPackage } from "./pack-repeatability";
import {
  FROZEN_ROSTER_COUNT,
  FROZEN_ROSTER_NAMES_SHA256,
  buildWebPackageRoster,
  readWebPackageRoster,
} from "./roster";
import type { WebPackageRoster } from "./roster";
import {
  CERTIFICATION_FORBIDDEN_SURFACES,
  CERTIFICATION_SCOPE_MODE_ENV,
  CERTIFICATION_WRITABLE_PATHS,
  candidateWritablePaths,
  emitsCertificationReceipt,
  formatInstalledRunOutput,
  readInstalledScopeMode,
  requireExactCommit,
} from "./scope";
import { runScopeFalsifications } from "./scope-falsification";
import { assertWebPreviewScope } from "./web-candidate";

function assertReactExtraExportRegression(repoRoot: string, roster: WebPackageRoster) {
  const extraExportName = "AccidentalExtraComponent";
  const svelteSource = readFileSync(
    join(repoRoot, "packages/svelte/components/src/index.ts"),
    "utf8",
  );
  const reactSource = readFileSync(
    join(repoRoot, "packages/react/components/src/index.ts"),
    "utf8",
  );

  try {
    buildWebPackageRoster(
      roster.frozenNames,
      svelteSource,
      `${reactSource}\nexport { Button as ${extraExportName} } from "./Button";\n`,
    );
  } catch (error) {
    const message = String(error);
    if (!message.includes(`"extra":["${extraExportName}"]`)) {
      throw new Error(`React extra-export regression failed with the wrong error: ${message}`, {
        cause: error,
      });
    }
    return { exportName: extraExportName, rejected: true };
  }

  throw new Error(`React extra-export regression accepted ${extraExportName}`);
}

async function writeArchiveCertificate({
  repoRoot,
  exactSourceCommit,
  archiveOutputDir,
  packedPackages,
  bunVersion,
}: {
  repoRoot: string;
  exactSourceCommit: string;
  archiveOutputDir: string | undefined;
  packedPackages: ReadonlyArray<PackedPackage>;
  bunVersion: string;
}) {
  // Archive certificate: upload exactly the packed bytes with their identity.
  // Publish mode consumes these by run ID and never rebuilds.
  if (!archiveOutputDir) {
    throw new Error("archive certificate requires POODLE_WEB_PACK_INSTALL_ARCHIVE_OUT");
  }
  const outputDir = resolve(archiveOutputDir);
  mkdirSync(outputDir, { recursive: true });
  const authority = readNpmPublicationAuthority(repoRoot);
  const published = authority.packages.map(({ name, path }) => {
    const packed = packedPackages.find((candidate) => candidate.name === name);
    if (!packed) {
      throw new Error(`archive certificate did not pack ${name}`);
    }
    const tarball = basename(packed.archivePath);
    cpSync(packed.archivePath, join(outputDir, tarball));
    return {
      name,
      path,
      tarball,
      version: packed.manifest.version,
      sha256: sha256File(packed.archivePath),
    };
  });
  const coreManifest = packedPackages.find(
    ({ name }) => name === "@inflatable-cookie/poodle-core",
  )?.manifest;
  if (!coreManifest) {
    throw new Error("archive certificate requires the core manifest");
  }
  const candidateManifest = {
    schema: "poodle.npm-candidate.v1",
    sourceCommit: exactSourceCommit,
    version: coreManifest.version,
    bunVersion,
    packages: published,
  };
  await Bun.write(
    join(outputDir, authority.candidateManifestName),
    `${JSON.stringify(candidateManifest, null, 2)}\n`,
  );
  console.log(
    `archive certificate: ${published.length} archives for ${candidateManifest.version} at ${exactSourceCommit}`,
  );
}

export async function runInstalledPackageProof({
  repoRoot,
  runRoot,
  archiveCertificate,
  archiveOutputDir,
}: {
  repoRoot: string;
  runRoot: string;
  archiveCertificate: boolean;
  archiveOutputDir: string | undefined;
}) {
  const pinnedVersion = pinnedBunVersion(readFileSync(join(repoRoot, "package.json"), "utf8"));
  const bunVersion = Bun.version;
  if (bunVersion !== pinnedVersion) {
    throw new Error(
      `installed certificate must run on pinned Bun ${pinnedVersion}, active Bun is ${bunVersion}`,
    );
  }
  const exactSourceCommit = requireExactCommit(
    (await runCapture(["git", "rev-parse", "HEAD"], repoRoot)).trim(),
    "certification source commit",
  );
  const requiredBaseCommit = requireExactCommit(
    globalThis.process.env.POODLE_WEB_PACK_INSTALL_BASE_COMMIT ?? "",
    "required base commit",
  );
  const scopeMode = archiveCertificate
    ? "ordinary"
    : readInstalledScopeMode(globalThis.process.env[CERTIFICATION_SCOPE_MODE_ENV]);
  // Archive mode proves the packed bytes. Candidate admission has its own selector.
  const scopeProof = archiveCertificate
    ? undefined
    : await assertWebPreviewScope(repoRoot, requiredBaseCommit, exactSourceCommit, scopeMode);
  const certificationRun = emitsCertificationReceipt(scopeMode) || archiveCertificate;
  const roster = readWebPackageRoster(repoRoot);
  const rosterRegression = assertReactExtraExportRegression(repoRoot, roster);

  const packProof = await provePackRepeatability({
    repoRoot,
    runRoot,
    exactSourceCommit,
    archiveCertificate,
  });
  const {
    packedPackages,
    packedBoundaries,
    packedBuildReceiptHashes,
    packedNoticeHashes,
    cssParserProof,
    repeatability,
  } = packProof;
  const {
    coreSubpaths,
    clientSsrRejection,
    belowFloorFailure,
    missingMarkedFailure,
    declarationSurfaceProof,
    packedHistoryEntryProof,
    packedSliderVariantProof,
    packedTreeReorderProof,
  } = await proveConsumerRuntime({ repoRoot, runRoot, roster, packedPackages });
  const sortedPackedPackages = [...packedPackages].sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  const artifacts = sortedPackedPackages.map((packedPackage) => ({
    name: packedPackage.name,
    version: packedPackage.manifest.version,
    archiveSha256: sha256File(packedPackage.archivePath),
    buildReceiptSha256: packedBuildReceiptHashes.get(packedPackage.name),
  }));
  if (artifacts.some((artifact) => !artifact.buildReceiptSha256)) {
    throw new Error("one or more packed archives omitted its build receipt identity");
  }
  const archiveHashes = artifacts.map((artifact) => artifact.archiveSha256);
  const artifactSetId = createHash("sha256").update(JSON.stringify(archiveHashes)).digest("hex");
  const rosterNamesSha256 = createHash("sha256")
    .update(roster.frozenNames.map((name) => `${name}\n`).join(""))
    .digest("hex");
  if (
    roster.frozenNames.length !== FROZEN_ROSTER_COUNT ||
    rosterNamesSha256 !== FROZEN_ROSTER_NAMES_SHA256
  ) {
    throw new Error(`canonical ${FROZEN_ROSTER_COUNT}-name roster denominator or digest changed`);
  }
  const receipt = certificationRun
    ? {
        schemaVersion: 1,
        kind: "poodle-installed-web-distribution",
        sourceCommit: exactSourceCommit,
        bunVersion,
        svelteFloor: "5.56.8",
        belowFloorNegative: "5.38.6",
        rosterDenominator: FROZEN_ROSTER_COUNT,
        rosterNamesSha256,
        artifactSetId,
        packages: Object.fromEntries(
          artifacts.map((artifact) => [
            artifact.name,
            {
              archiveSha256: artifact.archiveSha256,
              buildReceiptSha256: artifact.buildReceiptSha256,
              version: artifact.version,
            },
          ]),
        ),
      }
    : undefined;
  const receiptText = receipt ? `${JSON.stringify(receipt, null, 2)}\n` : undefined;
  const receiptSha256 = receiptText
    ? createHash("sha256").update(receiptText).digest("hex")
    : undefined;
  if (receiptText) {
    await Bun.write(join(runRoot, "installed-receipt.json"), receiptText);
  }

  if (archiveCertificate) {
    await writeArchiveCertificate({
      repoRoot,
      exactSourceCommit,
      archiveOutputDir,
      packedPackages,
      bunVersion,
    });
  }
  const falsificationReceipts = [
    {
      oracle: "browser plus SSR lanes are both required",
      failed: true,
      receipt: "browser client SSR rejection observed: " + clientSsrRejection,
    },
    {
      oracle: "Svelte floor is truthful",
      failed: true,
      receipt: `Svelte 5.38.6 runtime failure: ${belowFloorFailure}`,
    },
    {
      oracle: "unsuppressed packed declaration negatives bite",
      failed: true,
      receipt: JSON.stringify([
        ...(packedHistoryEntryProof.expectedFailures ?? []),
        ...(packedSliderVariantProof.expectedFailures ?? []),
        ...(packedTreeReorderProof.expectedFailures ?? []),
      ]),
    },

    ...(await runScopeFalsifications({ repoRoot, runRoot }, roster)),
  ];
  const evidenceHeader = {
    schema: "poodle.web-preview-pack-install.v2",
    sourceCommit: exactSourceCommit,
    bunVersion,
    mode: scopeMode,
  };
  if (emitsCertificationReceipt(scopeMode) && scopeProof && scopeProof.mode !== "web-candidate") {
    Object.assign(evidenceHeader, {
      receiptSha256,
      receipt,
      certificationScope: {
        ...scopeProof,
        writablePathAllowlist:
          candidateWritablePaths(scopeProof.mode) ?? CERTIFICATION_WRITABLE_PATHS,
        forbiddenSurfaces: [
          ...CERTIFICATION_FORBIDDEN_SURFACES.map((surface) => surface.label),
          "version",
        ],
      },
    });
  }

  const evidence = {
    ...evidenceHeader,
    frameworkFloors: { react: "18.0.0", svelte: "5.56.8" },
    peerRanges: { react: ">=18 <20", svelte: ">=5.56.8 <6" },
    constraints: {
      cleanCheckout: true,
      archiveFileRefs: true,
      viteAliases: false,
      siblingSourceResolution: false,
      workspaceDependencies: false,
      privateDomSelectors: false,
      privateMimeKnowledge: false,
    },
    repeatability,
    rosterProof: {
      denominator: roster.frozenNames.length,
      rosterNamesSha256,
      sourceComponentCounts: {
        svelte: roster.svelte.componentNames.length,
        react: roster.react.componentNames.length,
      },
      installedRootExactExportSets: true,
      extraReactExportRegression: rosterRegression,
      coreExactPublicSubpaths: coreSubpaths,
      svelteExactPublicSubpaths: ["types"],
    },
    packedTarballs: Object.fromEntries(packedBoundaries),
    packedBuildReceiptSha256: Object.fromEntries(packedBuildReceiptHashes),
    packedNoticeSha256: Object.fromEntries(packedNoticeHashes),
    cssParserProof,
    declarationSurfaceProof,
    packedHistoryEntryProof,
    packedSliderVariantProof,
    packedTreeReorderProof,
    installedRuntimeProof: {
      svelteRootAndDirectButtonSelect: true,
      svelteMarkdownEntries: [
        "AgentMessage",
        "AgentPlan",
        "AgentPlanRecord",
        "AgentTranscript",
        "MarkdownEditor",
        "MarkdownRenderer",
      ],
      reactRootAndDirectButtonSelect: true,
      reactMarkdownEntries: [
        "AgentMessage",
        "AgentPlan",
        "AgentPlanRecord",
        "AgentTranscript",
        "MarkdownEditor",
        "MarkdownRenderer",
      ],
      browser: true,
      ssr: true,
      developmentSsrSnippets: true,
      workerLikeDefaultResolution: true,
      directClientSsrRejected: true,
      missingMarkedFailure,
      belowFloorFailure,
    },
    falsificationReceipts,
    artifacts,
  };
  const evidencePath = join(runRoot, "evidence.json");
  await Bun.write(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);

  console.log(
    formatInstalledRunOutput({
      mode: scopeMode,
      sourceCommit: exactSourceCommit,
      bunVersion,
      falsificationReceipts,
      receiptSha256,
      receipt,
    }),
  );
}
