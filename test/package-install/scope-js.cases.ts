import { describe, expect, test } from "bun:test";

import { expectRejection } from "../fixtures/expect-rejection";
import { parseObject, requireObject } from "../fixtures/json";
import type { UnparsedObject } from "../fixtures/json";

import {
  assertCertificationScope,
  assertInstalledScope,
  emitsCertificationReceipt,
  internalJsDependencyRange,
} from "./scope";
import { commitAll, initPlant, runGit, writeFiles } from "./scope-test-fixture";

describe("internal JS dependency range", () => {
  test("current-minor floor tracks the lockstep version", () => {
    expect(internalJsDependencyRange("0.4.4")).toBe(">=0.4.4 <0.5");
    expect(internalJsDependencyRange("0.4.5")).toBe(">=0.4.5 <0.5");
    expect(internalJsDependencyRange("0.5.0")).toBe(">=0.5.0 <0.6");
  });

  test("reject a non-pre-1.0 version", () => {
    expect(() => internalJsDependencyRange("1.0.0")).toThrow(/pre-1\.0 semantic version/);
    expect(() => internalJsDependencyRange("0.4")).toThrow(/pre-1\.0 semantic version/);
  });
});

const ORDINARY_JS_MANIFEST = "packages/svelte/components/package.json";
const ordinaryJsManifestBase = JSON.stringify(
  {
    name: "@inflatable-cookie/poodle-svelte",
    version: "0.3.0",
    type: "module",
    exports: {
      ".": "./dist/index.js",
      "./types": "./dist/types.js",
    },
    dependencies: {
      "@inflatable-cookie/poodle-core": "0.3.0",
      marked: "^18.0.9",
    },
  },
  null,
  2,
);

describe("JS package manifest scope", () => {
  test("ordinary exact pinned dependency and export additions are not a version surface", async () => {
    const root = await initPlant();
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${ordinaryJsManifestBase}\n` });
    const base = await commitAll(root, "ordinary js base");
    const added = parseObject(ordinaryJsManifestBase, "ordinary JS manifest fixture");
    requireObject(added["dependencies"], "manifest fixture field")["@codemirror/state"] = "6.7.4";
    requireObject(added["dependencies"], "manifest fixture field")["@codemirror/view"] = "6.43.11";
    requireObject(added["exports"], "manifest fixture field")["./editor"] = {
      types: "./dist/editor.d.ts",
      browser: "./dist/editor.client.js",
      default: "./dist/editor.server.js",
    };
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${JSON.stringify(added, null, 2)}\n` });
    const head = await commitAll(root, "ordinary js editor isolation");
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.mode).toBe("ordinary");
    expect(proof.changedPaths).toEqual([ORDINARY_JS_MANIFEST]);
    expect(emitsCertificationReceipt(proof.mode)).toBe(false);
  });

  test("ordinary dependency refresh and manifest reformatting are not a version surface", async () => {
    const root = await initPlant();
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${ordinaryJsManifestBase}\n` });
    const base = await commitAll(root, "ordinary js base");
    const refreshed = parseObject(ordinaryJsManifestBase, "ordinary JS manifest fixture");
    requireObject(refreshed["dependencies"], "manifest fixture field")["marked"] = "^18.1.0";
    const reformatted: UnparsedObject = {};
    for (const key of Object.keys(refreshed).sort().reverse()) {
      reformatted[key] = refreshed[key];
    }
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${JSON.stringify(reformatted)}\n` });
    const head = await commitAll(root, "ordinary js refresh");
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.mode).toBe("ordinary");
    expect(proof.changedPaths).toEqual([ORDINARY_JS_MANIFEST]);
  });

  test("ordinary JS version and name mutations stay a version surface", async () => {
    for (const mutate of [
      (manifest: UnparsedObject) => {
        manifest["version"] = "0.4.0";
      },
      (manifest: UnparsedObject) => {
        manifest["name"] = "@inflatable-cookie/poodle-evil";
      },
    ]) {
      const root = await initPlant();
      await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${ordinaryJsManifestBase}\n` });
      const base = await commitAll(root, "ordinary js base");
      const mutated = parseObject(ordinaryJsManifestBase, "ordinary JS manifest fixture");
      mutate(mutated);
      await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${JSON.stringify(mutated, null, 2)}\n` });
      const head = await commitAll(root, "ordinary js mutation");
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        `certification scope rejected forbidden version surface: ${ORDINARY_JS_MANIFEST}`,
      );
    }
  });

  test("ordinary JS publication and registry mutations stay a registry surface", async () => {
    const plants = {
      unprivate: (manifest: UnparsedObject) => {
        manifest["private"] = false;
      },
      publishAccess: (manifest: UnparsedObject) => {
        manifest["publishConfig"] = { access: "public" };
      },
      registryTransport: (manifest: UnparsedObject) => {
        requireObject(manifest["publishConfig"], "manifest fixture field")["registry"] =
          "https://registry.example.invalid";
      },
    } as const;
    for (const [kind, mutate] of Object.entries(plants)) {
      const root = await initPlant();
      const withPrivate = parseObject(ordinaryJsManifestBase, "ordinary JS manifest fixture");
      withPrivate["private"] = true;
      withPrivate["publishConfig"] = { access: "restricted" };
      await writeFiles(root, {
        [ORDINARY_JS_MANIFEST]: `${JSON.stringify(withPrivate, null, 2)}\n`,
      });
      const base = await commitAll(root, `ordinary js ${kind} base`);
      const mutated = structuredClone(withPrivate);
      mutate(mutated);
      await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${JSON.stringify(mutated, null, 2)}\n` });
      const head = await commitAll(root, `ordinary js ${kind} plant`);
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        `certification scope rejected forbidden registry surface: ${ORDINARY_JS_MANIFEST}`,
      );
    }
  });

  test("ordinary JS added, deleted, and unparsable manifests fail closed", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "ordinary js closed base");
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${ordinaryJsManifestBase}\n` });
    const added = await commitAll(root, "ordinary js manifest added");
    await expectRejection(
      assertInstalledScope(root, base, added, "ordinary"),
      `certification scope rejected forbidden version surface: ${ORDINARY_JS_MANIFEST}`,
    );
    await writeFiles(root, { "README.md": "base\nmore\n" });
    const deletedBase = await commitAll(root, "ordinary js present base");
    await runGit(root, ["rm", "--quiet", ORDINARY_JS_MANIFEST]);
    const deleted = await commitAll(root, "ordinary js manifest deleted");
    await expectRejection(
      assertInstalledScope(root, deletedBase, deleted, "ordinary"),
      `certification scope rejected forbidden version surface: ${ORDINARY_JS_MANIFEST}`,
    );
    await writeFiles(root, {
      "README.md": "base\nmore\nagain\n",
      [ORDINARY_JS_MANIFEST]: `${ordinaryJsManifestBase}\n`,
    });
    const unparsableBase = await commitAll(root, "ordinary js parsable base");
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: "planted\n" });
    const unparsable = await commitAll(root, "ordinary js unparsable");
    await expectRejection(
      assertInstalledScope(root, unparsableBase, unparsable, "ordinary"),
      `certification scope rejected forbidden version surface: ${ORDINARY_JS_MANIFEST}`,
    );
  });

  test("strict still path-rejects a JS dependency-only edit", async () => {
    const root = await initPlant();
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${ordinaryJsManifestBase}\n` });
    const base = await commitAll(root, "strict js base");
    const edited = parseObject(ordinaryJsManifestBase, "ordinary JS manifest fixture");
    requireObject(edited["dependencies"], "manifest fixture field")["marked"] = "^18.1.0";
    await writeFiles(root, { [ORDINARY_JS_MANIFEST]: `${JSON.stringify(edited, null, 2)}\n` });
    const head = await commitAll(root, "strict js edit");
    await expectRejection(
      assertCertificationScope(root, base, head, "strict"),
      `certification scope rejected forbidden version surface: ${ORDINARY_JS_MANIFEST}`,
    );
  });
});

const rootManifest = (overrides: UnparsedObject = {}): UnparsedObject => ({
  name: "poodle",
  version: "0.4.0",
  private: true,
  packageManager: "bun@1.4.2",
  workspaces: ["packages/*"],
  scripts: { test: "vitest run" },
  devDependencies: { typescript: "^7.0.2" },
  ...overrides,
});

async function plantRootManifestRange(
  mutateHead: (manifest: UnparsedObject) => void,
  baseOverrides: UnparsedObject = {},
): Promise<{ root: string; base: string; head: string }> {
  const root = await initPlant();
  await writeFiles(root, {
    "package.json": `${JSON.stringify(rootManifest(baseOverrides), null, 2)}\n`,
    "bun.lock": "lock base\n",
  });
  const base = await commitAll(root, "ordinary root base");
  const target = rootManifest(baseOverrides);
  mutateHead(target);
  await writeFiles(root, {
    "package.json": `${JSON.stringify(target, null, 2)}\n`,
    "bun.lock": "lock head\n",
  });
  const head = await commitAll(root, "ordinary root head");
  return { root, base, head };
}

describe("ordinary root manifest scope", () => {
  test("a devDependency-only root change with its lock refresh is admitted", async () => {
    const { root, base, head } = await plantRootManifestRange((manifest) => {
      requireObject(manifest.devDependencies, "manifest fixture field").typescript = "^7.0.3";
    });
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.mode).toBe("ordinary");
    expect(proof.changedPaths).toEqual(["bun.lock", "package.json"]);
    expect(emitsCertificationReceipt(proof.mode)).toBe(false);
  });

  test("an exact bun-to-bun pin change with its lock refresh is admitted", async () => {
    const { root, base, head } = await plantRootManifestRange((manifest) => {
      manifest.packageManager = "bun@1.4.5";
    });
    const proof = await assertInstalledScope(root, base, head, "ordinary");
    expect(proof.changedPaths).toEqual(["bun.lock", "package.json"]);
  });

  test("a pin change that is not exact bun to exact bun is rejected", async () => {
    const plants = {
      "caret range": { before: "bun@1.4.2", after: "bun@^1.4.5" },
      "partial version": { before: "bun@1.4.2", after: "bun@1.4" },
      prerelease: { before: "bun@1.4.2", after: "bun@1.4.5-canary.1" },
      "dist tag": { before: "bun@1.4.2", after: "bun@latest" },
      "non-exact base": { before: "bun@^1.4.2", after: "bun@1.4.5" },
      "to another manager": { before: "bun@1.4.2", after: "pnpm@10.0.0" },
      "from another manager": { before: "npm@11.0.0", after: "bun@1.4.5" },
      added: { before: undefined, after: "bun@1.4.5" },
      removed: { before: "bun@1.4.2", after: undefined },
    };
    for (const [kind, plant] of Object.entries(plants)) {
      const { root, base, head } = await plantRootManifestRange(
        (manifest) => {
          manifest.packageManager = plant.after;
        },
        { packageManager: plant.before },
      );
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        "forbidden packageManager surface: package.json",
        kind,
      );
    }
  });

  test("an exact pin change does not carry another root field", async () => {
    const { root, base, head } = await plantRootManifestRange((manifest) => {
      manifest.packageManager = "bun@1.4.5";
      requireObject(manifest.scripts, "manifest fixture field").test = "echo planted";
    });
    await expectRejection(
      assertInstalledScope(root, base, head, "ordinary"),
      /^certification scope rejected forbidden scripts surface: package\.json$/,
    );
  });

  test("a root field outside devDependencies is rejected by name", async () => {
    const plants = {
      version: {
        field: "version",
        mutate: (manifest: UnparsedObject) => {
          manifest.version = "0.4.1";
        },
      },
      dependencies: {
        field: "dependencies",
        mutate: (manifest: UnparsedObject) => {
          manifest.dependencies = { "left-pad": "1.0.0" };
        },
      },
      scripts: {
        field: "scripts",
        mutate: (manifest: UnparsedObject) => {
          requireObject(manifest.scripts, "manifest fixture field").test = "echo planted";
        },
      },
      workspaces: {
        field: "workspaces",
        mutate: (manifest: UnparsedObject) => {
          manifest.workspaces = ["packages/*", "extra/*"];
        },
      },
    };
    for (const [kind, plant] of Object.entries(plants)) {
      const { root, base, head } = await plantRootManifestRange((manifest) => {
        requireObject(manifest.devDependencies, "manifest fixture field").typescript = "^7.0.3";
        plant.mutate(manifest);
      });
      await expectRejection(
        assertInstalledScope(root, base, head, "ordinary"),
        `forbidden ${plant.field} surface: package.json`,
        kind,
      );
    }
  });
});
