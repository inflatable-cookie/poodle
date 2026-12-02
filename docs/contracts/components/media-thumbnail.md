# MediaThumbnail

Status: contract

## 1. Purpose

- Component name: `MediaThumbnail`
- Layer: `composites`
- Summary: a framed preview surface for image, audio, video, document, or
  embed-oriented assets with aspect-ratio control and state posture
- In scope: aspect-ratio framing, preview placeholder with fallback icon,
  loading/error/empty posture, badge overlay, play indicator, optional
  title/meta caption, compact presentation mode, contained or cropped image fit
- Out of scope: real playback engines, zooming, annotation tools, file
  fetching, or app-specific asset actions

## 2. Types

### MediaKind

```ts
type MediaKind = "image" | "audio" | "video" | "document" | "embed" | "pdf" | "other";
```

`pdf` and `other` resolve to `document` for the data attribute, the fallback
icon and the placeholder. Svelte is the reference for this domain. The Rust
`MediaKind` has five variants and no `pdf` or `other`; that is an open gap to
port, not an accepted delta.

### MediaState

```ts
type MediaState = "ready" | "loading" | "error" | "empty";
```

### AspectRatio

```ts
type AspectRatio = "auto" | "square" | "landscape" | "portrait" | "video";
```

## 3. Anatomy

```text
[Root]  <figure> data-kind, data-state, data-aspect-ratio, data-presentation, data-fit
  ├── [Frame]
  │     ├── [Content]  (state="ready")
  │     │     ├── slot:default  OR  [Placeholder]  fallback icon
  │     │     └── [Play Indicator]  (audio/video only)
  │     ├── [State Display]  (state != "ready")
  │     │     ├── <strong> stateTitle
  │     │     └── <p> stateMessage  (non-compact only)
  │     └── [Badge]  (optional, all states)
  └── [Caption]  (non-compact, when title or meta present)
        ├── <strong> title
        └── <span> meta
```

| Part | Required | Description |
|------|----------|-------------|
| Root | yes | `<figure>` element with data attributes |
| Frame | yes | aspect-ratio constrained preview area |
| Placeholder | no | fallback icon when no slot content and state is ready |
| Play Indicator | no | play/music icon overlay for audio/video kinds |
| State Display | yes (when not ready) | title, optional message, and loading spinner when applicable |
| Badge | no | positioned overlay label (top-right) |
| Caption | no | title and meta below frame (hidden in compact mode) |

## 4. Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `kind` | `MediaKind` | `"image"` | no | media type; determines fallback icon and play indicator. `pdf` and `other` resolve to `document`. |
| `state` | `MediaState` | `"ready"` | no | content posture |
| `aspectRatio` | `AspectRatio` | `"landscape"` | no | frame aspect ratio; `"auto"` uses content/min-height rather than a fixed ratio |
| `title` | `string \| null` | `null` | no | caption heading below frame |
| `badge` | `string \| null` | `null` | no | overlay badge text |
| `meta` | `string \| null` | `null` | no | caption secondary text below title |
| `ariaLabel` | `string \| null` | `null` | no | accessible label; falls back to `title` |
| `stateTitle` | `string \| null` | `null` | no | heading for non-ready states; auto-defaults per state |
| `stateMessage` | `string \| null` | `null` | no | body text for non-ready states; hidden in compact mode |
| `presentation` | `"default" \| "compact"` | `"default"` | no | compact hides caption and state message |
| `fit` | `"cover" \| "contain"` | `"cover"` | no | object-fit mode applied to image content |
| `frameWidth` | `"fill" \| "xl" \| number \| string \| null` | `"fill"` | no | explicit frame width; `"fill"` stretches to parent width, `"xl"` applies a preset wide size, number sets px width, string sets arbitrary CSS value, null removes inline width |
| `frameMinHeight` | `number \| string \| null` | `null` | no | optional minimum frame height; numbers are treated as px |
| `frameMaxHeight` | `number \| string \| null` | `null` | no | optional maximum frame height; numbers are treated as px |

### Behavior Machine

Behavior classification: styled-only (no machine)

Rendering and composition only, or interaction fully delegated to composed
Poodle primitives / native elements; no component-owned behavioral state
beyond plain props. Classified in the long-tail sweep.

## 5. Snippets

| Snippet | Purpose | Fallback |
|---------|---------|----------|
| `children()` | media content inside the frame (image, SVG, video element, etc.) | placeholder icon based on `kind` |

## 6. Events

No component-owned events.

## 7. States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| ready | `state="ready"` | slot content or placeholder icon visible |
| loading | `state="loading"` | state display with shared grid spinner and "Loading preview" title |
| error | `state="error"` | state display with "Preview unavailable" title |
| empty | `state="empty"` | state display with "No preview" title |

### State Title Defaults

When `stateTitle` is null, the component uses these defaults:

- loading: "Loading preview"
- error: "Preview unavailable"
- empty/other: "No preview"

## 8. Accessibility

- Element: `<figure>` with `aria-label` (falls back to `title`)
- `aria-busy="true"` when state is loading
- Play indicator: `aria-hidden="true"` (decorative)
- Placeholder icon: `aria-hidden="true"` (decorative)
- Textual identity must remain available when visual preview cannot render

## 9. Visual Rules And Precise CSS

### Data Attributes

| Attribute | Element | Values |
|-----------|---------|--------|
| `data-kind` | root `<figure>` | `"image"`, `"audio"`, `"video"`, `"document"`, `"embed"` |
| `data-state` | root `<figure>` | `"ready"`, `"loading"`, `"error"`, `"empty"` |
| `data-aspect-ratio` | root `<figure>` | `"auto"`, `"square"`, `"landscape"`, `"portrait"`, `"video"` |
| `data-presentation` | root `<figure>` | `"default"`, `"compact"` |
| `data-fit` | root `<figure>` | `"cover"`, `"contain"` |

### Fallback Icons By Kind

| Kind | Icon |
|------|------|
| image | `image` |
| audio | `music` |
| video | `play` |
| document | `file-text` |
| embed | `external-link` |

`pdf` and `other` fall back to the `file-text` icon, as `document` does.

### Root

| Property | Value |
|----------|-------|
| display | `grid` |
| gap | `var(--poodle-space-stack-sm)` |
| margin | `0` |

#### Root Compact (`[data-presentation="compact"]`)

| Property | Value |
|----------|-------|
| gap | `0` |

### Frame

| Property | Value |
|----------|-------|
| position | `relative` |
| overflow | `hidden` |
| border | `0.0625rem solid var(--poodle-style-surface-border)` |
| border-radius | `calc(var(--poodle-radius-surface) - 0.125rem)` |
| background | `var(--poodle-recipe-media-thumbnail-frame-fill, var(--poodle-style-surface-fill))` |

### Frame Media Children

| Selector | Property | Value |
|----------|----------|-------|
| `img`, `svg` | display | `block` |
| `img`, `svg` | width | `100%` |
| `img`, `svg` | height | `100%` |
| `img` | object-fit | `var(--poodle-media-thumbnail-object-fit, cover)` |
| `svg` | object-fit | `contain` |

### Aspect Ratios

| data-aspect-ratio | CSS aspect-ratio |
|-------------------|------------------|
| `square` | `1 / 1` |
| `landscape` | `16 / 10` |
| `portrait` | `3 / 4` |
| `video` | `16 / 9` |
| `auto` | `auto` |

### Fit

| data-fit | Effect |
|----------|--------|
| `cover` | images fill and crop to the frame |
| `contain` | images remain fully visible within the frame |

### Placeholder

| Property | Value |
|----------|-------|
| display | `grid` |
| place-items | `center` |
| width | `100%` |
| height | `100%` |
| padding | `var(--poodle-space-panel-y) var(--poodle-space-panel-x)` |
| icon font-size | `1.75rem` |
| icon color | `var(--poodle-color-text-secondary)` |

### State Display

| Property | Value |
|----------|-------|
| display | `grid` |
| gap | `var(--poodle-space-stack-sm)` |
| align-content | `end` |
| justify-items | `start` |
| padding | `var(--poodle-space-panel-y) var(--poodle-space-panel-x)` |
| text-align | `left` |
| background | `var(--poodle-recipe-media-thumbnail-state-fill, var(--poodle-style-surface-fill))` |
| width | `100%` |
| height | `100%` |

When `state="loading"`, the state display prepends the shared
[`Spinner`](spinner.md) primitive with `variant="grid"`,
`tone="accent"`, and size `md` in default presentation or `sm` in compact
presentation.

#### State Display Compact

| Property | Value |
|----------|-------|
| align-content | `center` |
| padding | `0.875rem` |
| strong font-size | `var(--poodle-style-typography-thumbnailTitle-size)` |
| strong line-height | `var(--poodle-style-typography-thumbnailTitle-lineHeight)` |

### State Text

| Element | Property | Value |
|---------|----------|-------|
| `p` | color | `var(--poodle-color-text-secondary)` |
| `p` | font-size | `var(--poodle-style-typography-secondary-size)` |
| `p` | line-height | `var(--poodle-style-typography-leading-relaxed)` |
| `strong`, `p` | margin | `0` |

### Caption

| Property | Value |
|----------|-------|
| display | `grid` |
| gap | `0.125rem` |

#### Caption Title

| Property | Value |
|----------|-------|
| font-size | `var(--poodle-style-typography-thumbnailTitle-size)` |
| line-height | `var(--poodle-style-typography-thumbnailTitle-lineHeight)` |

#### Caption Meta

| Property | Value |
|----------|-------|
| color | `var(--poodle-color-text-secondary)` |
| font-size | `var(--poodle-style-typography-secondary-size)` |
| line-height | `var(--poodle-style-typography-leading-relaxed)` |

### Badge

| Property | Value |
|----------|-------|
| position | `absolute` |
| top | `0.625rem` (default) / `0.5rem` (compact) |
| right | `0.625rem` (default) / `0.5rem` (compact) |
| display | `inline-flex` |
| align-items | `center` |
| justify-content | `center` |
| min-height | `1.5rem` |
| padding | `0 0.625rem` |
| border-radius | `var(--poodle-radius-control)` |
| backdrop-filter | `blur(1rem)` |
| background | `var(--poodle-recipe-media-thumbnail-badge-fill, var(--poodle-style-surface-floatingFill))` |
| color | `var(--poodle-color-text-primary)` |
| font-size | `var(--poodle-style-typography-pillLabel-md-size)` |
| font-weight | `var(--poodle-style-typography-pillLabel-weight)` |
| letter-spacing | `0.04em` |
| text-transform | `uppercase` |

### Play Indicator

| Property | Value |
|----------|-------|
| position | `absolute` |
| left | `0.625rem` |
| bottom | `0.625rem` |
| display | `inline-flex` |
| align-items | `center` |
| justify-content | `center` |
| width | `2rem` |
| height | `2rem` |
| border-radius | `var(--poodle-radius-control)` |
| backdrop-filter | `blur(1rem)` |
| background | `var(--poodle-recipe-media-thumbnail-play-fill, var(--poodle-style-surface-floatingFill))` |
| color | `var(--poodle-color-text-primary)` |
| font-size | `var(--poodle-style-typography-glyph-media-size)` |

### Light Theme Overrides

None.

## 10. Composition

- Composes: `Icon` (from primitives)
- Used by: `MediaPreview`

### Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| `kind` values `pdf` and `other` exist in Svelte and React only. The Rust `MediaKind` has `Image`, `Audio`, `Video`, `Document` and `Embed`, so the Rust spec and GPUI cannot represent them. | Not allowed: Svelte is the reference, so this is an open gap to port, not an accepted delta. | open gap to port | Add `Pdf` and `Other` to the Rust `MediaKind`, its render mapping and GPUI, then clear the value-domain baseline key `media-thumbnail\|kind\|rust\|contract-wider`. |

## 11. Specimen Definitions

### Image Thumbnails

| Label | Props/Config | Expected Visual |
|-------|-------------|-----------------|
| Photo 1 | `kind="image"`, `title="Photo 1"`, `badge="New"`, `aspectRatio="square"` | square thumbnail frame with image placeholder and New badge |
| Photo 2 | `kind="image"`, `title="Photo 2"`, `meta="2.4 MB"`, `aspectRatio="square"` | square thumbnail frame with image placeholder and size metadata |
| Clip | `kind="video"`, `title="Clip"`, `badge="HD"`, `meta="1:24"`, `aspectRatio="square"` | square thumbnail frame with video placeholder, HD badge, and duration metadata |

### Compact Presentation

| Label | Props/Config | Expected Visual |
|-------|-------------|-----------------|
| Report.pdf | `kind="document"`, `title="Report.pdf"`, `presentation="compact"`, `aspectRatio="landscape"` | compact landscape thumbnail with document placeholder |
| Interview.mp3 | `kind="audio"`, `title="Interview.mp3"`, `presentation="compact"`, `aspectRatio="landscape"` | compact landscape thumbnail with audio placeholder |

### Loading State

| Label | Props/Config | Expected Visual |
|-------|-------------|-----------------|
| Loading | `kind="image"`, `state="loading"`, `aspectRatio="square"` | square thumbnail frame showing grid spinner, loading title, and optional message |
