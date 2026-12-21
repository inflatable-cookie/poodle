# DataTable

Status: contract

## 1. Purpose

- Component name: `DataTable`
- Layer: `composites`
- Summary: a tabular browse surface for structured rows with sorting,
  row-selection, column visibility, CSV export, custom cell rendering,
  expanded rows, host-owned filters, pagination, loading rows, and row-action
  affordances
- In scope: column headers, sortable headers, filter row, row selection, row
  actions, empty posture, loading posture, custom cell rendering, expanded
  rows, row click, pagination footer, column visibility popover, CSV export,
  table semantics, compact/striped/sticky presentation
- Out of scope: domain-specific cell renderers, in-cell editing, full
  spreadsheet behavior, virtualization implementation details

## 2. Types

### TableColumn

```ts
type TableColumn = {
  id: string;
  label: string;
  align?: "start" | "center" | "end";
  sortable?: boolean;
  hideable?: boolean;
  width?: string;
  minWidth?: string;
  hideOnMobile?: boolean;
  isRowHeader?: boolean;
  filterable?: boolean;
  filterType?: "text" | "select" | "date";
  filterOptions?: Array<{ value: string; label: string } | string>;
};
```

### TableRow

```ts
type TableRow<TData = unknown> = {
  id: string;
  cells: Record<string, string | number | null>;
  summary?: string | null;
  data?: TData;
};
```

### TableRowAction

```ts
type TableRowAction = {
  value: string;
  label: string;
  disabled?: boolean;
  kind?: "action" | "separator";
  href?: string | null;
  shortcutLabel?: string;
  tone?: "default" | "danger";
  hidden?: boolean;
};
```

### TableSortDirection

```ts
type TableSortDirection = "asc" | "desc";
```

### TableFilters

```ts
type TableFilters = Record<string, string>;
```

### TablePagination

```ts
type TablePagination = {
  page: number;
  limit: number;
  total: number;
};
```

## 3. Anatomy

```text
[Root]
  ├── [Toolbar]  (optional, when showColumnVisibility or showExport)
  │     ├── [Export Button]  (optional)
  │     └── [Column Visibility Popover]  (optional)
  │           └── [Column Menu]  role="menu"
  │                 └── [Column Menu Item...]  Checkbox + label
  └── [Table]  aria-label
        ├── [Caption]  visually hidden, accessible
        ├── [Header Row]
        │     ├── [Select-All Cell]  Checkbox
        │     ├── [Column Header...]
        │     │     └── [Sort Button]  (if sortable)
        │     └── [Actions Header]  (optional)
        ├── [Filter Row]  (optional, when visible filterable columns exist)
        │     └── [Filter Cell...]
        ├── [Body]
              └── [Row...]  aria-selected
                    ├── [Selection Cell]  Checkbox
                    ├── [Data Cell...]
                    │     └── [Cell Content]
                    │           ├── <span> value
                    │           └── <small> summary  (optional, first column only)
                    └── [Row Actions Cell]  (optional)
                          └── <button> rowActionLabel
  └── [Footer]  (optional, when pagination is present)
        ├── [Pagination Summary]
        ├── [Limit Selector]
        └── [Pagination Controls]
```

## 4. Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `columns` | `TableColumn[]` | none | yes | column definitions |
| `rows` | `TableRow[]` | none | yes | current visible rows |
| `filters` | `TableFilters` | `{}` | no | controlled filter values keyed by column id |
| `pagination` | `TablePagination \| null` | `null` | no | controlled pagination footer state |
| `loading` | `boolean` | `false` | no | shows loading rows when true and no rows are currently present |
| `loadingRows` | `number` | `5` | no | number of skeleton rows in loading posture |
| `selectable` | `boolean` | `false` | no | shows selection column and selection caption copy |
| `selectedRowIds` | `string[]` | `[]` | no | controlled selection |
| `sortColumnId` | `string \| null` | `null` | no | current sort column |
| `sortDirection` | `TableSortDirection` | `"asc"` | no | current sort direction |
| `rowActionLabel` | `string` | `"Open"` | no | label for row action buttons |
| `showRowActions` | `boolean` | `true` | no | row action column visibility |
| `rowActions` | `TableRowAction[] \| ((row: TableRow) => TableRowAction[])` | `[]` | no | richer per-row action model |
| `expandedRowIds` | `string[]` | `[]` | no | shows the `expandedRow` snippet for rows whose ids are present |
| `emptyMessage` | `string` | `"No rows match the current view."` | no | empty posture copy |
| `ariaLabel` | `string` | `"Data table"` | no | accessible table name |
| `hiddenColumnIds` | `string[]` | `[]` | no | ids of columns currently hidden |
| `showColumnVisibility` | `boolean` | `false` | no | show column visibility toggle in toolbar |
| `showExport` | `boolean` | `false` | no | show CSV export button in toolbar |
| `exportFilename` | `string` | `"export.csv"` | no | filename for CSV download |
| `limitOptions` | `number[]` | `[10, 20, 50, 100]` | no | page-size options for footer selector |
| `showLimitSelector` | `boolean` | `true` | no | page-size selector visibility |
| `compact` | `boolean` | `false` | no | tighter table spacing |
| `striped` | `boolean` | `false` | no | alternating row backgrounds |
| `stickyHeader` | `boolean` | `false` | no | sticky header treatment while scrolling |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `null` | no | explicit control size override; when null, resolves from inherited presentation |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"control"` | no | semantic size offset from inherited presentation |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override for spacing |

### Behavior Machine

Behavior classification: styled-only (no machine)

Rendering and composition only, or interaction fully delegated to composed
Poodle primitives / native elements; no component-owned behavioral state
beyond plain props. Classified in the long-tail sweep.

## 5. Callbacks

| Callback | When It Fires | Payload |
|----------|---------------|---------|
| `onSortChange` | sortable header clicked | `{ columnId: string; direction: TableSortDirection }` |
| `onRowToggle` | individual row selection changes | `{ rowId: string; selected: boolean }` |
| `onToggleAll` | select-all checkbox changes | `{ selected: boolean }` |
| `onRowAction` | row action button clicked | `{ rowId: string }` |
| `onRowActionSelect` | rich row action selected | `{ rowId: string; row: TableRow; action: TableRowAction }` |
| `onColumnVisibilityChange` | column visibility toggled | `{ columnId: string; visible: boolean }` |
| `onExportCsv` | CSV export completed | `{ filename: string }` |
| `onRowClick` | non-interactive row surface clicked | `{ rowId: string; row: TableRow }` |
| `onFilterChange` | column filter value changes | `{ filters: TableFilters }` |
| `onPageChange` | pagination page changes | `{ page: number }` |
| `onLimitChange` | page-size changes | `{ limit: number }` |

## 6. Snippets

| Snippet | Signature | Purpose |
|---------|-----------|---------|
| `cell` | `(column, row, value)` | host-owned custom cell rendering |
| `expandedRow` | `(row)` | host-owned detail content beneath matching rows |
| `empty` | `()` | host-owned empty state |

## 7. States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| ready | rows present | table body visible |
| empty | no rows | empty row with `emptyMessage` spanning all columns |
| loading | `loading` and no rows | loading skeleton rows visible |
| partially selected | some visible rows selected | select-all checkbox in mixed state |
| fully selected | all visible rows selected | select-all checkbox checked |
| sorted | active sort column present | sort icon (arrow-up/arrow-down) visible on active header |
| filtered | visible filterable columns exist | filter row rendered under headers |
| paginated | `pagination` present | footer summary and controls visible |
| toolbar visible | `showColumnVisibility` or `showExport` is true | toolbar row above table |

## 8. Accessibility

### Semantics

- Native `<table>` markup with `aria-label`
- Visually hidden `<caption>` providing table name and selection count
- Sort headers: `aria-sort` attribute (`ascending`, `descending`, or `none`)
- Filter controls: labeled per-column via accessible `aria-label`
- First data column uses `<th scope="row">`; remaining use `<td>`
- Row selection: `aria-selected` on `<tr>`
- Select-all: describes "all visible rows"
- Row action buttons: `aria-label` includes row context
- A disabled single row action renders a disabled `<button>`, or carries
  `aria-disabled="true"` when it is a link
- Row actions menu: `Menu` uses an interactive trigger; the ellipsis
  `IconButton` itself is the single tab stop and carries the row-context
  `aria-label`, `aria-haspopup="menu"` and `aria-expanded`; the wrapper is
  roleless and untabbable. `data-row-action-trigger="true"` stays on its
  wrapper so row click ignores the trigger.

### Keyboard

- `Tab`: moves through sortable headers, selection controls, and row-action
  triggers in DOM order
- `Space`: toggles row selection when checkbox is focused
- `Enter` or `Space`: activates sortable headers and row actions when focused;
  on the row-actions menu trigger, Enter opens the menu once and Escape returns
  focus to that trigger

### Focus

- Focus-visible ring on sort buttons, row action buttons and the row-actions
  menu trigger. The ring is drawn inside the control fill, so the table edge
  never clips it.
- Sort changes and selection changes do not move focus

## 9. Toolbar

When `showExport` or `showColumnVisibility` is true, a toolbar renders above
the table:

- **Export button**: icon (download) + "Export" label; triggers client-side CSV
  generation and download, then calls `onExportCsv`
- **Column visibility**: Popover (placement: bottom-end) with Checkbox list of
  hideable columns (`hideable !== false`); toggling calls
  `onColumnVisibilityChange`
- Only columns where `hideable` is not explicitly `false` appear in the
  visibility menu
- Hidden columns are excluded from both rendering and CSV export

## 10. Composition

- Composes: `Checkbox`, `Icon`, `Popover`
- Parent expectations: `FilterToolbar`, `BulkActionBar`
- Host ownership: filtering, sorting implementation, pagination, and
  persistence all stay host-owned even though the table now renders the generic
  filter row and footer controls
- Slot ownership: custom cells, expanded rows, and empty-state language stay
  host-owned

## 11. Token Usage

| Part | Token | Purpose |
|------|-------|---------|
| Table shell | `style.surface.fill`, `style.surface.border`, `radius-surface` | table frame |
| Toolbar | `background-elevated` | toolbar distinction |
| Header row | `text-secondary`, `background-elevated` | header distinction |
| Selected row | `style.selection.itemFill` | selection emphasis |
| Hover row | `style.control.fillHover` | hover feedback |
| Sort/action buttons | `border-width-focus`, `accent-focusRing` | focus ring |

### Token Usage — Exact CSS Values

#### `.data-table` (Root)

| Property | Value |
|----------|-------|
| `overflow` | `auto` |
| `border` | `0.0625rem solid var(--poodle-style-surface-border)` |
| `border-radius` | `var(--poodle-radius-surface)` |
| `background` | `var(--poodle-recipe-data-table-fill, var(--poodle-style-surface-fill))` |

#### `.data-table__toolbar`

| Property | Value |
|----------|-------|
| `display` | `flex` |
| `align-items` | `center` |
| `justify-content` | `flex-end` |
| `gap` | `var(--poodle-space-inline-md)` |
| `padding` | `var(--poodle-space-control-y) var(--poodle-space-panel-x)` |
| `border-bottom` | `0.0625rem solid var(--poodle-color-border-subtle)` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-elevated) 92%, transparent)` |

#### `.data-table__toolbar-btn`

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `gap` | `var(--poodle-space-inline-sm)` |
| `padding` | `var(--poodle-space-control-y) var(--poodle-space-control-x)` |
| `border` | `0.0625rem solid var(--poodle-style-control-border)` |
| `border-radius` | `var(--poodle-radius-control)` |
| `background` | `var(--poodle-recipe-data-table-toolbar-btn-fill, transparent)` |
| `color` | `var(--poodle-color-text-secondary)` |
| `cursor` | `pointer` |
| `font` | `inherit` |
| `font-size` | `var(--poodle-recipe-data-table-toolbar-btn-font-size, var(--poodle-data-table-control-type-size))` |
| `line-height` | `var(--poodle-recipe-data-table-toolbar-btn-line-height, var(--poodle-data-table-control-type-lineHeight))` |
| `transition` | `background var(--poodle-motion-duration-interaction) var(--poodle-motion-easing-standard)` |

#### `.data-table__toolbar-btn:hover`

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-data-table-hover-toolbar-btn-fill, var(--poodle-style-control-fillHover))` |

#### `.data-table__toolbar-btn:focus-visible`

| Property | Value |
|----------|-------|
| `outline` | `var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing)` |
| `outline-offset` | `0.125rem` |

#### `.data-table__toolbar-btn :global(.poodle-icon)`

| Property | Value |
|----------|-------|
| `width` | `0.875rem` |
| `height` | `0.875rem` |

#### `.data-table__col-menu`

| Property | Value |
|----------|-------|
| `display` | `flex` |
| `flex-direction` | `column` |

#### `.data-table__col-menu-item`

| Property | Value |
|----------|-------|
| `display` | `flex` |
| `align-items` | `center` |
| `gap` | `var(--poodle-space-inline-md)` |
| `padding` | `var(--poodle-space-control-y) var(--poodle-space-control-x)` |
| `border-radius` | `calc(var(--poodle-radius-control) - 0.125rem)` |
| `cursor` | `pointer` |
| `font-size` | `var(--poodle-recipe-data-table-col-menu-item-font-size, var(--poodle-data-table-control-type-size))` |
| `color` | `var(--poodle-color-text-primary)` |

#### `.data-table__col-menu-item:hover`

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-data-table-hover-col-menu-item-fill, var(--poodle-style-control-fillHover))` |

#### `table`

| Property | Value |
|----------|-------|
| `width` | `100%` |
| `border-collapse` | `collapse` |

#### `.data-table__caption` (Visually Hidden)

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `width` | `0.0625rem` |
| `height` | `0.0625rem` |
| `padding` | `0` |
| `margin` | `-0.0625rem` |
| `overflow` | `hidden` |
| `clip` | `rect(0, 0, 0, 0)` |
| `white-space` | `nowrap` |
| `border` | `0` |

#### `th`, `td`

| Property | Value |
|----------|-------|
| `padding` | `var(--poodle-space-panel-y) var(--poodle-space-panel-x)` |
| `border-bottom` | `0.0625rem solid var(--poodle-color-border-subtle)` |
| `text-align` | `left` |
| `vertical-align` | `middle` |
| `font-size` | `var(--poodle-typography-label-size)` |

#### `thead th`

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-recipe-data-table-th-text, var(--poodle-style-typography-tableHeader-color))` |
| `font-family` | `var(--poodle-typography-label-family)` |
| `font-size` | `var(--poodle-recipe-data-table-th-font-size, var(--poodle-style-typography-tableHeader-size))` |
| `font-weight` | `var(--poodle-recipe-data-table-th-font-weight, var(--poodle-style-typography-tableHeader-weight))` |
| `line-height` | `var(--poodle-recipe-data-table-th-line-height, var(--poodle-style-typography-tableHeader-lineHeight))` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-elevated) 92%, transparent)` |

#### `tbody tr.selected`

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-data-table-selected-fill, var(--poodle-style-selection-itemFill))` |

#### `tbody tr:hover`

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-data-table-hover-tr-fill, var(--poodle-style-control-fillHover))` |

#### `.data-table__selection`

| Property | Value |
|----------|-------|
| `width` | `3.25rem` |

#### `.data-table__sort`, `.data-table__actions button`

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `gap` | `var(--poodle-space-inline-sm)` |
| `min-height` | `var(--poodle-size-control-height)` |
| `padding` | `0` |
| `border` | `0` |
| `background` | `var(--poodle-recipe-data-table-actions-trigger-fill, transparent)` |
| `color` | `inherit` |
| `cursor` | `pointer` |
| `font` | `inherit` |

#### `.data-table__sort`, `.data-table__row-action-btn`, `.data-table__action-link`

Text-like controls: they rest transparent and fill on hover. The inset hangs
into the cell padding, and the negative margin keeps every label in place.

| Property | Value |
|----------|-------|
| `margin-inline` | `-0.5rem` |
| `padding-inline` | `0.5rem` |
| `border-radius` | `var(--poodle-radius-control)` |

#### `:hover` and `:active` on the same controls

Disabled controls take neither fill (`:not(:disabled)` and
`:not([aria-disabled="true"])`).

| Selector | Property | Value |
|----------|----------|-------|
| `:hover` | `background` | `var(--poodle-recipe-data-table-actions-trigger-hover-fill, var(--poodle-style-control-fillHover))` |
| `:active` | `background` | `var(--poodle-recipe-data-table-actions-trigger-active-fill, var(--poodle-style-control-fillActive))` |

#### `.data-table__sort:focus-visible`, `.data-table__row-action-btn:focus-visible`, `.data-table__action-link:focus-visible`, `.data-table__actions button:focus-visible`

| Property | Value |
|----------|-------|
| `outline` | `var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing)` |
| `outline-offset` | `calc(var(--poodle-border-width-focus) * -1)` |
| `border-radius` | `var(--poodle-radius-control)` |

#### `.data-table__cell`

| Property | Value |
|----------|-------|
| `display` | `grid` |
| `gap` | `0.25rem` |

#### `.data-table__cell small`

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-color-text-secondary)` |
| `font-family` | `var(--poodle-typography-body-family)` |
| `font-size` | `var(--poodle-recipe-data-table-cell-secondary-font-size, var(--poodle-style-typography-tableSecondary-size))` |
| `line-height` | `var(--poodle-recipe-data-table-cell-secondary-line-height, var(--poodle-style-typography-tableSecondary-lineHeight))` |

#### `.end-align`

| Property | Value |
|----------|-------|
| `text-align` | `right` |

#### `.data-table__actions-header`, `.data-table__actions`

| Property | Value |
|----------|-------|
| `width` | `3.5rem` |
| `text-align` | `right` |
| `white-space` | `nowrap` |

#### `.data-table__empty`

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-color-text-secondary)` |
| `font-family` | `var(--poodle-typography-body-family)` |
| `font-size` | `var(--poodle-recipe-data-table-empty-font-size, var(--poodle-style-typography-body-size))` |
| `line-height` | `var(--poodle-recipe-data-table-empty-line-height, var(--poodle-style-typography-body-lineHeight))` |

### Size Variants (`[data-size]`)

Table headers use the `tableHeader` role. Body cells and their supporting text
use `tablePrimary` and `tableSecondary`, and the footer uses `caption`.
Right-aligned cells and pagination numbers use tabular figures. Toolbar,
column-menu and pagination labels follow `controlLabel` by size. The page
limit follows `inputText`.

| Size | th/td `padding-inline` | selection `width` | sort/action `min-height` | toolbar-btn `padding` | toolbar-btn icon |
|------|------------------------|-------------------|--------------------------|-----------------------|------------------|
| `xs` | `0.5rem` | `2.5rem` | `1.25rem` | `0.1875rem 0.375rem` | `0.75rem` |
| `sm` | `0.625rem` | `2.75rem` | `1.375rem` | `0.25rem 0.4375rem` | `0.875rem` |
| `md` | `var(--poodle-space-panel-x)` | `3.25rem` | `var(--poodle-size-control-height)` | `var(--poodle-space-control-y) var(--poodle-space-control-x)` | `0.875rem` |
| `lg` | `0.875rem` | `3.625rem` | `2.125rem` | `0.375rem 0.625rem` | `1rem` |
| `xl` | `1rem` | `4rem` | `2.25rem` | `0.4375rem 0.75rem` | `1.125rem` |

### Density Variants (`[data-density]`)

Density adjusts table-row vertical padding and footer horizontal padding. Row
vertical padding is the canonical density axis for a tabular surface (row
density), so density owns `th`/`td` `padding-block` here by design.

| Density | th/td `padding-block` | footer `padding-inline` |
|---------|-----------------------|-------------------------|
| `compact` | `0.25rem` | `var(--poodle-space-control-x)` |
| `default` | _(base `var(--poodle-space-panel-y)`)_ | _(base)_ |
| `comfortable` | `calc(var(--poodle-space-panel-y) * 1.25)` | `calc(var(--poodle-space-panel-x) * 1.25)` |

### CSS Classes Used for State Selectors

| Class | Element | Purpose |
|-------|---------|---------|
| `.selected` | `tbody tr` | selected row highlight |
| `.end-align` | `th`, `td` | right-aligned columns |

Native columns with `width_rem` use the same fixed width in the header, body and loading rows. The native host owns the column visibility menu, its `hideable` filtering, and sticky header positioning.

## 11b. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| Out-of-range footer page | native keeps `pagination.page` within the page count in the footer copy and controls; Svelte prints it as given | allowed | web parity if a host hits it |
| Disabled single row-action link | keeps its `href` and still navigates; it carries `aria-disabled="true"` and takes no hover fill | open | stop rendering `href` while disabled, then drop this row |

## 12. Specimen Definitions

### With Sorting, Column Visibility, And Export

| Label | Props/Config | Expected Visual |
|-------|-------------|-----------------|
| With sorting, column visibility, and export | columns: Name (sortable), Email (sortable), Role (sortable), Status (not sortable); 5 rows; `showColumnVisibility`, `showExport`; selection enabled | table with sortable column headers, select-all checkbox, row selection checkboxes, column visibility toggle, export action, and row actions; status bar shows selection count |

### Empty State

| Label | Props/Config | Expected Visual |
|-------|-------------|-----------------|
| Empty state | same columns, `rows=[]`, `emptyMessage="No team members match the current filters."` | table header visible with empty-state message in body |

### Rendering style roles

Rendering style roles: the table frame reads `--poodle-style-surface-border` and `--poodle-style-surface-fill`. The toolbar button, sort, row action, action link and actions trigger rest transparent. Sort, row action, action link and actions trigger fills read `--poodle-style-control-fillHover` on hover and `--poodle-style-control-fillActive` when pressed, through their `--poodle-recipe-data-table-actions-trigger-*` hooks. The toolbar button, actions trigger, column-menu item and row hovers read `--poodle-style-control-fillHover`. Toolbar, footer, header and filter-row bands keep their own mixes.
