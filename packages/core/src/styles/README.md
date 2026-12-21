# @inflatable-cookie/poodle-core/styles

Component stylesheets shared by every web framework target. Plain global
CSS: unique `poodle-*` class names, data-attribute states, `--poodle-recipe-*`
hooks resolving to semantic tokens (architecture 007). One file per
component, kebab-case (`import "@inflatable-cookie/poodle-core/styles/button.css"`).

Extracted from the Svelte components (g12.001); the Svelte implementation
remains the visual proof reference — edit these files alongside it.

## Box sizing

Poodle elements use `border-box` without requiring a global `box-sizing`
reset in the host application. Every component stylesheet imports the shared
`box-sizing.css` rule first; it matches only the reserved `poodle-` class
namespace at zero specificity, so application elements and unclassed content
inside components are untouched, and a component rule (including an explicit
`box-sizing: content-box`) still overrides it.
