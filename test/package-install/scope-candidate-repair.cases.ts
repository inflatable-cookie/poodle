import { expectRejection } from "../fixtures/expect-rejection";
import { describe, expect, test } from "bun:test";
import {
  G18_006_CANDIDATE_SCOPE_MODE,
  assertCertificationScope,
  assertInstalledScope,
} from "./scope";
import { plantClosedCandidate } from "./scope-candidate-fixture";

const TEST_REPAIR_PATH = "packages/gpui/preview/src/nucleus_receipts.rs";

function receiptEmitterSource(
  planted: string,
  production = 'const LOCKFILE: &str = "packages/gpui/preview/Cargo.lock";',
): string {
  return [
    'const RECEIPT_SCHEMA: &str = "poodle.g16-nucleus-parity-receipt.v1";',
    production,
    "",
    "fn lock_provenance(bytes: &[u8]) -> Result<(), String> {",
    "    let _ = bytes;",
    "    Ok(())",
    "}",
    "",
    "#[cfg(test)]",
    "mod receipt_lock_tests {",
    "    use super::*;",
    "",
    `    const PLANTED_RELEASE_VERSION: &str = "${planted}";`,
    "",
    "    #[test]",
    "    fn receipt_lock_planted_version_never_collides() {",
    '        assert_ne!(PLANTED_RELEASE_VERSION, env!("CARGO_PKG_VERSION"));',
    "    }",
    "}",
    "",
  ].join("\n");
}

describe("g18.006 in-lane receipt test repair admission", () => {
  const baseEmitter = receiptEmitterSource("0.3.0");
  const repairedEmitter = receiptEmitterSource("9.9.9");

  test("admits the cfg(test)-only emitter repair in explicit g18.006 mode and rejects it in ordinary mode", async () => {
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[TEST_REPAIR_PATH] = baseEmitter;
      },
      mutateCandidate: (files) => {
        files[TEST_REPAIR_PATH] = repairedEmitter;
      },
    });
    await expectRejection(
      assertInstalledScope(plant.root, plant.base, plant.head, "ordinary"),
      /certification scope rejected forbidden/,
    );
    const explicit = await assertCertificationScope(
      plant.root,
      plant.base,
      plant.head,
      G18_006_CANDIDATE_SCOPE_MODE,
    );
    expect(explicit.mode).toBe(G18_006_CANDIDATE_SCOPE_MODE);
    expect(explicit.changedPaths).toContain(TEST_REPAIR_PATH);
  });

  test("rejects a production-line change to the admitted emitter", async () => {
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[TEST_REPAIR_PATH] = baseEmitter;
      },
      mutateCandidate: (files) => {
        files[TEST_REPAIR_PATH] = receiptEmitterSource(
          "9.9.9",
          'const LOCKFILE: &str = "planted/Cargo.lock";',
        );
      },
    });
    await expectRejection(
      assertCertificationScope(plant.root, plant.base, plant.head, G18_006_CANDIDATE_SCOPE_MODE),
      /only the #\[cfg\(test\)\] module may move/,
    );
  });

  test("rejects a repair that drops the receipt-lock module", async () => {
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[TEST_REPAIR_PATH] = baseEmitter;
      },
      mutateCandidate: (files) => {
        files[TEST_REPAIR_PATH] = baseEmitter.replace(
          "mod receipt_lock_tests",
          "mod planted_tests",
        );
      },
    });
    await expectRejection(
      assertCertificationScope(plant.root, plant.base, plant.head, G18_006_CANDIDATE_SCOPE_MODE),
      /without the mod receipt_lock_tests module/,
    );
  });

  test("rejects broader preview source beside the repair", async () => {
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[TEST_REPAIR_PATH] = baseEmitter;
      },
      mutateCandidate: (files) => {
        files[TEST_REPAIR_PATH] = repairedEmitter;
        files["packages/gpui/preview/src/headless_driver.rs"] = "// planted\n";
      },
    });
    await expectRejection(
      assertCertificationScope(plant.root, plant.base, plant.head, G18_006_CANDIDATE_SCOPE_MODE),
      /paths outside writable allowlist: packages\/gpui\/preview\/src\/headless_driver\.rs/,
    );
  });

  test("rejects a rewritten guard law beside the repair", async () => {
    const guard = ["export function lawA() {}", "export function lawB() {}", ""].join("\n");
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[TEST_REPAIR_PATH] = baseEmitter;
        files["test/package-install/scope.ts"] = guard;
      },
      mutateCandidate: (files) => {
        files[TEST_REPAIR_PATH] = repairedEmitter;
      },
      afterEvidence: {
        "test/package-install/scope.ts": guard.replace(
          "export function lawB() {}",
          "export function lawB() { return true; }",
        ),
      },
    });
    await expectRejection(
      assertCertificationScope(plant.root, plant.base, plant.head, G18_006_CANDIDATE_SCOPE_MODE),
      /the closed admission may only grow/,
    );
  });

  test("rejects unbounded growth of the guard beside the repair", async () => {
    const guard = "export function lawA() {}\n";
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[TEST_REPAIR_PATH] = baseEmitter;
        files["test/package-install/scope.ts"] = guard;
      },
      mutateCandidate: (files) => {
        files[TEST_REPAIR_PATH] = repairedEmitter;
      },
      afterEvidence: {
        "test/package-install/scope.ts": `${guard}${"// planted growth\n".repeat(560)}`,
      },
    });
    await expectRejection(
      assertCertificationScope(plant.root, plant.base, plant.head, G18_006_CANDIDATE_SCOPE_MODE),
      /beyond the 500 line allowance/,
    );
  });
});

describe("g18.006 in-lane harness repair admission", () => {
  const HARNESS_PATH = "test/package-install/web-preview.ts";
  const harnessBase = [
    "POODLE_WEB_PACK_INSTALL_INNER",
    "POODLE_WEB_PACK_INSTALL_BASE_COMMIT",
    "assertInstalledScope(",
    "resolveCertificationHead",
    "",
  ].join("\n");

  test("admits a surgical harness patch that keeps its safety anchors in explicit g18.006 mode", async () => {
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[HARNESS_PATH] = harnessBase;
      },
      mutateCandidate: (files) => {
        files[HARNESS_PATH] = `${harnessBase}// certify the resolved head\n`;
      },
    });
    const proof = await assertCertificationScope(
      plant.root,
      plant.base,
      plant.head,
      G18_006_CANDIDATE_SCOPE_MODE,
    );
    expect(proof.mode).toBe(G18_006_CANDIDATE_SCOPE_MODE);
    expect(proof.changedPaths).toContain(HARNESS_PATH);
  });

  test("rejects a harness patch that drops a safety anchor", async () => {
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[HARNESS_PATH] = harnessBase;
      },
      mutateCandidate: (files) => {
        files[HARNESS_PATH] = harnessBase.replace(
          "POODLE_WEB_PACK_INSTALL_INNER",
          "INNER_RUN_FLAG",
        );
      },
    });
    await expectRejection(
      assertCertificationScope(plant.root, plant.base, plant.head, G18_006_CANDIDATE_SCOPE_MODE),
      /without the retained safety anchor POODLE_WEB_PACK_INSTALL_INNER/,
    );
  });

  test("rejects a harness rewrite beyond the repair budget", async () => {
    const plant = await plantClosedCandidate({
      mutateBase: (files) => {
        files[HARNESS_PATH] = harnessBase;
      },
      mutateCandidate: (files) => {
        files[HARNESS_PATH] = `${harnessBase}${"// planted churn\n".repeat(60)}`;
      },
    });
    await expectRejection(
      assertCertificationScope(plant.root, plant.base, plant.head, G18_006_CANDIDATE_SCOPE_MODE),
      /the harness repair budget is 40/,
    );
  });
});
