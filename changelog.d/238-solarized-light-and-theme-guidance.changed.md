**`solarized-light` joins the built-in themes, with consumer guidance for the
preset-resolved theme flip.**

- **Added `solarized-light`** (`[data-theme="solarized-light"]`,
  `@inflatable-cookie/poodle-core/tokens/theme-solarized-light.css`,
  `poodle_tokens::themes::SOLARIZED_LIGHT` in Rust, and the web and GPUI preview
  pickers), resolved from its preset like the other twelve themes.
- **What visibly moves in existing themes:**
  - **Light success and warning** (`color.status.success`,
    `color.status.warning`) darken in light themes to hold 4.5:1 text contrast.
  - **Clay and Meadow accent text**: `color.accent.text` darkens for 4.5:1
    legibility while `color.accent.base` carries the picked accent fill with
    white `color.accent.on` labels; `color.text.inverse` keeps its surface
    meaning rather than standing in for button label ink.
  - **Strong borders** (`color.border.strong`) now resolve as a 3:1 edge against
    theme layers.
  - **Info and danger hues** (`color.status.info`, `color.status.danger`) shift
    to the model's derived hues.
- **Consumer check:** applications that authored custom styles, surfaces or
  explicit colour pairings against a built-in theme colour should check those
  surfaces against the resolved values (and read `accent-text` for accent text
  and `accent-line` for accent borders and rings).
