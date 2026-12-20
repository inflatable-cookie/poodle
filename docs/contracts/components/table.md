# Table

> **Surface elevation**: Table header is a surface consumer (91% surface / text-primary mix) — see [surface-elevation.md](./surface-elevation.md).

Status: detailed contract

## 1. Purpose

- Component name: `Table`
- Layer: `foundation`
- Summary: a low-level structured data surface that preserves native table
  semantics without pulling sorting, selection, or row actions into the same
  contract
- In scope: column headers, row and cell relationships, row-header posture,
  empty state, caption, horizontal overflow in shell
- Out of scope: sorting, row selection, row actions, bulk actions,
  virtualization, pagination policy

## 2. Anatomy

```text
[Shell .table-shell]  <div>
  └── [Table .table]  <table>
        ├── [Caption .table__caption]  <caption> (optional)
        ├── [Header .table__head]  <thead>
        │     └── [Header Row]  <tr>
        │           └── [Column Header .table__header]...  <th>
        └── [Body .table__body]  <tbody>
              ├── [Row .table__row]...  <tr>
              │     └── [Cell .table__cell]...  <td> or <th>
              └── [Empty Row]  <tr> (conditional, when rows empty)
                    └── [Empty Cell .table__empty]  <td>
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Shell | yes | overflow container | border, radius, background |
| Table | yes | native table element | color, typography |
| Caption | no | visible table label | color, typography, spacing |
| Header | yes | column header row | background, color, typography, border |
| Cell | yes | data cell | color, spacing, border |
| Empty Cell | no | empty-state message | color, spacing |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `columns` | `TableColumn[]` | — | yes | column definitions |
| `rows` | `TableRow[]` | `[]` | no | row data |
| `caption` | `string \| null` | `null` | no | visible caption text |
| `emptyMessage` | `string` | `"No rows available."` | no | shown when rows is empty |
| `ariaLabel` | `string \| null` | `null` | no | accessible name when no caption |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `null` | no | explicit control size override; when null, resolves from inherited presentation |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"control"` | no | semantic size offset from inherited presentation |
| `density` | `"compact" \| "default" \| "comfortable" \| null` | `null` | no | explicit density override for cell spacing; when null, resolves from inherited presentation |

### Type Definitions

```
TableColumn: { id: string; label: string; align?: "start" | "end"; isRowHeader?: boolean }
TableRow: { id: string; cells: Record<string, string> }
```

### Controlled And Uncontrolled

- data-driven read-only component, no persistent value model

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| ready | rows has items | table renders header and body rows |
| empty | rows is empty | table renders header and empty-state row |

### Component States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| ready | `rows.length > 0` | body rows rendered from row data |
| empty | `rows.length === 0` | single row spanning all columns with emptyMessage |

### Behavior Machine

Behavior classification: styled-only (no machine)

Rendering and composition only, or interaction fully delegated to composed
Poodle primitives / native elements; no component-owned behavioral state
beyond plain props. Classified in the long-tail sweep.

## 5. Events

| Event | When It Fires | Payload | Notes |
|-------|---------------|---------|-------|
| none | — | — | baseline table has no interactive events |

## 6. Accessibility

### Semantics

- Role: native `<table>`, `<thead>`, `<tbody>`, `<tr>`, `<th>`, `<td>` elements
- `<th scope="col">` on column headers
- `<th scope="row">` on cells in columns where `isRowHeader` is true
- `<caption>` for visible table label; `aria-label` on `<table>` when no caption
- Empty row cell uses `colspan` spanning all columns

`aria-label` belongs on the `<table>` element, never on the `.poodle-table-shell`
`<div>`: the shell is a scroll container with no table semantics, so a name
parked there does not name the grid. It is also a fallback, not an override —
when a `caption` is supplied it names the table and `aria-label` is not
projected at all, so the ARIA name can never contradict the visible one. Both
web runtimes follow this.

### Keyboard

| Key | Behavior |
|-----|----------|
| `Tab` | moves focus through any focusable content within cells |

### Focus And Announcement

- focus entry: standard document navigation through native table semantics
- focus exit: standard tab order
- live-region behavior: none
- GPUI-native accessibility mapping notes: GPUI must expose table, row, column-header, and cell semantics through the native accessibility tree with stable header-to-cell relationships

## 7. Layout

### Sizing

- Shell: `min-width: 0`, `overflow-x: auto` to handle wide tables
- Table: `width: 100%` within shell
- overflow behavior: horizontal scroll within shell container

### Composition

- parent expectations: panels, data views, settings surfaces
- child expectations: columns and rows data only
- resizing rules: shell stretches to parent width; table may overflow horizontally

## 8. Token Usage — Exact Values

### Shell `.table-shell`

| Property | Value |
|----------|-------|
| `min-width` | `0` |
| `overflow-x` | `auto` |
| `border` | `0.0625rem solid var(--poodle-style-surface-border)` |
| `border-radius` | `var(--poodle-radius-surface)` |
| `background` | `var(--poodle-recipe-table-fill, var(--poodle-style-surface-fill))` |

### Table `.table`

| Property | Value |
|----------|-------|
| `width` | `100%` |
| `border-collapse` | `collapse` |
| `color` | `var(--poodle-color-text-primary)` |
| `font-family` | `var(--poodle-typography-body-family)` |
| `font-size` | `var(--poodle-style-typography-tableBody-md-size)` |
| `line-height` | `var(--poodle-style-typography-leading-relaxed)` |

### Caption `.table__caption`

| Property | Value |
|----------|-------|
| `padding` | `0.625rem 0.75rem` |
| `color` | `var(--poodle-color-text-secondary)` |
| `font-family` | `var(--poodle-typography-label-family)` |
| `font-size` | `var(--poodle-typography-label-size)` |
| `font-weight` | `var(--poodle-typography-label-weight)` |
| `text-align` | `left` |

### Column Header `.table__header`

| Property | Value |
|----------|-------|
| `padding` | `0.5rem 0.75rem` |
| `border-bottom` | `0.0625rem solid color-mix(in srgb, var(--poodle-color-border-subtle) 72%, transparent)` |
| `text-align` | `left` |
| `vertical-align` | `middle` |
| `color` | `var(--poodle-style-typography-tableHeader-color)` |
| `font-family` | `var(--poodle-typography-label-family)` |
| `font-size` | `var(--poodle-style-typography-tableHeader-size)` |
| `font-weight` | `var(--poodle-style-typography-tableHeader-weight)` |
| `line-height` | `var(--poodle-style-typography-tableHeader-lineHeight)` |
| `letter-spacing` | `var(--poodle-style-typography-tableHeader-letterSpacing)` |
| `text-transform` | `var(--poodle-style-typography-tableHeader-textTransform)` |
| `background` | `color-mix(in srgb, var(--poodle-surface) 91%, var(--poodle-color-text-primary))` |

### Cell `.table__cell`

| Property | Value |
|----------|-------|
| `padding` | `0.5rem 0.75rem` |
| `border-bottom` | `0.0625rem solid color-mix(in srgb, var(--poodle-color-border-subtle) 72%, transparent)` |
| `text-align` | `left` |
| `vertical-align` | `middle` |

### Cell — row header (column has `isRowHeader: true`)

| Property | Value |
|----------|-------|
| `font-weight` | `var(--poodle-typography-font-weight-semibold)` |

### Cell / Header — `align="end"`

| Property | Value |
|----------|-------|
| `text-align` | `right` |

### Last row cell `.table__row:last-child .table__cell`

| Property | Value |
|----------|-------|
| `border-bottom` | `0` |

### Empty cell `.table__empty`

| Property | Value |
|----------|-------|
| `padding` | `0.5rem 0.75rem` |
| `color` | `var(--poodle-color-text-secondary)` |
| `text-align` | `left` |
| `vertical-align` | `middle` |

### Size adjustments — `data-size`

Size uses the `tableBody` scale for cell text and sets vertical cell padding (`padding-block`). Header text uses the `tableHeader` role at all sizes, matching `DataTable`. The `md` baseline uses the table/cell values above (no `padding-block` override). Size never changes horizontal padding (that is density's axis).

| Size | Table `font-size` | Header/Cell `padding-block` |
|------|-------------------|-----------------------------|
| `xs` | `0.6875rem` | `0.3125rem` |
| `sm` | `0.75rem` | `0.375rem` |
| `md` | `0.8125rem` | (baseline) |
| `lg` | `0.875rem` | `0.625rem` |
| `xl` | `0.9375rem` | `0.75rem` |

### Density adjustments — `data-density`

Density scales horizontal cell padding (`padding-inline`) only; it never changes height or vertical padding. The `default` density uses the `0.75rem` horizontal padding from the header/cell values above.

| Density | Header/Cell `padding-inline` |
|---------|------------------------------|
| `compact` | `0.5rem` |
| `default` | `0.75rem` (baseline) |
| `comfortable` | `1.125rem` |

## 9. Svelte Notes

- Uses real `<table>`, `<thead>`, `<tbody>`, `<tr>`, `<th>`, `<td>` elements
- `data-align="end"` data attribute on cells for alignment targeting
- Row header cells rendered as `<th scope="row">` rather than `<td>`
- Shell wrapper provides border-radius clipping and scroll containment
- Richer interactivity (sorting, selection) should compose above this primitive

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::primitives::table`
- Spec struct: `TableSpec` in primitives crate
- GPUI must expose table, row, column-header, and cell semantics through accessibility tree
- Row header posture must be preserved in accessibility output
- Shell border-radius and overflow handling may differ from CSS approach
- The `color-mix` formulas for borders and backgrounds should be replicated as closely as possible

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] columns, rows, caption, emptyMessage, ariaLabel mean the same thing
- [ ] header-to-cell relationships match
- [ ] row-header posture (scope="row") matches
- [ ] empty-state posture matches
- [ ] accessible name from caption or ariaLabel matches

### Tier 2: Visual Parity

- [ ] shell border, radius, and background match
- [ ] column header typography (`tableHeader` role: 0.8125rem, 600 weight, 1.125rem line-height, sentence case, no tracking) matches
- [ ] cell padding (0.5rem 0.75rem) matches
- [ ] border-bottom color-mix formula matches
- [ ] header background color-mix formula matches
- [ ] align="end" right-alignment matches
- [ ] last-row border removal matches
- [ ] empty-state secondary color matches

### Tier 3: Implementation Freedom

- [ ] exact overflow handling may differ by runtime
- [ ] transition or animation behavior is platform-owned

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| exact overflow handling may differ | layout internals differ by runtime | allowed | keep structured table meaning strict |
| color-mix formula rendering | GPUI may approximate color-mix | allowed | match visual result as closely as possible |

## 13. Specimen Definitions

### Standard Table

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Standard table | 4 columns (Name as row header, Role, Status, Hours end-aligned), 4 data rows | Full table with header row and body rows; Name column bold, Hours right-aligned |

### With Caption

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| With caption | same columns and rows as standard, `caption="Q1 team allocation"` | Table with visible caption text above header row |

### Minimal Key-Value

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Minimal key-value | 2 columns (Property as row header, Value), 3 rows (Version, License, Bundle size) | Compact two-column table for key-value display |

### Empty State

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Empty state | same 4 columns, `rows={[]}`, `emptyMessage="No team members found."` | Table with header row and single empty-state row spanning all columns |

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: simple structured reports, low-interaction admin tables,
  read-only data surfaces, DataTable composite
- future follow-up: sorting, selection, and row actions belong in DataTable composite
