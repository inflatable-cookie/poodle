/**
 * g16.005 — downstream dual-dependency proof.
 *
 * Builds `consumer/`, a crate written the way an ordinary crates.io user
 * would write it: it declares the `gpui-unofficial` range for itself and
 * depends on `poodle-gpui-node-backend`, then passes GPUI values across the
 * boundary in both directions. A second GPUI source or version gives the two
 * crates different identities and this stops compiling.
 *
 * The crate, lockfile, and target directory live inside one fresh temporary
 * directory; the `path` dependencies point back to this checkout.
 *
 * A negative control runs after the real proof: the same crate with one
 * deliberately wrong type annotation must FAIL. A proof that cannot fail is
 * not a proof.
 *
 * Headless: no window, no window server, no permission. `cargo check` is the
 * compile — type resolution is exactly what is being proved.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// An exec route: `drift:gpui-consumer-identity` runs this proof through
// `sh scripts/rust-driver.sh exec --manifest-path … -- bun
// test/consumer-dual-dependency/run.ts`, so `oxide exec` leases the slot and
// supplies the intermediates while the consumer keeps its own
// `CARGO_TARGET_DIR` for its final outputs. See working-rules.md#validation.
const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "..", "..");
const SOURCE = join(HERE, "consumer");

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`  PASS  ${label}`);
  } else {
    console.log(`  FAIL  ${label}${detail ? `:\n${detail}` : ""}`);
    failures += 1;
  }
}

/** Materialise the consumer in `dir`, optionally corrupting one annotation. */
function stage(dir: string, corrupt: boolean): void {
  cpSync(SOURCE, dir, { recursive: true });
  const manifest = readFileSync(join(SOURCE, "Cargo.toml.template"), "utf8").replaceAll(
    "__POODLE_ROOT__",
    REPO,
  );
  writeFileSync(join(dir, "Cargo.toml"), manifest);
  rmSync(join(dir, "Cargo.toml.template"));

  if (corrupt) {
    const main = join(dir, "src", "main.rs");
    const source = readFileSync(main, "utf8").replace(
      "fn poodle_colour(value: ColorValue) -> Hsla {",
      "fn poodle_colour(value: ColorValue) -> AnyElement {",
    );
    writeFileSync(main, source);
  }
}

function compile(dir: string, targetDir: string): { status: number | null; stderr: string } {
  const result = spawnSync(
    "cargo",
    ["check", "--quiet", "--manifest-path", join(dir, "Cargo.toml")],
    {
      encoding: "utf8",
      env: { ...process.env, CARGO_TARGET_DIR: targetDir },
    },
  );
  return { status: result.status, stderr: result.stderr ?? "" };
}

console.log("## downstream consumer: gpui-unofficial ~1.30.2 + poodle-gpui-node-backend");
const work = mkdtempSync(join(tmpdir(), "poodle-dual-dependency-"));
try {
  const proof = join(work, "proof");
  const target = join(work, "target");
  stage(proof, false);

  const manifest = readFileSync(join(proof, "Cargo.toml"), "utf8");
  // Comment lines are stripped: the manifest explains in prose that it uses
  // no override, and that sentence must not read as one.
  const active = manifest
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
  check(
    "the consumer declares gpui-unofficial ~1.30.2 itself",
    active.includes('package = "gpui-unofficial", version = "~1.30.2"'),
  );
  check(
    "the consumer uses no patch, replace, or override section",
    !/\[patch|\[replace|\bpaths\s*=/.test(active),
    "an override would make the proof meaningless",
  );

  const built = compile(proof, target);
  check(
    "the consumer compiles against Poodle and its own gpui-unofficial range",
    built.status === 0,
    built.stderr.trim(),
  );

  // The lockfile Cargo just produced is the resolution evidence: one locked
  // GPUI package identity, with its package family from the registry.
  const lock = readFileSync(join(proof, "Cargo.lock"), "utf8");
  const gpuiEntries = [
    ...lock.matchAll(
      /\[\[package\]\]\nname = "(gpui[^"]*)"\nversion = "([^"]+)"(?:\nsource = "([^"]+)")?/g,
    ),
  ];
  const gpuiCore = gpuiEntries.filter(([, name]) => name === "gpui-unofficial");
  check(
    "the resolved graph contains exactly one gpui-unofficial in ~1.30.2",
    gpuiCore.length === 1 && /^1\.30\.(?:[2-9]|[1-9]\d+)$/.test(gpuiCore[0][2]),
    gpuiCore.map(([, , version, source]) => `${version} ${source}`).join(", "),
  );
  check(
    "every gpui* crate resolves from the crates.io registry",
    gpuiEntries.length > 0 &&
      gpuiEntries.every(
        ([, , , source]) => source === "registry+https://github.com/rust-lang/crates.io-index",
      ),
    gpuiEntries.map(([, name, , source]) => `${name}: ${source}`).join("\n"),
  );
  if (gpuiCore.length === 1) {
    console.log(`  resolved: gpui-unofficial ${gpuiCore[0][2]} from ${gpuiCore[0][3]}`);
  }

  console.log("## transitive shape — the graph must compile tinyvec with std (g16.092)");
  // tinyvec 1.13.0 broke its alloc-only build: the new `with_initial_len` calls
  // `vec!` where only `alloc::vec::{self, Vec}` is imported (the module, not the
  // macro), and without the `std` feature the crate is `no_std`, so nothing puts
  // `vec!` in scope. A fresh consumer resolution has no lockfile to fall back
  // on, so the proof compile then dies inside the dependency and the negative
  // control never reaches its intended type mismatch. The repaired graph shape —
  // asserted here so it cannot silently regress — is that something below this
  // consumer enables tinyvec's `std` feature.
  const tinyvecShape = spawnSync(
    "cargo",
    [
      "tree",
      "--manifest-path",
      join(proof, "Cargo.toml"),
      "--invert",
      "tinyvec",
      "--edges",
      "features",
    ],
    { encoding: "utf8", env: { ...process.env, CARGO_TARGET_DIR: target } },
  );
  const tinyvecTree = tinyvecShape.stdout ?? "";
  const tinyvecVersion = tinyvecTree.match(/^tinyvec v(\S+)/m);
  if (tinyvecVersion) {
    console.log(`  resolved: tinyvec ${tinyvecVersion[1]} from fresh resolution`);
  }
  check(
    "the consumer graph enables tinyvec's std feature (alloc-only cannot compile)",
    tinyvecShape.status === 0 && /tinyvec feature "std"/.test(tinyvecTree),
    tinyvecTree || tinyvecShape.stderr || "",
  );

  console.log("## negative control — the proof must be able to fail");
  const negative = join(work, "negative");
  stage(negative, true);
  const broken = compile(negative, target);
  check(
    "a wrong GPUI type annotation fails the compile",
    broken.status !== 0,
    "a corrupted consumer compiled clean, so this gate proves nothing",
  );
  check(
    "the failure is a type mismatch, the same class a divergent crate identity produces",
    /mismatched types|expected .*AnyElement/.test(broken.stderr),
    broken.stderr.trim().slice(0, 600),
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(
  failures === 0
    ? "\ndual-dependency proof: all checks pass"
    : `\ndual-dependency proof: ${failures} failed`,
);
process.exit(failures === 0 ? 0 : 1);
