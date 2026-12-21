# 398: TextInput character count, before and after

Full-page captures of the `TextInput` character-count fixture (`test/text-input-char-count/`),
one per theme: `iceberg` (light) and `eclipse` (dark). Each image shows the Svelte
section on top and the React section below, at 720px wide, with the `md` control size,
default density and the `default` style.

- **Before:** `main`'s `text-input.css`, `TextInput.svelte` and `TextInput.tsx` at the base commit (`5dbb6668b`).
- **After:** this branch's files.

The before capture shows the bug: each count, with no positioned ancestor, is placed
against the viewport's bottom-right corner (the stray `84/280` at the right edge), not
inside its field. The after capture shows each count in its own control: single-line
counts centred on the text line (401), multiline counts in the bottom-right corner
beside the resize handle, with the single-line text cut short before the count.

| Image | Theme |
|---|---|
| [`before/iceberg.png`](./before/iceberg.png) | iceberg, base commit |
| [`after/iceberg.png`](./after/iceberg.png) | iceberg, this branch |
| [`before/eclipse.png`](./before/eclipse.png) | eclipse, base commit |
| [`after/eclipse.png`](./after/eclipse.png) | eclipse, this branch |

Regenerate with `bun test/text-input-char-count/probe.ts --browser=chromium --capture=<dir>`.
