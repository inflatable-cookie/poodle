#!/bin/sh
# Keep the independent contract crates on the same gate; ci:rust needs POSIX sh.
set -eu

for crate in headless node layout events adapter markdown ir conformance components; do
  dir="packages/contracts/$crate"
  manifest="$dir/Cargo.toml"
  case ${1:-} in
    clippy)
      sh scripts/rust-driver.sh clippy --manifest-path "$manifest" --all-targets --all-features -- -D warnings
      ;;
    unused-deps)
      sh scripts/rust-driver.sh exec --manifest-path "$manifest" -- cargo machete "$dir"
      ;;
    dependencies)
      sh scripts/rust-driver.sh exec --manifest-path "$manifest" -- cargo deny --manifest-path "$manifest" check
      ;;
    *)
      echo "usage: sh scripts/contracts-gate.sh {clippy|unused-deps|dependencies}" >&2
      exit 2
      ;;
  esac
done
