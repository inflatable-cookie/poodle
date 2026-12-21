# Card

Status: detailed contract

## 1. Purpose

- Component name: `Card`
- Layer: `foundation`
- Summary: a contained surface for grouping related content with optional media,
  header, body, and footer regions, with density-driven spacing adjustments
- In scope: default, outlined, and elevated variants; vertical, horizontal, and
  compact layouts; interactive and selected states; optional media, header,
  body, and footer snippets
- Out of scope: card carousels, card grids (see NavCardGrid), drag-and-drop
  reordering

## 2. Anatomy

```text
[Root .card]  <article>
  ├── [Media .card__media]  (optional, via mediaContent snippet)
  ├── [Header .card__header]  (optional, via header snippet)
  ├── [Body .card__body]  (children snippet)
  └── [Footer .card__footer]  (optional, via footer snippet)
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Root | yes | grid container with variant-driven styling | background, border, radius, shadow, padding, gap |
| Media | no | overflow-clipped region for images or video | overflow, border-radius |
| Header | no | title and metadata region | typography |
| Body | yes | primary content area via children snippet | — |
| Footer | no | action or metadata row without a top divider | — |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `variant` | `"default" \| "outlined" \| "elevated"` | `"default"` | no | visual treatment |
| `layout` | `"vertical" \| "horizontal" \| "compact"` | `"vertical"` | no | content arrangement |
| `density` | `"compact" \| "default" \| "comfortable" \| null` | `null` | no | explicit density override for card spacing; when null, resolves from inherited presentation |
| `interactive` | `boolean` | `false` | no | enables hover/focus states and pointer cursor |
| `selected` | `boolean` | `false` | no | accent border and shadow treatment |
| `media` | `boolean` | `false` | no | enables media slot region |
| `ariaLabel` | `string \| null` | `null` | no | accessible name when interactive |
| `class` | `string` | `""` | no | **Web targets only** — styling passthrough merged onto the root |

### Snippets

| Snippet | Purpose |
|---------|---------|
| `mediaContent()` | image or video content, clipped to the card radius |
| `header()` | title, subtitle, or metadata content |
| `children()` | primary body content |
| `footer()` | actions or supplementary metadata without a top divider |

### Controlled And Uncontrolled

- Display component; no internal state. `interactive` and `selected` are
  externally controlled.

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| default | resting | plain fill (`surface.fill`), transparent border-box edge, no shadow |
| outlined | `variant="outlined"` | transparent fill, 16% `text.primary` border, no shadow |
| elevated | `variant="elevated"` | `background.elevated` fill, transparent border-box edge, soft two-layer shadow |
| interactive hover | pointer enters (when interactive) | fill shift only (outlined keeps its edge, elevated keeps its shadow), no accent border |
| selected | `selected=true` | neutral selection fill (`selection.itemFill`), transparent border-box edge |
| compact | `layout="compact"` | reduced padding and gap |
| compact density | `density="compact"` or inherited compact presentation | tighter padding, gap, and footer spacing |
| comfortable density | `density="comfortable"` or inherited comfortable presentation | looser padding, gap, and footer spacing |

### Behavior Machine

Behavior classification: styled-only (no machine)

Rendering and composition only, or interaction fully delegated to composed
Poodle primitives / native elements; no component-owned behavioral state
beyond plain props. Classified in the long-tail sweep.

## 5. Events

| Event | When It Fires | Payload | Notes |
|-------|---------------|---------|-------|
| — | — | — | Card itself emits no events; delegates to slot content |

## 6. Accessibility

### Semantics

- Root element: `<article>`
- When interactive: CSS `cursor: pointer` is applied; no ARIA roles, keyboard interaction, or focus management are currently implemented (see Known Deltas)
- Landmark: none

### Keyboard

| Key | Behavior |
|-----|----------|
| `Tab` | moves focus to next focusable element |

### Focus And Announcement

- non-interactive cards are not focusable
- interactive cards do not currently receive focus (see Known Deltas)

## 7. Layout

### Sizing

- Vertical: single-column grid, content stacks top to bottom
- Horizontal: two-column grid `auto 1fr`, media in left column spanning all rows
- Compact: reduced padding and gap

### Composition

- parent expectations: page grids, dashboard layouts, list views
- child expectations: media, header, body, footer via snippets
- resizing: fills parent width, height auto-fits content

## 8. Token Usage — Exact Values

### CSS Custom Properties

| Var | Value |
|-----|-------|
| `--poodle-card-radius` | `var(--poodle-recipe-card-radius, var(--poodle-radius-surface))` |
| `--poodle-card-fill` | `var(--poodle-recipe-card-fill, var(--poodle-style-surface-fill))` |
| `--poodle-card-border` | `var(--poodle-recipe-card-border, var(--poodle-style-surface-border))` |
| `--poodle-card-shadow` | `var(--poodle-recipe-card-shadow, var(--poodle-style-surface-shadow))` |
| `--poodle-card-divider` | `var(--poodle-recipe-card-divider, transparent)` |
| `--poodle-card-hover-fill` | `var(--poodle-recipe-card-hover-fill, color-mix(in srgb, var(--poodle-style-selection-itemFill) 55%, var(--poodle-card-fill)))` (outlined uses `5%` `text.primary` over `transparent`) |
| `--poodle-card-hover-border` | `var(--poodle-recipe-card-hover-border, var(--poodle-card-border))` |
| `--poodle-card-hover-shadow` | `var(--poodle-recipe-card-hover-shadow, var(--poodle-card-shadow))` |
| `--poodle-card-gap` | density/layout-controlled internal gap |
| `--poodle-card-padding-block` | density/layout-controlled block padding |
| `--poodle-card-padding-inline` | density/layout-controlled inline padding |

### Root (base — default variant)

| Property | Value |
|----------|-------|
| `display` | `grid` |
| `align-content` | `start` |
| `gap` | `var(--poodle-card-gap)` |
| `padding` | `var(--poodle-card-padding-block) var(--poodle-card-padding-inline)` |
| `border` | `var(--poodle-border-width-default) solid var(--poodle-card-border)` |
| `border-radius` | `var(--poodle-card-radius)` |
| `background` | `var(--poodle-card-fill)` |
| `--poodle-surface` | `var(--poodle-card-fill)` |
| `box-shadow` | `var(--poodle-card-shadow)` |

### Outlined variant

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-card-fill, transparent)` |
| `border-color` | `var(--poodle-recipe-card-outlined-border, color-mix(in srgb, var(--poodle-color-text-primary) 16%, transparent))` |
| hover fill | `var(--poodle-recipe-card-hover-fill, color-mix(in srgb, var(--poodle-color-text-primary) 5%, transparent))` |
| hover border | `var(--poodle-recipe-card-hover-border, var(--poodle-card-border))` |

### Elevated variant

| Property | Value |
|----------|-------|
| `border-radius` | `var(--poodle-card-radius)` |
| `border-color` | `var(--poodle-recipe-card-elevated-border, transparent)` |
| `background` | `var(--poodle-recipe-card-elevated-fill, var(--poodle-color-background-elevated))` |

### Elevated variant shadow

| Property | Value |
|----------|-------|
| `box-shadow` | `var(--poodle-recipe-card-elevated-shadow, 0 1px 2px rgb(0 0 0 / 0.08), 0 6px 18px rgb(0 0 0 / 0.1))` |

### Selected state

| Property | Value |
|----------|-------|
| `border-color` | `var(--poodle-recipe-card-selected-border, var(--poodle-style-selection-itemBorder))` |
| `background` | `var(--poodle-style-selection-itemFill)` |
| `box-shadow` | `var(--poodle-recipe-card-selected-shadow, 0 0 0 0.0625rem var(--poodle-style-selection-itemBorder), inset 0 0 0 0.0625rem var(--poodle-style-selection-itemBorder))` |

Interactive selected hover (`[data-interactive="true"][data-selected="true"]:hover`) uses the selection fill and border roles. The `--poodle-recipe-card-selected-hover-border` and `--poodle-recipe-card-selected-hover-shadow` hooks override their respective defaults.

### Interactive hover

| Property | Value |
|----------|-------|
| `cursor` | `pointer` |
| `border-color` | `var(--poodle-recipe-card-hover-border)` |
| `background` | `var(--poodle-recipe-card-hover-fill)` |
| `box-shadow` | `var(--poodle-recipe-card-hover-shadow)` |

Elevated hover is deliberately subtle in dark themes and nearly disappears in
Hornet at full contrast; Tom accepted this on 2026-12-21 and will revisit it
if it becomes a problem.

### Horizontal layout

| Property | Value |
|----------|-------|
| `grid-template-columns` | `auto 1fr` |

### Horizontal media

| Property | Value |
|----------|-------|
| `grid-row` | `1 / -1` |
| `width` | `8rem` |

### Compact layout

| Property | Value |
|----------|-------|
| `padding` | `0.5rem 0.625rem` |
| `gap` | `var(--poodle-space-stack-sm)` |

### Density variants

| Density | Gap | Padding |
|---------|-----|---------|
| `compact` | `0.625rem` | `0.75rem 0.75rem` |
| `default` | `var(--poodle-space-stack-md)` | `var(--poodle-space-panel-x) var(--poodle-space-panel-x)` |
| `comfortable` | `1rem` | `1rem 1rem` |

### Media

| Property | Value |
|----------|-------|
| `overflow` | `hidden` |
| `border-radius` | `calc(var(--poodle-recipe-card-radius) - 0.1875rem)` |

### Footer

| Property | Value |
|----------|-------|
| `padding-top` | `0` |
| `border-top` | `var(--poodle-border-width-default) solid var(--poodle-card-divider)` (transparent by default so `--poodle-recipe-card-divider` stays live) |

## 9. Svelte Notes

- `data-variant`, `data-layout`, `data-interactive`, `data-selected` data attributes
- CSS custom properties set on root element style attribute
- Media slot conditionally rendered when `media` is true
- Footer slot conditionally rendered when footer slot has content
- Interactive mode adds click handler and keyboard activation

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::components::card`
- Spec struct: `CardSpec` in primitives crate
- Component struct: `PoodleCard` in components crate
- Elevated shadow requires light/dark mode branching
- CSS custom property fallback chains map to Rust conditionals
- Horizontal layout grid can be modeled as flex with fixed-width media column

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] variant, layout, interactive, selected props produce matching behavior
- [ ] interactive card is keyboard activatable
- [ ] selected card shows accent border treatment
- [ ] ARIA roles match (button when interactive)

### Tier 2: Visual Parity

- [ ] all three variant color schemes match
- [ ] elevated shadow matches per light/dark mode
- [ ] selected border and shadow match
- [ ] hover treatment matches for interactive cards
- [ ] compact padding and gap match
- [ ] horizontal layout grid matches
- [ ] media border-radius inset matches
- [ ] footer divider matches

### Tier 3: Implementation Freedom

- [ ] hover transition timing is platform-owned
- [ ] elevated shadow light/dark mode detection method is platform-owned

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| Elevated shadow light vs dark | GPUI may detect color scheme differently than CSS media query | allowed | same visual result |
| CSS custom property fallback chains | Rust conditionals vs CSS var() fallback | allowed | same visual result |
| Interactive card accessibility | `aria-selected`, `role="button"`, `tabindex="0"`, and Enter/Space keyboard activation are documented in the contract but NOT implemented in Svelte; interactive cards only apply `cursor: pointer` | known gap | implement in a future pass |

## 13. Specimen Definitions

All preview apps must render the following specimens identically.

### Default variant

Two cards in a horizontal row with 16px gap:

| Title | Body | Footer |
|-------|------|--------|
| Project Alpha | "A collaborative workspace for your team to plan, build, and ship products." | "Updated 2 days ago" |
| Monthly report | "Revenue grew 12% month-over-month with improved conversion rates." | — (no footer) |

### Outlined variant

One card with visible border:

| Title | Body | Variant |
|-------|------|---------|
| Settings | "Configure your workspace preferences and notification settings." | outlined |

### Elevated variant

One card with drop shadow:

| Title | Body | Variant |
|-------|------|---------|
| Dashboard | "View real-time metrics and performance indicators." | elevated |

### Interactive

One clickable card with hover state:

| Title | Body | Variant | Props |
|-------|------|---------|-------|
| Learn more | "Click to explore documentation and guides." | default | `interactive: true` |

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: dashboard layouts, content listings, settings panels, media galleries
- future follow-up: card group component, drag-and-drop support

> **Surface elevation**: Card is a surface creator — see [surface-elevation.md](./surface-elevation.md).
