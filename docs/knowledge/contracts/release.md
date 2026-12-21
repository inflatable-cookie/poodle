# Release

Poodle has two distribution paths under one lockstep version and tag. The
rules behind this procedure are in
[spec 071](../specs/071-fast-validation-and-npm-release-pipeline.md) (pipeline),
[spec 022](../specs/022-packaging-versioning-and-release-channel-rules.md)
(versioning and channels) and
[spec 044](../specs/044-deprecation-change-control-and-release-channel-operations.md)
(change control).

- **npm/web train** — the [release manifest](../../../packages/release-manifest.json)
  owns npm publication membership and package classification. The private root
  version is release metadata; the private React package follows the train for
  compiled validation.
- **Native train** — Cargo crates stay `publish = false`; applications depend
  on the same coordinated Poodle git tag as the npm release. Both trains move
  together in one candidate and one `vX.Y.Z` tag.

Versions stay `0.x`. Breaking changes may ship in a minor release and must be
called out in the changelog and release note.

Shared JavaScript library dependencies are declared as ranges, never exact
pins (operator ruling 2026-09-27), both by consumers and between libraries,
so a patch never forces a release elsewhere. Svelte and React require
`@inflatable-cookie/poodle-core` within the current minor, for example
`>=0.4.4 <0.5`, while the root and web package versions move in lockstep. Native
Poodle path dependencies carry the shared exact crate version, and native
consumers pin that set by tag. Third-party runtime dependencies use ranges
unless a stated reason keeps one exact. Release admission requires these shapes.

`CHANGELOG.md` and `docs/release-notes/` are release surfaces. Ordinary PR CI
(`test:web-pack-install` scope) rejects any change to them, so feature and
dependency PRs describe their user-visible changes in the PR description, and
the release candidate PR writes them into the changelog. The one exception is
a changelog-only maintenance PR that changes nothing else.

`.github/workflows/` is a release surface too, but the Bun runtime isn't
pinned there. Every workflow installs Bun with
`bun-version-file: "package.json"`, so `packageManager` is the single pin, and
upgrading Bun means changing `packageManager` (plus `bun.lock`). Ordinary PR
scope admits a workflow change only when its changed lines are either
setup-bun's `bun-version`/`bun-version-file` inputs or setup-effigy's quoted
semver `version` input inside its `with:` block. Every other line, including
the action's `uses:` reference, must stay byte-identical, and no lines may be
added or removed. Any other workflow edit needs operator approval.

The root `package.json` is a release surface for its version and its
published shape, but not for development tooling: an ordinary PR may change
root `devDependencies` alone, since they ship in no published package
(operator ruling 2026-09-29). It may also move `packageManager`, but only from
one exact `bun@x.y.z` pin to another.

Local release and certificate steps always use the Bun pinned by
`packageManager`, whatever Bun is on PATH: a differing host Bun fetches the
pinned one and never falls back to PATH, and the certificate output records the
Bun version it used.

Every release is operator-approved: releases and workflow dispatch are release
mutations (see [AGENTS.md](../../../AGENTS.md)). A failed release run is a
process failure, not a discovery: stop and return to planning.

## Candidate and publication steps

1. **Freeze release inputs.** On a candidate branch, run
   `effigy release:bump X.Y.Z` with a greater pre-1.0 version. It updates the
   lockstep JavaScript and Rust versions, internal dependency ranges and pins,
   the Bun workspace and install-smoke lock slices, and tracked codegen and GPUI locks;
   it restamps generated outputs without refreshing third-party resolutions, and appends
   `[X.Y.Z]: docs/release-notes/X.Y.Z.md` to `CHANGELOG.md`.
   Fold `changelog.d/*.md` into `CHANGELOG.md`, delete the fragments, add
   `docs/release-notes/<version>.md` and list it in the release-notes index.
   Commit these release inputs together. Admission accepts only the bounded
   changes described in [spec 071](../specs/071-fast-validation-and-npm-release-pipeline.md#candidate-admission).
2. **Prove the frozen commit.** With a clean worktree at that commit, run
   `effigy ci:rust`, `effigy check:gpui`, `effigy regressions:native`, and
   `effigy release:gpui-consumer`. The consumer selector creates a disposable
   local bare repository, tags HEAD and compiles a fresh consumer with the
   backend and the same GPUI crate identity; it does not tag the working
   repository.

   Run the live accessibility proof, `effigy test:gpui-ax-windowed`, only when
   the release changes GPUI rendering, native accessibility or the GPUI version
   since the previous tag (operator ruling 2026-12-19). Web-only changes, other
   dependency updates and preview or capture tooling do not need it. It opens
   windows, so each run needs operator approval, on a macOS host with
   Accessibility permission for its AXUIElement probe. If the candidate worker
   lacks that trust, the operator runs it during milestone QA on the same
   frozen commit.
3. **Bind evidence.** Capture the successful full native regression run ID and
   refresh the census against the frozen commit:
   `effigy update:gpui-census -- --record-selector-result <freeze-commit> <run-id> passed "effigy regressions:native passed"`.
   Commit the generated census artifacts as an evidence-only follow-up, then run
   `effigy test:gpui-census` and `effigy check:gpui-census`. Bind
   `docs/evidence/releases/v<version>-candidate.json`
   (`poodle.web-candidate-evidence.v1`) to the frozen `source_commit`, base,
   payload commits since the previous tag, manifest publication set, operator
   acceptance, `native_train_changed: true`, and focused evidence for both
   distribution paths, including the AX commit and result, or the reason the
   proof was not required. Commit that record as evidence; never substitute a
   different source commit for a gate.
4. **Certify and review.** Run `effigy release:web-certificate` once on the
   stable candidate head. It runs changed-range admission followed by a single
   build, pack and source-free install of the archive set. Record the certified
   head, result, archive hashes and identity-manifest digest in the PR. Do not
   stack `qa`, `ci:web` or a tag dry run on top. The candidate PR requires green required
   PR CI, review and operator approval before merge.
5. **Candidate run.** Push `release/X.Y.Z` pointing at the candidate PR head
   and dispatch `.github/workflows/release.yml` with `mode=candidate` on that
   branch. It reruns the web certificate and uploads the manifest's publication
   archives and their identity manifest. The job has a ten-minute ceiling.
   Admission derives the base from the merge-base before merge, or from the
   commit before the release-input and evidence commits after merge, so this
   run works on either side of the merge.
6. **Tag and publish.** After merge and operator approval, create an annotated
   `vX.Y.Z` tag on that same certified candidate head. Dispatch `release.yml`
   with `mode=publish` on the tag and `candidate-run-id` set to the successful
   candidate run. It verifies the downloaded archives against the tag and
   identity manifest, then publishes those exact archives with npm trusted
   publishing. The immutable tag is also the native release. Never move or reuse
   a tag, rebuild the archives for publication, or publish the crates to
   crates.io.

### Crates and consumer address

Every Cargo package remains `publish = false`. The
[release manifest](../../../packages/release-manifest.json) distinguishes
public-intent native packages from internal tooling.

An application pins public packages from one release tag. For example:

```toml
[dependencies]
poodle-node = { git = "https://github.com/inflatable-cookie/poodle", tag = "vX.Y.Z", package = "poodle-node" }
poodle-gpui-node-backend = { git = "https://github.com/inflatable-cookie/poodle", tag = "vX.Y.Z", package = "poodle-gpui-node-backend" }
gpui = { package = "gpui-unofficial", version = "~1.30.2" }
```

Match the backend's [GPUI version range](../../contracts/003-native-accessibility.md#gpui-version-policy)
so the application resolves one crates.io GPUI identity. The application locks
its own exact version. The native packages are pre-1.0. Breaking changes follow
the repository's 0.x version policy and ship under a new coordinated tag.

If the tagged workflow wrapper itself fails before publication, a reviewed
wrapper-only repair may dispatch publish from `main` with `release-tag` set to
the existing tag. The same candidate run still supplies the archives; the tag
never moves. Like any other workflow edit, a `release.yml` repair fails
ordinary `test:web-pack-install` scope and merges by operator override.

## Verify

- The publish run's bounded registry check sees the publication set at the new
  version. It retries reads only, never `npm publish`: up to 36 attempts, 10 s
  apart, each with `npm view --prefer-online`. npm can take minutes to expose a
  trusted publish, and without revalidation the first miss stayed cached
  (`0.4.2`, `0.4.4` and `0.4.5` went red after a successful publish). If the
  check still fails after "Publish the certified archives" succeeded, confirm
  with `npm view <package>@<version> version`. Never rerun publish for a
  version npm has accepted.
- A fresh, source-free consumer installs the published versions from the
  registry and resolves the public entry points (types, SSR and browser).
- `npm view @inflatable-cookie/poodle-svelte dist-tags` shows the new `latest`.

## Roll back

- Nothing published: fix forward on a new candidate. Retract the tag only when
  nothing was published from it.
- Published: npm versions are immutable. Ship a fixed patch release through the
  same steps; deprecate the bad version with `npm deprecate` if consumers must
  be warned. Never re-publish or move a tag.
