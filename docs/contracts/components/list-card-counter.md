# ListCardCounter

Status: detailed contract

## 1. Purpose

- Component name: `ListCardCounter`
- Layer: `foundation`
- Summary: a compact inline counter with an icon and numeric value, used inside
  the `footer` snippet of ListCard to display item counts (e.g. "24 documents",
  "8 images")
- In scope: icon + count display, optional tooltip wrapping, optional link
  rendering via href, hover color transition for linked counters, tabular-nums
  formatting, click stopPropagation for linked counters
- Out of scope: standalone usage outside ListCard, editable counts, interactive
  states beyond link hover

## 2. Anatomy

```text
[Tooltip]  (optional wrapper, when tooltip prop is provided)
  └── [Root .list-card-counter]  <span> or <a>
        ├── [Icon]   Icon primitive
        └── [Count]  <span> with numeric value
```

| Part | Element | Notes |
|------|---------|-------|
| Tooltip | `Tooltip` | Wraps Root only when `tooltip` prop is provided |
| Root | `<span>` or `<a>` | `<a>` when `href` is provided, `<span>` otherwise; class `list-card-counter` |
| Icon | `Icon` | Renders the icon via the `icon` prop |
| Count | `<span>` | Displays the numeric `count` value |

## 3. Props And Inputs

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `icon` | `IconProp` | -- | yes | Icon name or nodes passed to the Icon primitive |
| `count` | `number` | -- | yes | Numeric value to display |
| `tooltip` | `string \| null` | `null` | no | Tooltip text; when provided, Root is wrapped in a Tooltip |
| `href` | `string \| null` | `null` | no | When provided, Root renders as an `<a>` element with this href |
| `onClick` | `((event: MouseEvent) => void) \| null` | `null` | no | Optional click handler; invoked after `stopPropagation` runs for linked counters |
| `typography` | `"label" \| "inherit"` | `"label"` | no | label-sized by default; use `"inherit"` to apply proportional-inherit scaling for text, icon, and gap |

### Slots

None.

### Controlled And Uncontrolled

Fully uncontrolled display component. No internal state.

## 4. States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| default | no href | Icon and count in `--poodle-color-text-secondary`, at full opacity |
| linked | `href` provided | Renders as `<a>` element with `text-decoration: none` |
| hover (linked) | Mouse over linked counter | Icon and count color transitions to `--poodle-color-text-primary` |

No internal component state. All visual states are derived from props.

### Behavior Machine

Behavior classification: styled-only (no machine)

Rendering and composition only, or interaction fully delegated to composed
Poodle primitives / native elements; no component-owned behavioral state
beyond plain props. Classified in the long-tail sweep.

## 5. Events

| Event | When It Fires | Payload | Notes |
|-------|---------------|---------|-------|
| (native click) | Counter clicked | `MouseEvent` | For linked counters `e.stopPropagation()` is called to prevent parent ListCard click from firing; the `onClick` prop (if provided) is then invoked |

## 6. Accessibility

- Root renders as `<span>` (static) or `<a>` (linked) -- semantic element chosen by href prop
- When tooltip is provided, the Tooltip primitive handles `aria-describedby`
- Icon is decorative (inherits meaning from tooltip or surrounding context)
- `Tab` focuses linked counters (native `<a>` behavior)
- `Enter` activates the link (native `<a>` behavior)
- Focus ring: `border-width-focus` solid `accent-focusRing`, offset `0.125rem`, radius `0.125rem`

## 7. Layout

- `display: inline-flex` with `align-items: center`
- `gap: 0.25rem`
- The caption size, 11px at a 16px root
- `typography="inherit"` uses the proportional-inherit rule from
  `docs/knowledge/contracts/working-rules.md` so text, icon, and gap scale together
- `font-variant-numeric: tabular-nums` for consistent digit widths
- Inline element, wraps with its parent container
- Parent expectations: designed to be placed in the `footer` snippet of ListCard

## 8. Token Usage

### `.list-card-counter`

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `gap` | `0.25rem` |
| `color` | `var(--poodle-color-text-secondary)` |
| `font-size` | `var(--poodle-typography-caption-size)` |
| `icon size` | `0.75rem` |
| `icon color` | inherited from the counter (secondary at rest, primary on linked hover); no opacity dimming |
| `font-variant-numeric` | `tabular-nums` |
| `text-decoration` | `none` |

When `typography="inherit"`:

| Property | Value |
|----------|-------|
| `font-size` | `var(--poodle-style-typography-counter-inheritedSize)` |
| `gap` | `0.3333em` |
| `icon size` | `1em` |

### `a.list-card-counter:hover`

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-color-text-primary)` |

### Light Theme Overrides

None.

## 9. Svelte Notes

- Uses `Icon` primitive for the icon (prop name `icon` of type `IconProp`)
- Uses `Tooltip` primitive wrapper when `tooltip` prop is provided
- Click handler calls `e.stopPropagation()` on linked counters to prevent
  bubbling to the parent ListCard, then invokes the optional `onClick` prop
- Conditional root element: `<a>` when href is set, `<span>` otherwise
- `typography="inherit"` applies proportional-inherit scaling to the text,
  icon, and gap metrics as one inline unit
- Four-branch template handles tooltip x href combinations (tooltip+href,
  tooltip+span, href-only, span-only)

## 10. GPUI Notes

- Expected crate/module surface: `poodle_gpui::primitives::list_card_counter`
- Render as inline flex with icon and text child
- Link behavior may need to be handled via click callback rather than href
- The icon declares the primary hover tint as an opt-in patch; the node
  backend applies it as a GPUI group hover tied to the row's hitbox, so
  hovering the count recolours the icon (GPUI SVG tint does not inherit
  ancestor text style). Icons without the patch keep their explicit colour
  under ancestor hovers
- for `typography="inherit"`, non-CSS runtimes may approximate parent-owned
  `em` scaling with ratio-preserving metrics from a 1rem baseline until
  parent-relative inline layout exists

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] all props have the same meaning and defaults
- [ ] icon renders correctly across all implementations
- [ ] stopPropagation behavior matches for linked counters
- [ ] tooltip wrapping behavior matches

### Tier 2: Visual Parity

- [ ] gap, font-size, and color tokens match
- [ ] tabular-nums applied
- [ ] hover color transition matches

### Tier 3: Implementation Freedom

- [ ] rendering internals stay internal

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|

## 13. Specimen Definitions

Dedicated paired specimens live at `#components/list-card-counter` in both web
previews.

### Static footer counters

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Design system card | Two ListCardCounters: `icon="file-text" count=24 tooltip="24 documents"`, `icon="image" count=8 tooltip="8 images"` | Footer row inside a ListCard showing two icon+count pairs |

### Linked footer counter

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Brand guidelines card | `icon="layers" count=3 tooltip="3 sub-folders" href="#sub-folders"` with wired `onClick` | Footer row with one linked counter; click updates the specimen readout |

The **ListCardSpecimen** still demonstrates counters in a fuller list-card
context under "With footer counters".
