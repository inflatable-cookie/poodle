# UpdateStatus

Status: active contract

## 1. Purpose

- Component name: `UpdateStatus`
- Layer: composite
- Summary: the update mechanism — the information, the download, and
  install-and-restart. One component, props in and events out, embeddable
  anywhere: it renders inside `UpdateCenter`'s popover and drops into a settings
  panel without a wrapper.
- Composes: `Button`, `Progress`, `Spinner`, `AlertDialog`
- In scope: the five availability states, the progress states that supersede
  them, deferral and rejection notices, and the install confirmation
- Out of scope: channel selection and configuration (a consumer composition),
  any update authority logic, and any Longhorn knowledge

`UpdateStatus` is **authority-agnostic**. The update authority's reads arrive as
props; commands leave as events. It performs nothing itself — no fetch, no
download, no install. `MessageCenter` is the precedent: data in, callbacks out.

There is no Longhorn dependency, and none is possible. The prop shapes below are
**structural mirrors** of the authority's projections so the bridge is a plain
mapping; Longhorn's generated field maps (`UPDATE_FIELDS`,
`UPDATE_VARIANT_FIELDS`) can be asserted against these shapes and fail on drift.
The component never imports a Longhorn type.

## 2. Anatomy

```text
UpdateStatus
├── Head (state is the dominant element)
│   ├── Spinner (only while checking / verifying / installing)
│   └── Title
├── Body (supporting copy, when the state has any)
├── Progress (only while downloading)
├── Notice (deferral, neutral — or rejection, danger)
│   └── Retry action (when the cause/code permits one)
├── Actions (install + defer on an offer; check on idle/failure)
└── AlertDialog (install confirmation; closed otherwise)
```

## 3. Data Shapes

Structural mirrors of the authority's projections. Do not add or remove fields —
the drift assertion is the bridge's job, not a contract of tolerance.

```ts
type Channel = "production" | "beta" | "nightly";

type OfferReason = "staged" | "belowMinimumVersion" | "userInitiated";

type InstallManager =
  | "macAppStore" | "homebrewCask" | "homebrewFormula" | "flatpak"
  | "snap" | "appImage" | "nix" | "linuxDistribution";

type UpdateAvailabilityProjection =
  | { state: "offer"; version: string; reason: OfferReason; notes: string | null }
  | { state: "unavailableForTarget"; version: string }
  | { state: "upToDate" }
  | { state: "aheadOfChannel"; installed: string; channel: string }
  | { state: "withheldByRollout"; version: string }
  | { state: "managedElsewhere"; version: string; manager: InstallManager };

type UpdateProgressProjection =
  | { state: "idle" }
  | { state: "downloading"; fraction: number | null }
  | { state: "verifying" }
  | { state: "readyToInstall"; version: string }
  | { state: "installing"; version: string };

type DeferralCause =
  | { cause: "userPostponed" }
  | { cause: "workInFlight"; detail: string }
  | { cause: "installationNotWritable"; detail: string }
  | { cause: "externallyManaged"; manager: InstallManager; command: string | null }
  | { cause: "installFailed"; detail: string };

type UpdateRejectionCode =
  | "staleAuthority" | "noOffer" | "unavailable" | "channelMismatch" | "unreachable"
  | "signatureRejected" | "notWritable" | "malformedArtifact" | "installFailed";
```

## 4. Public Props

| Prop | Type | Default | Notes |
|------|------|---------|-------|
| `status` | `UpdateControllerStatus` | `{ kind: "idle" }` | The check lifecycle: `idle`, `loading`, `ready`, or `failed` with an `error`. |
| `availability` | `UpdateAvailabilityProjection \| undefined` | `undefined` | The resolved availability, when the check is `ready`. |
| `progress` | `UpdateProgressProjection \| undefined` | `undefined` | The install progress; non-`idle` progress supersedes the availability line. |
| `channel` | `Channel \| undefined` | `undefined` | The channel the install follows; shown with the installed version when up to date. |
| `installedVersion` | `string \| undefined` | `undefined` | The running version; shown when up to date. |
| `deferral` | `UpdateDeferral \| undefined` | `undefined` | A postponed install and its reason. Not a fault — rendered neutrally. |
| `lastRejection` | `UpdateRejectionCode \| undefined` | `undefined` | The last rejection code. The only fault; rendered in danger styling, except `malformedArtifact`, which replaces the availability line with the warning-toned invalid-artifact state. |
| `lastRejectionDetail` | `string \| null \| undefined` | `undefined` | The installer's detail for `lastRejection`, as supplied by the authority. Poodle passes it through unchanged and does not redact it; a host that redacts secrets must redact before passing it in. Shown as the body of the invalid-artifact state. |
| `aheadOfChannel` | `UpdateAheadOfChannel \| undefined` | `undefined` | The preferred source for the ahead-of-channel message (both versions). |
| `pending` | `boolean` | `false` | Disables the actions while a command is in flight. |
| `observe` | `((observer: () => void) => () => void) \| null` | `null` | **Web targets only** — the authority's subscription; the component re-derives on each notification. A native host rerenders with fresh props (see Native Binding). |
| `size` | `ControlSize \| null` | `null` | Explicit semantic size override. |
| `sizeRole` | `SemanticControlSizeRole` | `"control"` | Semantic size role used when inheriting presentation scale. |
| `density` | `ControlDensity \| null` | `null` | Explicit density override. |
| `installLabel` | `string` | `"Install and restart"` | Install action label. |
| `deferLabel` | `string` | `"Later"` | Defer action label. |
| `checkLabel` | `string` | `"Check for updates"` | Check action label. |
| `retryLabel` | `string` | `"Try again"` | Retry action label (deferral or rejection notices). |
| `downloadAgainLabel` | `string` | `"Download again"` | Download-again action label (invalid-artifact state). |
| `confirmInstall` | `boolean` | `true` | Whether install-and-restart confirms before emitting. It closes the application. |

### `observe` and prop freshness — a real runtime difference

`observe` lets a host pass **plain reads off a non-reactive controller** and
have the component refresh when the authority notifies. That works in Svelte
and **cannot work in React**, and the difference is structural rather than a
defect in either component:

- **Svelte 5** compiles props to lazy getters. Re-reading a prop inside a
  `notify`-tracked `$derived` re-evaluates the host's expression, so the fresh
  value arrives. Every prop that can move under `observe` must therefore be
  read through that derived — a prop read straight in the template is captured
  once at first render and never updates.
- **React** passes props by value. A child re-render triggered by `observe`
  re-runs with the *same* props the parent last rendered, so no amount of
  internal forcing produces a fresh `presence`. A React host must drive its own
  re-render — `useSyncExternalStore` over the same authority is the direct
  equivalent — and `observe` there only serves the nested component.

In the identical scenario (mount hidden, authority notifies, expect the trigger),
Svelte updates through its derived prop read while React requires the host to
drive a re-render.

## 5. Callbacks

| Callback | When It Fires | Payload | Notes |
|----------|---------------|---------|-------|
| `onCheck` | The check action is activated (idle, failure, or a rejection retry) | — | Re-runs the update check. |
| `onInstall` | The install action is activated and, when `confirmInstall`, confirmed | — | Installs and restarts. The host owns the operation. |
| `onDefer` | The defer action is activated on an offer | — | Postpones the offer ("not now", not "never"). |
| `onDownloadAgain` | The download-again action is activated on an invalid artifact (or its retry notice) | — | Re-runs prepare for the offered version. The host owns the operation. Never a re-check: a malformed artifact is terminal for the staged bytes. |

## 6. States

### Availability

| State | Title | Body | Actions |
|-------|-------|------|---------|
| `offer` | `Version {version} is available` | notes, when present | install, defer |
| `unavailableForTarget` | `No update for this system` | `Version {version} is not built for this system.` | none; no notice either, even after a retryable rejection |
| `upToDate` | `You're up to date` | `Version {installed} · {channel} channel`, when known | none |
| `aheadOfChannel` | `You're ahead of your channel` | `Installed {installed} · channel {channel}` | none |
| `withheldByRollout` | `Version {version} exists` | `Not staged to you yet.` | none |
| `managedElsewhere` | `Version {version} is available` | `Managed by {manager}.` | none |

### Progress

Supersedes the availability line while an install runs: `idle` (fall through),
`downloading` (a `Progress` bar — `fraction: null` renders indeterminate, never a
zero bar), `verifying`, `readyToInstall` (install action), `installing`.

### Invalid artifact

`lastRejection: "malformedArtifact"` replaces the availability line. The staged
bytes were discarded, so the offer beneath is no longer the story.

| State | Title | Body | Tone | Actions |
|-------|-------|------|------|---------|
| `invalidArtifact` | `The downloaded update was invalid` | `lastRejectionDetail`, when present | `warning` | download again |

Download again is not check again. It re-runs prepare for the offered version
and emits `onDownloadAgain`. The rejection message for the code is
`The downloaded update was invalid.`, and its retry is `downloadAgain`.

### The Five Wrong Messages

Rendered once in core (`updateStatusView`), so the two renderers cannot drift:

1. **A deferral is not a failure.** The command succeeded; `deferral` carries the
   reason (`workInFlight` detail is shown, with a retry). Only `lastRejection` is
   a fault.
2. **`fraction: null` is not zero.** A source without a content length renders an
   indeterminate bar; `fraction: 0` renders a zero bar. The two look different.
3. **`aheadOfChannel` is not `upToDate`.** Both versions sit in the sentence, from
   the `aheadOfChannel` read. It is correct behaviour, not a broken updater.
4. **`managedElsewhere` is information, not an error.** The version and manager are
   shown; `DeferralCause.externallyManaged`'s optional `command` is the upgrade
   command to show.
5. **`signatureRejected` offers no retry.** The artifact did not come from the
   signing key. No retry, and never phrased as a network problem.

## 7. Accessibility

- The state is text, not a form: titles are calm; buttons trail the state.
- The download bar is `role="progressbar"` with an indeterminate form carrying no
  `aria-valuenow`.
- Notices are `role="status"` (polite) — deferral and rejection alike are never
  announced as alerts.
- The install confirmation is an `AlertDialog` (role `alertdialog`) naming that
  the application will close and restart.

## 8. Token Usage

| Part | Recipe Hook | Fallback Token |
|------|-------------|----------------|
| rejection notice border | `--poodle-recipe-update-status-rejection-border` | danger 45% mix |
| rejection notice fill | `--poodle-recipe-update-status-rejection-fill` | danger 10% mix |
| rejection notice text | `--poodle-recipe-update-status-rejection-text` | `--poodle-color-text-primary` |
| danger title | — | `--poodle-color-status-danger` |
| warning title (invalid artifact) | — | `--poodle-color-status-warning` |

## 9. Framework Parity

Svelte and React share the same prop surface, defaults, copy (via the shared
`updateStatusView` derivation), events, and token usage. `observe` re-derives in
both web runtimes. Native copy resolves once through
`poodle_headless::update::update_status_view`.

### Native Binding

- Implemented: `UpdateStatusSpec`
  (`packages/contracts/components/src/update_status.rs`),
  `poodle_render::update_status`, GPUI specimen
  `packages/gpui/preview/src/specimens/update_status.rs`.
- `observe` is **web targets only**. A native host rerenders with fresh
  authority reads; there is no subscription field on the spec.
- `confirm_open` is host-owned overlay state. `confirmInstall` still decides
  whether Install opens that overlay or emits `on_install` directly.

## 10. Usage

```svelte
<script lang="ts">
  import { UpdateStatus } from "@inflatable-cookie/poodle-svelte";
  import type { UpdateAvailabilityProjection, UpdateControllerStatus } from "@inflatable-cookie/poodle-core";

  let status: UpdateControllerStatus = { kind: "ready" };
  let availability: UpdateAvailabilityProjection | undefined = {
    state: "offer", version: "1.4.0", reason: "staged", notes: "Bug fixes and improvements.",
  };
</script>

<UpdateStatus
  {status}
  {availability}
  onInstall={startInstall}
  onDefer={postpone}
  onCheck={checkNow}
/>
```
