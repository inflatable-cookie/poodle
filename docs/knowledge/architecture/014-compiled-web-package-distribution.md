# 014 Compiled Web Package Distribution

Status: accepted
Recorded: 2026-09-02
Owner: Poodle web packages and release tooling
Depends on: [System shape](001-poodle-system-shape.md),
[token and package layout](002-token-system-and-package-layout.md), and
[compiled web distribution contract](../specs/070-compiled-web-distribution-contract.md)

## Decision

Poodle's web package boundary is `dist/`. Consumers install compiled JavaScript,
declarations and assets without source, workspace aliases or a source fallback.
This lets browser and server consumers resolve the same package without needing
Poodle's source build environment.

Svelte has separate browser and server outputs because a single artifact cannot
satisfy both environments. Core and React use a single JavaScript lane. Shell
packages consume core styles and externalize their runtime dependencies. The
markdown entry isolates its parser from ordinary component imports.

The repo-owned build driver produces deterministic outputs and receipts;
installed certification exercises archives in a source-free consumer. Preview
applications consume built outputs but do not define release semantics.
[Spec 070](../specs/070-compiled-web-distribution-contract.md) owns the exact
compiled invariants, exports, roster and receipt schemas. The
[release manifest](../../../packages/release-manifest.json) owns publication
membership, and the [release contract](../contracts/release.md) owns the
candidate and publication procedure.
