import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import { gpuiVersionFromCargoLock } from "../../packages/gpui/preview/scripts/gpui-version";

describe("gpuiVersionFromCargoLock", () => {
  test("reads the version from the exact GPUI package entry", () => {
    const lockfile = `
[[package]]
name = "unrelated"
version = "0.1.0"

[[package]]
name = "gpui-unofficial"
version = "9.8.7"
source = "registry+https://github.com/rust-lang/crates.io-index"
`;

    expect(gpuiVersionFromCargoLock(lockfile)).toBe("9.8.7");
  });

  test("rejects missing or ambiguous GPUI package entries", () => {
    expect(() => gpuiVersionFromCargoLock("")).toThrow("found 0");
    expect(() =>
      gpuiVersionFromCargoLock(`
[[package]]
name = "gpui-unofficial"
version = "1.0.0"

[[package]]
name = "gpui-unofficial"
version = "2.0.0"
`),
    ).toThrow("found 2");
  });

  test("reads the version from the preview lockfile", () => {
    const lockfile = readFileSync(
      new URL("../../packages/gpui/preview/Cargo.lock", import.meta.url),
      "utf8",
    );

    expect(gpuiVersionFromCargoLock(lockfile)).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
