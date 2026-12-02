# 071 Fast Validation And npm Release Pipeline

Status: active
Updated: 2026-10-07
Depends on: `022-packaging-versioning-and-release-channel-rules.md`,
`044-deprecation-change-control-and-release-channel-operations.md`,
`070-compiled-web-distribution-contract.md`

## Purpose

Make validation observable and bounded, and make npm release a short packaging
operation over an already reviewed web candidate. The complete headless board
may include native and GPUI proof, but the npm lane never does.

## Release channels

The [release manifest](../../../packages/release-manifest.json) owns npm
publication membership. Scripts and workflow checks derive the set from that
authority. The npm workflow is web-only; native proof and the shared tag are
covered by the [release contract](../contracts/release.md).

## Candidate admission

Candidate admission is generic. Active policy must not contain a generation
ID, task ID, source version or target version.

The classifier derives base and target versions from the compared commits and
admits a candidate only when:

- the target is a valid greater pre-1.0 semantic version;
- root, core, Svelte, React and every Cargo crate move in exact lockstep;
- Svelte and React require `@inflatable-cookie/poodle-core` as the
  current-minor range (`>=<target> <0.<minor+1>`), and `bun.lock` resolves
  those packages at the target; an exact or wrong-floor requirement fails
  closed;
- Rust manifests change only crate versions and versioned intra-repository
  Poodle path pins; the two tracked GPUI locks change only local Poodle package
  versions and their explicit version references;
- the changelog and one matching release note describe the target;
- every other change is a bounded release input or execution record declared
  by release policy.

Partial bumps, arbitrary source, workflow, registry, package-membership or
uncoordinated native changes fail closed with the specific violated rule.
Historical release-specific modes are evidence, not templates for the next
release.

## Validation graph

Validation has named leaves and explicit ownership:

- required PR CI proves source behavior;
- the web archive certificate builds core/Svelte once, packs once and installs
  those same archives into a source-free consumer;
- the complete headless board composes web, Rust, native/GPUI and policy leaves
  without repeating a leaf already covered transitively;
- foreground/windowed capture stays separately operator-authorized.

Changed-range admission and archive certification are separate selectors.
Read-only independent groups may run concurrently. Generators run once before
their check consumers or support a read-only check mode. Package builds and
Cargo targets are reused inside a board, not rebuilt by each nested selector.

Every board emits a child start line, completion line and elapsed time while it
runs. A silent aggregate process is invalid. Each expensive child has a bounded
timeout and terminates owned descendants on failure. A final machine-readable
summary names the slowest leaves, cached/reused work and failure.

## Hosted npm protocol

The hosted workflow certifies a candidate archive set, then verifies and
publishes those exact archives from the named candidate run. It does not rebuild
during publication. Registry availability uses a bounded read-only retry; it
never repeats publication. The [release contract](../contracts/release.md)
contains the steps and recovery route.

## Runtime budgets

- The npm workflow uses `ubuntu-latest`, installs no Rust/Cargo tooling and has
  a ten-minute hard job timeout. Candidate target is under three minutes;
  publish target is under two.
- The complete headless board target is under ten minutes warm and fifteen
  minutes cold on the supported development/CI machines. No child may run
  silently for more than five minutes.
- A board still active at its hard ceiling is a failed process. Stop and
  escalate; never wait hours for an unexplained selector.
- A clean timeout is containment, not acceptance. Every required leaf must
  pass before validation optimization is complete; an over-budget leaf stays
  an open repair obligation with its coverage intact.
- Workers run a baseline board at most once and a final board at most once for
  an optimization task. They use focused leaves between those points.

## Automation guard

The release checker proves structure rather than freezing incidental workflow
steps. It requires:

- one Effigy npm certificate entry in candidate mode;
- no aggregate, Rust, native, GPUI selector or setup;
- Linux runner and the hard timeout;
- candidate artifact and publish-time identity checks;
- publication of archives rather than package directories;
- tag plus explicit publish-mode mutation guards;
- publication membership derived from the release manifest.

The root Effigy release gate points at the same npm certificate. Aggregate
repository QA keeps its own name and is never release authority.
