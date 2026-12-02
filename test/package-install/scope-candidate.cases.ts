import { describe, expect, test } from "bun:test";

import { expectRejection } from "../fixtures/expect-rejection";
import { parseObject, requireObject } from "../fixtures/json";
import { requireValue } from "../fixtures/require-value";

import {
  G16_054_CANDIDATE_SCOPE_MODE,
  G18_006_CANDIDATE_SCOPE_MODE,
  assertCertificationScope,
  assertInstalledScope,
  emitsCertificationReceipt,
} from "./scope";
import { closedCandidateFiles, plantClosedCandidate } from "./scope-candidate-fixture";
import { commitAll, initPlant, writeFiles } from "./scope-test-fixture";

const CANDIDATE_CARGO_PLANT_MANIFEST = "packages/contracts/tokens/Cargo.toml";
const candidateCargoPlantBase = [
  "[package]",
  'name = "poodle-tokens"',
  'version = "0.2.3"',
  'edition = "2021"',
  'license = "MIT"',
  "publish = false",
  "",
  "[dependencies]",
  'poodle-ir = { version = "0.2.3", path = "../../contracts/ir" }',
  "",
].join("\n");

describe("g16.054 candidate scope admission", () => {
  test("candidate rejects an unauthorized source path", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "candidate base");
    await writeFiles(root, { "packages/core/src/unauthorized.ts": "export {}\n" });
    const head = await commitAll(root, "candidate unauthorized");
    await expectRejection(
      assertCertificationScope(root, base, head, G16_054_CANDIDATE_SCOPE_MODE),
      "certification scope rejected paths outside writable allowlist: packages/core/src/unauthorized.ts",
    );
  });

  test("candidate rejects Cargo publish, registry, and retargeted requirement content", async () => {
    const plants = {
      publish: candidateCargoPlantBase.replace("publish = false", "publish = true"),
      registry: candidateCargoPlantBase.replace(
        'license = "MIT"',
        'registry = "https://registry.example.invalid"',
      ),
      retargeted: candidateCargoPlantBase.replace(
        'poodle-ir = { version = "0.2.3", path = "../../contracts/ir" }',
        'poodle-ir = { version = "0.3.0", path = "../../contracts/evil" }',
      ),
    };
    for (const [kind, planted] of Object.entries(plants)) {
      const root = await initPlant();
      await writeFiles(root, { [CANDIDATE_CARGO_PLANT_MANIFEST]: `${candidateCargoPlantBase}\n` });
      const base = await commitAll(root, `cargo ${kind} base`);
      await writeFiles(root, { [CANDIDATE_CARGO_PLANT_MANIFEST]: `${planted}\n` });
      const head = await commitAll(root, `cargo ${kind} plant`);
      await expectRejection(
        assertCertificationScope(root, base, head, G16_054_CANDIDATE_SCOPE_MODE),
        /candidate scope rejected/,
      );
    }
  });

  test("candidate rejects the evidence head as the certified source", async () => {
    const root = await initPlant();
    await writeFiles(root, { "docs/release-notes/README.md": "release-note index\n" });
    const base = await commitAll(root, "branch base");
    await writeFiles(root, {
      "docs/release-notes/README.md": "release-note index\ncandidate tree delta\n",
    });
    await commitAll(root, "candidate tree");
    await writeFiles(root, {
      "docs/release-notes/README.md":
        "release-note index\ncandidate tree delta\nevidence-only delta\n",
    });
    const evidence = await commitAll(root, "candidate evidence");
    await expectRejection(
      assertCertificationScope(root, base, evidence, G16_054_CANDIDATE_SCOPE_MODE),
      /candidate scope requires the certified source to be the direct one-commit child/,
    );
  });

  test("g16.054 still requires its own 0.2.3 source identity", async () => {
    const root = await initPlant();
    await writeFiles(root, { "packages/core/package.json": '{\n  "version": "0.3.0"\n}\n' });
    const base = await commitAll(root, "g16 candidate base");
    await writeFiles(root, { "packages/core/package.json": '{\n  "version": "0.4.0"\n}\n' });
    const head = await commitAll(root, "g16 candidate head");
    await expectRejection(
      assertCertificationScope(root, base, head, G16_054_CANDIDATE_SCOPE_MODE),
      /candidate scope requires packages\/core\/package\.json/,
    );
  });
});

const mutateDependency =
  (manifestPath: string, specifier: string | null) => (files: Record<string, string>) => {
    const manifest = parseObject(
      requireValue(files[manifestPath], "planted file contents"),
      manifestPath,
    );
    const dependencies = requireObject(manifest.dependencies, "manifest fixture dependencies");
    if (specifier === null) {
      delete dependencies["@inflatable-cookie/poodle-core"];
    } else {
      dependencies["@inflatable-cookie/poodle-core"] = specifier;
    }
    files[manifestPath] = `${JSON.stringify(manifest, null, 2)}\n`;
  };

describe("closed 0.4.0 candidate scope admission", () => {
  test("ordinary CI rejects the complete closed 0.4.0 candidate instead of promoting it", async () => {
    const { root, base, head } = await plantClosedCandidate();
    await expectRejection(
      assertInstalledScope(root, base, head, "ordinary"),
      /certification scope rejected forbidden/,
    );
  });

  test("explicit g18.006 mode certifies the same closed candidate", async () => {
    const { root, base, head } = await plantClosedCandidate();
    const proof = await assertCertificationScope(root, base, head, G18_006_CANDIDATE_SCOPE_MODE);
    expect(proof.mode).toBe(G18_006_CANDIDATE_SCOPE_MODE);
    expect(emitsCertificationReceipt(proof.mode)).toBe(true);
  });

  test("partial and wrong-version candidates fail before build or pack", async () => {
    const partial = await plantClosedCandidate({
      mutateCandidate: (files) => {
        delete files["packages/gpui/preview/Cargo.toml"];
        delete files["packages/render/Cargo.toml"];
      },
    });
    await expectRejection(
      assertInstalledScope(partial.root, partial.base, partial.head, "ordinary"),
      /certification scope rejected forbidden/,
    );
    await expectRejection(
      assertCertificationScope(
        partial.root,
        partial.base,
        partial.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /requires the complete 0\.4\.0 release-input set; missing/,
    );

    const wrongVersion = await plantClosedCandidate({
      mutateCandidate: (files) => {
        files["packages/render/Cargo.toml"] = requireValue(
          files["packages/render/Cargo.toml"],
          "planted file contents",
        ).replace('version = "0.4.0"', 'version = "0.3.1"');
      },
    });
    await expectRejection(
      assertCertificationScope(
        wrongVersion.root,
        wrongVersion.base,
        wrongVersion.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /candidate scope rejected unauthorized Cargo manifest change/,
    );
  });

  test("closed candidate scope requires the exact root version-only transition", async () => {
    const { root, base, head } = await plantClosedCandidate();
    const proof = await assertCertificationScope(root, base, head, G18_006_CANDIDATE_SCOPE_MODE);
    expect(proof.changedPaths).toContain("package.json");

    const unchanged = await plantClosedCandidate({
      mutateCandidate: (files) => {
        files["package.json"] = requireValue(
          files["package.json"],
          "planted file contents",
        ).replace('"version": "0.4.0"', '"version": "0.3.0"');
      },
    });
    await expectRejection(
      assertCertificationScope(
        unchanged.root,
        unchanged.base,
        unchanged.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /requires the complete 0\.4\.0 release-input set; missing: .*package\.json/,
    );

    const wrongVersion = await plantClosedCandidate({
      mutateCandidate: (files) => {
        files["package.json"] = requireValue(
          files["package.json"],
          "planted file contents",
        ).replace('"version": "0.4.0"', '"version": "0.4.1"');
      },
    });
    await expectRejection(
      assertCertificationScope(
        wrongVersion.root,
        wrongVersion.base,
        wrongVersion.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /candidate scope requires package\.json version 0\.4\.0/,
    );

    const scriptsDrift = await plantClosedCandidate({
      mutateCandidate: (files) => {
        const manifest = parseObject(
          requireValue(files["package.json"], "planted file contents"),
          "package.json",
        );
        requireObject(manifest.scripts, "manifest fixture scripts").test = "echo planted";
        files["package.json"] = `${JSON.stringify(manifest, null, 2)}\n`;
      },
    });
    await expectRejection(
      assertCertificationScope(
        scriptsDrift.root,
        scriptsDrift.base,
        scriptsDrift.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /candidate scope rejected unauthorized package\.json changes: scripts\.test/,
    );

    const unprivate = await plantClosedCandidate({
      mutateCandidate: (files) => {
        const manifest = parseObject(
          requireValue(files["package.json"], "planted file contents"),
          "package.json",
        );
        manifest.private = false;
        files["package.json"] = `${JSON.stringify(manifest, null, 2)}\n`;
      },
    });
    await expectRejection(
      assertCertificationScope(
        unprivate.root,
        unprivate.base,
        unprivate.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /candidate scope rejected/,
    );
  });

  test("closed candidate scope rejects arbitrary source and transport surfaces", async () => {
    const plants = {
      "packages/core/src/unauthorized.ts": "export {};\n",
      "test/package-install/scope.ts": "export {};\n",
      ".github/workflows/release.yml": "name: planted\n",
      ".npmrc": "registry=https://registry.example.invalid\n",
      "scripts/publish/release.ts": "export {};\n",
    };
    for (const [path, contents] of Object.entries(plants)) {
      const { root, base, head } = await plantClosedCandidate({
        afterEvidence: { [path]: contents },
      });
      await expectRejection(
        assertCertificationScope(root, base, head, G18_006_CANDIDATE_SCOPE_MODE),
        /certification scope rejected/,
      );
    }
  });

  test("closed candidate scope rejects React admission and Cargo retargeting", async () => {
    const react = await plantClosedCandidate({
      mutateCandidate: (files) => {
        const path = "packages/react/components/package.json";
        const manifest = parseObject(requireValue(files[path], "planted file contents"), path);
        manifest.private = false;
        files[path] = `${JSON.stringify(manifest, null, 2)}\n`;
      },
    });
    await expectRejection(
      assertCertificationScope(react.root, react.base, react.head, G18_006_CANDIDATE_SCOPE_MODE),
      /candidate scope rejected/,
    );

    const retargeted = await plantClosedCandidate({
      mutateCandidate: (files) => {
        files["packages/contracts/tokens/Cargo.toml"] = requireValue(
          files["packages/contracts/tokens/Cargo.toml"],
          "planted file contents",
        ).replace('path = "../../contracts/ir"', 'path = "../../contracts/evil"');
      },
    });
    await expectRejection(
      assertCertificationScope(
        retargeted.root,
        retargeted.base,
        retargeted.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /candidate scope rejected unauthorized Cargo manifest change/,
    );
  });

  test("closed candidate scope rejects stale or arbitrary internal JS dependencies", async () => {
    const plants = {
      stale: mutateDependency("packages/svelte/components/package.json", "0.3.0"),
      arbitrary: mutateDependency("packages/react/components/package.json", "^0.4.0"),
      removed: mutateDependency("packages/svelte/components/package.json", null),
    };
    for (const mutateCandidate of Object.values(plants)) {
      const { root, base, head } = await plantClosedCandidate({ mutateCandidate });
      await expectRejection(
        assertCertificationScope(root, base, head, G18_006_CANDIDATE_SCOPE_MODE),
        /internal JS dependency/,
      );
    }
  });

  test("closed candidate scope rejects an unchanged stale Cargo requirement", async () => {
    const { root, base, head } = await plantClosedCandidate({
      mutateCandidate: (files) => {
        files["packages/contracts/tokens/Cargo.toml"] = requireValue(
          files["packages/contracts/tokens/Cargo.toml"],
          "planted file contents",
        ).replace(
          'poodle-ir = { version = "0.4.0", path = "../../contracts/ir" }',
          'poodle-ir = { version = "0.3.0", path = "../../contracts/ir" }',
        );
      },
    });
    await expectRejection(
      assertCertificationScope(root, base, head, G18_006_CANDIDATE_SCOPE_MODE),
      /requires intra-repository Cargo requirement poodle-ir in \[dependencies\] of packages\/contracts\/tokens\/Cargo\.toml to move 0\.3\.0 -> 0\.4\.0, found 0\.3\.0 -> 0\.3\.0/,
    );
  });

  test("closed candidate scope validates duplicate-section Cargo requirements independently", async () => {
    const tokensPath = "packages/contracts/tokens/Cargo.toml";
    const appendDevRequirement = (version: string) => (files: Record<string, string>) => {
      files[tokensPath] =
        `${requireValue(files[tokensPath], "planted file contents")}[dev-dependencies]\npoodle-ir = { version = "${version}", path = "../../contracts/ir" }\n`;
    };
    const { root, base, head } = await plantClosedCandidate({
      mutateBase: appendDevRequirement("0.3.0"),
      mutateCandidate: (files) => {
        appendDevRequirement("0.4.0")(files);
        // Leave the runtime [dependencies] requirement stale while the later
        // [dev-dependencies] entry moves to 0.4.0. A name-only key would let
        // the dev entry shadow the stale runtime requirement.
        files[tokensPath] = requireValue(files[tokensPath], "planted file contents").replace(
          'poodle-ir = { version = "0.4.0", path = "../../contracts/ir" }',
          'poodle-ir = { version = "0.3.0", path = "../../contracts/ir" }',
        );
      },
    });
    await expectRejection(
      assertInstalledScope(root, base, head, "ordinary"),
      /certification scope rejected forbidden/,
    );
    await expectRejection(
      assertCertificationScope(root, base, head, G18_006_CANDIDATE_SCOPE_MODE),
      /requires intra-repository Cargo requirement poodle-ir in \[dependencies\] of packages\/contracts\/tokens\/Cargo\.toml to move 0\.3\.0 -> 0\.4\.0, found 0\.3\.0 -> 0\.3\.0/,
    );
  });

  test("closed candidate scope rejects hidden or later release-input drift", async () => {
    const driftedManifest = requireValue(
      closedCandidateFiles("0.4.0")["packages/render/Cargo.toml"],
      "renderer manifest fixture",
    ).replace('version = "0.4.0"', 'version = "0.4.1"');
    const drift = await plantClosedCandidate({
      afterEvidence: { "packages/render/Cargo.toml": driftedManifest },
    });
    await expectRejection(
      assertCertificationScope(drift.root, drift.base, drift.head, G18_006_CANDIDATE_SCOPE_MODE),
      /requires exactly one frozen 0\.4\.0 release-input commit; found 2/,
    );
  });

  test("closed candidate scope rejects evidence bound to another commit", async () => {
    const misbound = await plantClosedCandidate({
      evidenceSourceCommit: (_frozen, base) => base,
    });
    await expectRejection(
      assertCertificationScope(
        misbound.root,
        misbound.base,
        misbound.head,
        G18_006_CANDIDATE_SCOPE_MODE,
      ),
      /bound to .* instead of the frozen release-input commit/,
    );
  });
});
