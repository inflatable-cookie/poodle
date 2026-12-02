import { describe, expect, test } from "bun:test";
import { validateCargoLicense, validateDenyLicense } from "./audit-license-compliance";

describe("license policy TOML", () => {
  test("checks the package license rather than comments or dependencies", () => {
    expect(validateCargoLicense("[package]\nlicense = 'MIT' # allowed\n", "Cargo.toml")).toEqual(
      [],
    );
    expect(
      validateCargoLicense(
        '[package]\nname = "example"\n[dependencies]\nlicense = "MIT"',
        "Cargo.toml",
      ),
    ).toHaveLength(1);
    expect(() => validateCargoLicense("[package\n", "Cargo.toml")).toThrow();
  });
  test("checks the parsed allow list, including inline and trailing-comma syntax", () => {
    const source = '[licenses]\nallow = ["MIT", "bzip2-1.0.6",] # comment';
    expect(validateDenyLicense(source, false)).toHaveLength(1);
    expect(validateDenyLicense(source, true)).toEqual([]);
    expect(validateDenyLicense('[licenses]\nallow = ["MIT"] # "bzip2-1.0.6"', false)).toEqual([]);
    expect(() => validateDenyLicense('[licenses]\nallow = "MIT"', false)).toThrow();
  });
});
