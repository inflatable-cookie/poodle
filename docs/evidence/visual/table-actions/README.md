# 400: DataTable sort headings and row actions, before and after

Before and after captures for poodle#400. Sort headings, row action buttons and
action links rest transparent. They fill on hover and press with the control
fill, with a 0.5rem inset that keeps every label in place. Each image stacks
`Before` above `After` in one theme: `iceberg` (light) or `eclipse` (dark).

- **Before:** the stylesheet and components at `main`'s base commit `5dbb6668b`.
- **After:** this branch's `packages/core/src/styles/data-table.css` and the
  Svelte and React `DataTable` markup changes.
- **Fixture:** the real Svelte `DataTable` mounted in a Vite page. It loads the
  built shared CSS (`@inflatable-cookie/poodle-core` dist) and the token
  stylesheets, with the preview's defaults: style `default`, density `compact`,
  control size `sm`, contrast `0.75`. Captures use table size `md` and density
  `default`. Hover is a real pointer hover, and focus comes from the keyboard
  or `focus()`.

| State | Shows | Iceberg | Eclipse |
|---|---|---|---|
| Rest | Sortable headings (Name sorted, Role end-aligned), row actions at rest | [`plain-rest-iceberg.png`](./plain-rest-iceberg.png) | [`plain-rest-eclipse.png`](./plain-rest-eclipse.png) |
| Heading hovered | Start-aligned sortable heading | [`plain-heading-hover-iceberg.png`](./plain-heading-hover-iceberg.png) | [`plain-heading-hover-eclipse.png`](./plain-heading-hover-eclipse.png) |
| Heading hovered, end-aligned | Sortable column with `align: end` (Role) | [`plain-heading-hover-end-iceberg.png`](./plain-heading-hover-end-iceberg.png) | [`plain-heading-hover-end-eclipse.png`](./plain-heading-hover-end-eclipse.png) |
| Action hovered, plain row | "Open" on an unselected row | [`plain-action-hover-iceberg.png`](./plain-action-hover-iceberg.png) | [`plain-action-hover-eclipse.png`](./plain-action-hover-eclipse.png) |
| Action hovered, selected row | "Open" on a selected row | [`selected-action-hover-iceberg.png`](./selected-action-hover-iceberg.png) | [`selected-action-hover-eclipse.png`](./selected-action-hover-eclipse.png) |
| Focused, sort heading | Keyboard focus on a sort heading | [`plain-focus-sort-iceberg.png`](./plain-focus-sort-iceberg.png) | [`plain-focus-sort-eclipse.png`](./plain-focus-sort-eclipse.png) |
| Focused, row action | Keyboard focus on "Open" | [`plain-focus-action-iceberg.png`](./plain-focus-action-iceberg.png) | [`plain-focus-action-eclipse.png`](./plain-focus-action-eclipse.png) |
| Danger action at rest | Single danger action ("Remove") | [`danger-rest-iceberg.png`](./danger-rest-iceberg.png) | [`danger-rest-eclipse.png`](./danger-rest-eclipse.png) |
| Danger action hovered | Danger text colour kept, neutral fill | [`danger-action-hover-iceberg.png`](./danger-action-hover-iceberg.png) | [`danger-action-hover-eclipse.png`](./danger-action-hover-eclipse.png) |
| Several actions | Two or more actions render one ellipsis trigger (unchanged) | [`several-rest-iceberg.png`](./several-rest-iceberg.png) | [`several-rest-eclipse.png`](./several-rest-eclipse.png) |
| Centred sortable column | Centred sortable column with its arrow shown | [`centre-rest-iceberg.png`](./centre-rest-iceberg.png) | [`centre-rest-eclipse.png`](./centre-rest-eclipse.png) |

A disabled row action (button and link) takes no hover fill. Its numbers are in
[`checks.json`](./checks.json). It has no before and after image, because the
earlier fixture had no disabled case.

## Checks

[`checks.json`](./checks.json) holds the raw measurements.

- **Label positions:** 2,752 comparisons match before and after, with zero
  difference at each size, density and state tested. The sweep covers sizes
  `xs` to `xl`, densities `compact` to `comfortable`, and five cases: plain,
  selected, centred, danger and several (Iceberg). The named states cover both
  themes.
- **Rest fill:** every sort heading and row action rests transparent. In the
  before run, all 146 readings across the states carried a resting fill. After
  the change, the only filled readings are the hovered controls (12).
- **Hover fill against its row** (alpha-composited, contrast ratio):

  | Theme | Before, plain and selected rows | After, plain and selected rows |
  |---|---|---|
  | Iceberg | 1.09 (heading), 1.09 (action) | 1.15 (heading), 1.15 (action) |
  | Eclipse | 1.15 (heading), 1.17 (action) | 1.26 (heading), 1.29 (action) |

- **Focus rings:** 0 of 135 focus checks clip at the table edge after the
  change. The outside ring clipped 30 checks at `xs` and `sm` in the first and
  last columns, so the ring now sits inside the fill.
- **Disabled actions:** a disabled button and a disabled link both show a
  transparent hover fill.
- **Table:** `Table` has no resting fill on sort or action controls, so it
  is unchanged.

## Decisions

- **Focus ring inside the fill.** The 0.125rem outside ring clipped at the
  table edge for xs and sm. Inset keeps the same colour and width, and it
  follows the control radius.
- **Disabled markup.** The single-action button never received `disabled`, so
  a disabled action could not be styled. The button now gets `disabled`, and
  the link gets `aria-disabled="true"`. Disabled links still navigate. That
  is pre-existing and is recorded as a known delta in the contract.
- **Several actions.** Two or more row actions render one ellipsis trigger in
  Svelte and React. No two sort or action fills sit next to each other, so no
  spacing rule was added. The trigger is unchanged.
