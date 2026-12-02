import { describe, expect, test } from "bun:test";

import { expectRejection } from "../fixtures/expect-rejection";
import { resolveCertificationHead } from "./scope";
import { commitAll, initPlant, runGit, writeFiles } from "./scope-test-fixture";

async function plantBranchPlant() {
  const root = await initPlant();
  await writeFiles(root, { "README.md": "base\n" });
  const base = await commitAll(root, "merge plant base");
  await runGit(root, ["update-ref", "refs/remotes/origin/main", base]);
  await runGit(root, ["checkout", "--quiet", "-b", "feature"]);
  await writeFiles(root, { "feature.txt": "feature\n" });
  const feature = await commitAll(root, "feature head");
  await runGit(root, ["checkout", "--quiet", "-b", "other", base]);
  await writeFiles(root, { "other.txt": "other\n" });
  const other = await commitAll(root, "other head");
  const tree = (await runGit(root, ["rev-parse", `${feature}^{tree}`])).trim();
  return { root, base, feature, other, tree };
}

describe("g18.006 synthetic-merge certification head resolution", () => {
  test("certifies an ordinary single-parent branch head unchanged", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const base = await commitAll(root, "single parent base");
    await runGit(root, ["update-ref", "refs/remotes/origin/main", base]);
    await writeFiles(root, { "feature.txt": "feature\n" });
    const head = await commitAll(root, "single parent head");
    expect(await resolveCertificationHead(root, head)).toBe(head);
  });

  test("certifies a head already contained in origin/main unchanged", async () => {
    const root = await initPlant();
    await writeFiles(root, { "README.md": "base\n" });
    const head = await commitAll(root, "already on main");
    await runGit(root, ["update-ref", "refs/remotes/origin/main", head]);
    expect(await resolveCertificationHead(root, head)).toBe(head);
  });

  test("unwraps GitHub's synthetic pull_request merge to the candidate head", async () => {
    const { root, base, feature, tree } = await plantBranchPlant();
    const synthetic = (
      await runGit(root, [
        "commit-tree",
        tree,
        "-p",
        base,
        "-p",
        feature,
        "-m",
        "GitHub synthetic merge",
      ])
    ).trim();
    await runGit(root, ["checkout", "--quiet", "--detach", synthetic]);
    expect(await resolveCertificationHead(root, synthetic)).toBe(feature);
  });

  test("refuses a merge it cannot certify instead of guessing the head", async () => {
    const { root, base, feature, other, tree } = await plantBranchPlant();
    const reversed = (
      await runGit(root, [
        "commit-tree",
        tree,
        "-p",
        feature,
        "-p",
        base,
        "-m",
        "branch merged main into itself",
      ])
    ).trim();
    await expectRejection(
      resolveCertificationHead(root, reversed),
      /refusing to guess the candidate head/,
    );
    const octopus = (
      await runGit(root, [
        "commit-tree",
        tree,
        "-p",
        base,
        "-p",
        feature,
        "-p",
        other,
        "-m",
        "octopus merge",
      ])
    ).trim();
    await expectRejection(
      resolveCertificationHead(root, octopus),
      /refusing to guess the candidate head/,
    );
  });
});
