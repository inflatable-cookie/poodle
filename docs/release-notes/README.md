# Release notes

Per-version release notes for Poodle's public-intent (preview-channel) packages.
Policy: `docs/specs/022-packaging-versioning-and-release-channel-rules.md` and
`docs/specs/044-deprecation-change-control-and-release-channel-operations.md`.

Every preview package on a real version (anything past the `0.0.0` baseline)
must have a `docs/release-notes/<version>.md` that lists the package and its
change class. This is enforced by `docs:lint`.

Each note records, per the Release Note Rule:

- which packages changed
- whether the change affects public-intent entry points
- whether the change is additive, behavioral, or breaking
- what downstream evaluators should re-check

Still pre-release: breaking changes may occur in `0.x`; no `stable` channel
exists yet.

## Versions

- [0.8.3](0.8.3.md) — 2026-12-21 — refines `DataTable` actions and focus,
  keeps character counts inside `TextInput`, and removes leftover letter spacing.
- [0.8.2](0.8.2.md) — 2026-12-21 — refreshes cards, media, logs and history,
  and fixes ghost `Select` chevron spacing.
- [0.8.1](0.8.1.md) — 2026-12-21 — fixes the ghost `Select` keyboard focus
  ring, `LogList` stream timestamps and clipped `MediaThumbnail` state messages.
- [0.8.0](0.8.0.md) — 2026-12-21 — `IconButton` defaults to `ghost` in
  Svelte and React. Design sweep group 3 flattens buttons, pills, selection
  controls and tabs.
- [0.7.1](0.7.1.md) — 2026-12-21 — design sweep group 2 brings sentence-case
  labels and titles to the shared web styles, with wide `DetailSection`
  titles using the 19px section-title role.
- [0.7.0](0.7.0.md) — 2026-12-20 — **breaking (CSS recipe hooks):** design sweep
  group 1 visual redesign for eight components (`ListCard`, `NavCard`,
  `SidebarNav`, `Callout`, `RemediationBanner`, `EmptyState`, `ToastStack`,
  `OrderBy`), `FileUpload` contrast fix on web and native, `box-sizing` fixes,
  and updated package READMEs.
- [0.6.6](0.6.6.md) — 2026-12-20 — fix Svelte dev SSR crash when passing
  elements into Poodle components through children or snippets.
- [0.6.5](0.6.5.md) — 2026-12-19 — readable ListCardCounter and muted text in
  every theme, unified overlay focus return, ConfirmAction keyboard triggers,
  and GPUI counter hover and muted-text parity.
- [0.6.4](0.6.4.md) — 2026-12-19 — dialog, drawer and ListCard focus fixes,
  ListCard keyboard access, and ignored late async results.
- [0.6.3](0.6.3.md) — 2026-12-19 — readable custom-accent pills, theme-matched
  native controls, and confirmation dialog and Menubar fixes.
- [0.6.2](0.6.2.md) — 2026-12-19 — menu focus restoration, embed
  allow-list hardening, stylesheet fixes and native dependency updates.
- [0.6.1](0.6.1.md) — 2026-12-18 — ListCard overflow and ErrorBoundary
  message fixes, web overlay bindings, and GPUI preview improvements.
- [0.6.0](0.6.0.md) — 2026-12-02 — **breaking** core root export changes,
  runtime custom themes, Lucide 1.85.0 and native parity fixes.
- [0.5.3](0.5.3.md) — 2026-12-01 — resolved colours across web and GPUI,
  a 0.75 contrast default, and Solarized Light.
- [0.5.2](0.5.2.md) — 2026-11-29 — generated input slugs turn underscores
  into hyphens, Chrome and native rendering fixes, and 14 additive colour tokens.
- [0.5.1](0.5.1.md) — 2026-11-29 — **breaking (native only):** GPUI moves to
  1.30.x and the Rust floor rises. Web: new type-role tokens and style cleanup,
  default look unchanged.
- [0.5.0](0.5.0.md) — 2026-11-28 — **breaking:** the low-noise style is the
  default and `quiet` is removed, `splitTokenInput` takes a separator list, and
  the native Jetstream backend is gone. Consumer migration steps are in the note.
- [0.4.16](0.4.16.md) — 2026-11-26 — explicit Longhorn update states
  (`unavailableForTarget`, `malformedArtifact` / `downloadAgain`), experimental
  opt-in `quiet` rendering style groundwork (default look unchanged), portable
  active-option/selection policies, tag combobox recipe, installable Svelte
  skill, and native conformance/specimen groundwork.
- [0.4.15](0.4.15.md) — 2026-11-05 — viewport-safe cascading menus, native
  preview bounds/motion fixes, and build/capture tooling.
- [0.4.14](0.4.14.md) — 2026-10-08 — Listbox composite across Svelte, React,
  shared Rust and GPUI.
- [0.4.13](0.4.13.md) — 2026-10-08 — Keyboard equal-row layout, icon-geometry
  realize helper, native preview window bounds and Jetstream preview repair.
- [0.4.12](0.4.12.md) — 2026-10-07 — first coordinated npm/web and native
  git-tag release; native Toolbar instance ids and GPUI focus fixes.
- [0.4.11](0.4.11.md) — 2026-10-06 — patch candidate fixing drag and drop for
  releases off the handle; core and Svelte publication set
- [0.4.10](0.4.10.md) — 2026-10-06 — patch candidate fixing Collapsible and
  Accordion opening to zero height; core and Svelte publication set
- [0.4.9](0.4.9.md) — 2026-10-05 — patch candidate with ContextMenu focus
  restoration on close, PasswordRequirements semantics and a GPUI motion-plan
  fix; core and Svelte publication set
- [0.4.8](0.4.8.md) — 2026-10-04 — additive patch candidate with Tabs fill as
  a flex/grid child, panelScroll, chrome tokens and data-part hooks; core and
  Svelte publication set
- [0.4.7](0.4.7.md) — 2026-09-30 — additive patch candidate with history and
  pin icons, a surface hover token, FormLayout alerts, unfiltered searchable
  Select, and the Svelte optional-parameter packaging fix; core and Svelte
  publication set
- [0.4.6](0.4.6.md) — 2026-09-27 — additive patch candidate with ListCard
  eyebrow, Pill dismiss, and SidebarNav per-item context menu; core and Svelte
  publication set
- [0.4.5](0.4.5.md) — 2026-09-27 — additive patch candidate with SidebarNav
  item end labels and ranged web dependencies; core and Svelte publication set
- [0.4.4](0.4.4.md) — 2026-09-27 — additive patch candidate superseding
  unpublished 0.4.3; Text/Code wrap, IconButton `data-*`, dependency refresh,
  and Bun 1.4.2; core and Svelte patch candidate
- [0.4.3](0.4.3.md) — 2026-09-27 — Text/Code wrap, IconButton `data-*`
  forwarding, JavaScript dependency refresh, and Bun 1.4.2; not published,
  superseded by the 0.4.4 candidate
- [0.4.2](0.4.2.md) — 2026-09-14 — Svelte Tabs cross-window bridge repair,
  slider drag containment, explicit Menu names, and reliable certified-archive
  publication; core and Svelte patch candidate
- [0.4.1](0.4.1.md) — 2026-09-13 — accepted web UX corrections for the
  Slider family, editor presentation sizing, rich-text image picking, and
  tooltip input modality; core and Svelte patch candidate
- [0.4.0](0.4.0.md) — 2026-09-12 — Slider/RangeSlider presentation
  replacement, safe-by-default markdown preview, and the `./editor` and
  `./rich-text` web editor entries; core and Svelte published 2026-09-13
- [0.3.0](0.3.0.md) — 2026-09-02 — immutable candidate with HistoryCenter
  v3 and the root markdown migration; not published
- [0.2.3](0.2.3.md) — 2026-08-30 — prepared but unpublished triggerless
  `ContextMenu` overlay, carried into the `0.3.0` candidate
  composition (`trigger={false}`)
- [0.2.2](0.2.2.md) — 2026-08-24 — corrects the `0.2.1` public GPUI
  dependency-identity defect; restores crates.io GPUI 0.2.2 and replaces
  fork-only offscreen capture with a non-activating window diagnostic
- [0.2.1](0.2.1.md) — 2026-08-23 — registry-release replacement for the
  unpublished `0.2.0` tag; same product payload, repaired npm bootstrap
- [0.2.0](0.2.0.md) — 2026-08-23 — tagged candidate on the frozen 175-component
  Svelte denominator (42 new components, Breadcrumb item icons, focus-ring
  channel; Tabs/Popover/Pill/Icon and Rust presentation-cascade breaks); npm
  workflow stopped before publication
- [0.1.0](0.1.0.md) — 2026-07-24 — first documented preview release (12-theme
  set, ThemeSelect, FilterBuilder, `@inflatable-cookie/poodle-react`; theme id renames)
