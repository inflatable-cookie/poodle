# 393: ghost Select keyboard focus ring

Captures of the keyboard-focused ghost `Select` in the `RichTextEditor` text
style menu and the `BlockEditor` type picker, in one light theme (`iceberg`)
and one dark theme (`eclipse`). Each name ends `-before` or `-after`.

- **Before:** the 0.8.0 behaviour, where ghost keyboard `:focus-within` paints
  nothing. It is reproduced by forcing `outline: none` on the focused root, so
  the focused control is the same element in both captures.
- **After:** this branch's `select.css`.
- **Fixture:** the real Svelte components in the `test/ghost-select-focus-ring`
  Vite page, which sets no global `box-sizing` reset and uses the system
  font. Focus is reached by a real `Tab` press and then placed on the trigger,
  so the input modality is `keyboard`.

| Image | Shows |
|---|---|
| `text-style-menu-iceberg-*`, `text-style-menu-eclipse-*` | The toolbar with the text style menu focused |
| `block-type-picker-iceberg-*`, `block-type-picker-eclipse-*` | A block row header with the type picker focused |

`effigy test:ghost-select-focus-ring` proves the same ring in Chromium and
WebKit, for Svelte and React, in both themes.
