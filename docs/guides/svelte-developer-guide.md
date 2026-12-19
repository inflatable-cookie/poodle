# Poodle Svelte Developer Guide

End-to-end implementation guide for building applications with the Poodle design system's Svelte packages.

For recurring application patterns and migration-backed composition guidance,
also use [Guides Index](./README.md), especially
[Form Layout And Field Recipes](./001-form-layout-and-field-recipes.md) and
[Action Pattern Recipes](./002-action-pattern-recipes.md),
[List And Filter Recipes](./003-list-and-filter-recipes.md), and
[Dialog And Detail Recipes](./004-dialog-and-detail-recipes.md), and
[Async Validation Recipes](./005-async-validation-recipes.md), and
[Form Validity Recipes](./006-form-validity-recipes.md), and
[Slug Field Recipes](./007-slug-field-recipes.md), and
[File Upload Recipes](./008-file-upload-recipes.md), and
[Media Picker Workflow Recipes](./009-media-picker-workflow-recipes.md).

## Quick Start

### 1. Install packages

`@inflatable-cookie/poodle-core` and `@inflatable-cookie/poodle-svelte` publish
to npm on the preview channel. Preview means pre-release: breaking changes may
ship in `0.x` minor releases and no `stable` channel exists yet, so pin an
exact version and read the
[release notes](../release-notes/README.md) before upgrading.

```sh
bun add @inflatable-cookie/poodle-svelte@0.2.2 @inflatable-cookie/poodle-core@0.2.2 lucide-static@1.85.0
```

```json
{
  "dependencies": {
    "@inflatable-cookie/poodle-core": "0.2.2",
    "@inflatable-cookie/poodle-svelte": "0.2.2",
    "lucide-static": "1.85.0"
  }
}
```

To work against an unreleased Poodle instead, point both packages at a sibling
checkout with `file:../poodle/packages/core` and
`file:../poodle/packages/svelte/components`, then run `bun install`. Adjust the
relative paths for a vendored checkout or monorepo workspace.

`@inflatable-cookie/poodle-react` is not published; consume it from source.

`@inflatable-cookie/poodle-core/tokens` provides CSS custom properties and theme
helpers, `@inflatable-cookie/poodle-svelte` provides the Svelte component
surface, and `lucide-static` provides application-owned icon data.

### 2. Import token and mode stylesheets

In your app's entry point (e.g. `+layout.svelte` or `App.svelte`), import the token CSS:

```svelte
<script>
  import "@inflatable-cookie/poodle-core/tokens/styles.css";
  import "@inflatable-cookie/poodle-core/tokens/themes.css";
  import "@inflatable-cookie/poodle-core/tokens/density-default.css";
  import "@inflatable-cookie/poodle-core/tokens/control-size-sm.css";
</script>
```

Import the modes your application can select. Use the aggregate `themes.css`
for every theme, or a single `theme-<name>.css` export for one theme. Add each
density and control-size stylesheet exposed by your UI.

If you prefer the legacy CSS subpath, that remains available too:

```css
@import "@inflatable-cookie/poodle-core/tokens/css/poodle-tokens.css";
```

These styles load the CSS custom properties (`--poodle-*`) and the selected
mode overrides that components resolve their visual properties from.

### 3. Set theme attributes

Poodle themes are activated via `data-*` attributes on a parent element. Use the runtime helper or set them manually:

```svelte
<script>
  import { applyThemeAttributes } from "@inflatable-cookie/poodle-core/tokens/runtime";
  import { onMount } from "svelte";

  let shell;

  onMount(() => {
    applyThemeAttributes(shell, {
      theme: "eclipse",       // see "Themes" below for the full generated set
      density: "default",     // "compact" | "default" | "comfortable"
      controlSize: "sm",      // "xs" | "sm" | "md" | "lg" | "xl"
    });
  });
</script>

<div bind:this={shell} data-theme="eclipse" data-density="default" data-control-size="sm">
  <!-- your app -->
</div>
```

Or simply apply the data attributes in your HTML:

```html
<div data-theme="eclipse" data-density="compact">
  <!-- everything inside inherits these theme tokens -->
</div>
```

### 4. Use components

```svelte
<script>
  import { Button, TextInput, Field, Select } from "@inflatable-cookie/poodle-svelte";
</script>

<Button variant="primary" onClick={() => console.log("clicked")}>
  Save Changes
</Button>

<Button variant="secondary" leadingIcon="search">
  Search
</Button>
```

---

## Package Architecture

```
@inflatable-cookie/poodle-core/tokens       — CSS custom properties, theme/density/size helpers
@inflatable-cookie/poodle-svelte              — unified Svelte component package
@inflatable-cookie/poodle-core/icons         — icon types, helper, and Poodle's scoped default Lucide set
lucide-static                               — application-owned Lucide source catalogue (build-time only)
```

### Dependency graph

```
@inflatable-cookie/poodle-core
    ↑
@inflatable-cookie/poodle-svelte

lucide-static (application dependency)
```

### Import entry points

| Package | Import | Purpose |
|---------|--------|---------|
| `@inflatable-cookie/poodle-svelte` | Default | All components |
| `@inflatable-cookie/poodle-svelte/types` | Type-only | TypeScript types |
| `@inflatable-cookie/poodle-core/tokens` | Default | Token values and metadata |
| `@inflatable-cookie/poodle-core/tokens/runtime` | `applyThemeAttributes()` | Theme attribute helper |
| `@inflatable-cookie/poodle-core/tokens/themes` | `themes`, `densityModes`, `controlSizes` | Theme definitions |
| `@inflatable-cookie/poodle-core/icons` | `createIconSet`, icon types, default set | Icon registry support |
| generated application module | `icons` | Scoped application icon data |

---

## Design Token System

Every visual property in Poodle resolves from CSS custom properties. Components never hardcode colors, spacing, radii, or typography — they reference `--poodle-*` tokens.

### Token hierarchy

```
Primitive tokens (raw values)
  --poodle-color-neutral-900: #131a22
  --poodle-space-4: 1rem
  --poodle-radius-md: 0.375rem

    ↓ resolved into

Semantic tokens (contextual purpose)
  --poodle-color-text-primary: var(--poodle-color-neutral-900)
  --poodle-space-stack-md: 0.75rem
  --poodle-radius-control: 0.375rem

    ↓ optionally overridden by

Component Recipe hooks (app-scoped appearance overrides)
  --poodle-recipe-button-fill
  --poodle-recipe-button-border
  --poodle-recipe-card-shadow
```

### Key semantic tokens

**Colors:**
```css
--poodle-color-background-canvas      /* page background */
--poodle-color-background-surface     /* card/input backgrounds */
--poodle-color-background-panel       /* sidebar/panel backgrounds */
--poodle-color-background-elevated    /* floating/elevated surfaces */
--poodle-color-background-overlay     /* scrim behind modals */
--poodle-color-text-primary           /* main text */
--poodle-color-text-secondary         /* muted/helper text */
--poodle-color-text-inverse           /* text on primary fills */
--poodle-color-border-subtle          /* light dividers */
--poodle-color-border-default         /* standard borders */
--poodle-color-border-strong          /* emphasis borders */
--poodle-color-accent-base            /* primary accent (buttons, links) */
--poodle-color-accent-hover           /* accent hover state */
--poodle-color-accent-focusRing       /* focus ring color */
--poodle-color-status-success         /* success state */
--poodle-color-status-warning         /* warning state */
--poodle-color-status-danger          /* error/danger state */
--poodle-color-icon-primary           /* icon default color */
--poodle-color-icon-muted             /* icon muted color */
```

**Spacing:**
```css
--poodle-space-stack-sm: 0.5rem       /* vertical gaps (small) */
--poodle-space-stack-md: 0.75rem      /* vertical gaps (medium) */
--poodle-space-stack-lg: 1.25rem      /* vertical gaps (large) */
--poodle-space-inline-sm: 0.5rem      /* horizontal gaps (small) */
--poodle-space-inline-md: 0.75rem     /* horizontal gaps (medium) */
--poodle-space-inline-lg: 1rem        /* horizontal gaps (large) */
--poodle-space-control-x: 0.75rem     /* control horizontal padding */
--poodle-space-control-y: 0.5rem      /* control vertical padding */
--poodle-space-panel-x: 1rem          /* panel horizontal padding */
--poodle-space-panel-y: 0.75rem       /* panel vertical padding */
```

**Sizing:**
```css
--poodle-size-control-height: 2.25rem /* default control height */
--poodle-size-icon-xs: 0.625rem
--poodle-size-icon-sm: 0.75rem
--poodle-size-icon-md: 1rem
--poodle-size-icon-lg: 1.25rem
--poodle-size-icon-xl: 1.5rem
```

**Typography:**
```css
--poodle-typography-body-family / -size / -lineHeight / -weight
--poodle-typography-label-family / -size / -lineHeight / -weight
--poodle-typography-heading-family / -size / -lineHeight / -weight
--poodle-typography-code-family / -size / -lineHeight / -weight
```

**Radius, elevation, motion:**
```css
--poodle-radius-control: 0.375rem
--poodle-radius-surface: 0.625rem
--poodle-radius-pill: 999rem
--poodle-elevation-surface / -overlay / -dialog
--poodle-motion-duration-interaction: 180ms
--poodle-motion-easing-standard: cubic-bezier(0.2, 0, 0, 1)
--poodle-state-opacity-disabled: 0.48
```

### Font families

Set `--poodle-font-sans` or `--poodle-font-mono` on `:root` for app-wide
branding. Load the family's font files in your app if it needs a face
beyond the system stack.

```css
:root {
  --poodle-font-sans: "My App Sans", system-ui, sans-serif;
}
```

PageHeader, SidebarNav, Dialog, DataTable, Button, and TextInput also read
the family tokens at their own rendering location, so the same override
works on a containing subtree. For a portaled dialog, put it on the
portal host or an ancestor.

After any component font-family recipe, these parts use the shared
override first, then their per-role family token, such as
`--poodle-typography-label-family`. The style supplies the per-role
default using system sans and mono. An app can override a per-role token on
the document root, style scope or any descendant.

Existing CSS can keep reading the per-role tokens. Those aliases inherit
from the document or style scope and pick up a shared override inside that
scope. An explicit app declaration of a per-role token on an element still
wins the cascade for that alias on that element.

### Rendering style

The base token stylesheet provides filled controls, tonal surfaces, neutral
selection, and the type scale by default. Style and theme inherit
independently. You can set `data-style="default"` on a subtree to scope the
style explicitly. The same subtree can inherit or set its own `data-theme`.

### Themes

Thirteen generated themes are activated via `data-theme`:

| Theme | Description |
|-------|-------------|
| `iceberg` | Cool light theme |
| `eclipse` | Neutral dark theme |
| `graphite` | Graphite neutral theme |
| `midnight`, `nord`, `rose`, `forest` | Additional theme presets |
| `solarized`, `solarized-light`, `hornet`, `cobalt`, `clay`, `meadow` | Additional theme presets |

Three density modes via `data-density`:

| Density | Description |
|---------|-------------|
| `compact` | Tighter spacing for dense UIs |
| `default` | Balanced spacing (default) |
| `comfortable` | Relaxed spacing for roomier UIs |

Five control sizes via `data-control-size`:

| Size | Control height |
|------|---------------|
| `xs` | 1.5rem |
| `sm` | 1.75rem |
| `md` | 2.25rem |
| `lg` | 2.75rem |
| `xl` | 3.25rem |

### Semantic presentation layer

Use `UiPresentationProvider` when a subtree needs a local density or size-scale
baseline without hard-coding every child:

```svelte
<script>
  import { UiPresentationProvider, Toolbar, Button } from "@inflatable-cookie/poodle-svelte";
</script>

<UiPresentationProvider density="compact" sizeScale="sm">
  <Toolbar ariaLabel="Editor toolbar">
    <Button variant="ghost" sizeRole="chrome" leadingIcon="bold" ariaLabel="Bold" />
    <Button sizeRole="prominent">Publish</Button>
  </Toolbar>
</UiPresentationProvider>
```

- `sizeScale` sets the local control-size baseline.
- `sizeRole="chrome" | "control" | "prominent"` offsets child sizing from that
  baseline.
- Components can still opt into an absolute `size` when a contract needs it.

---

## Component Conventions

### Prop patterns

All components follow consistent naming conventions:

**State props** use plain names:
```svelte
<TextInput disabled />
<TextInput readOnly />
<Button loading />
<Checkbox mixed />
```

**Value props** follow the controlled/uncontrolled pattern:
```svelte
<!-- Controlled: parent owns state -->
<TextInput id="name" value={name} onValueChange={(value) => name = value} />

<!-- Uncontrolled: component owns state -->
<TextInput id="name" defaultValue="Alice" onValueChange={(value) => console.log(value)} />
```

The pattern works identically across all value-bearing components:
- `value` / `defaultValue` — text, select, radio
- `checked` / `defaultChecked` — checkboxes, switches
- Supplying the controlled prop makes the component host-owned. Omitting it
  leaves the component on its `default*` path. `null` is a valid controlled
  empty value when the contract allows it.

**Presentation props:**
```svelte
<Button variant="primary" />     <!-- "primary" | "secondary" | "ghost" -->
<Button tone="danger" />         <!-- "default" | "danger" | "success" | "warning" -->
<Button size="sm" />             <!-- "xs" | "sm" | "md" | "lg" | "xl" -->
<Button sizeRole="prominent" />  <!-- semantic size offset -->
<Stack direction="row" />        <!-- "row" | "column" -->
```

**Accessibility props:**
```svelte
<IconButton icon={trash2} ariaLabel="Delete item" />
<TextInput id="email" describedBy="email-help" />
```

Every interactive component requires an `id` prop for form label association or an `ariaLabel` for icon-only controls.

### Event patterns

Modern Poodle Svelte components prefer callback props over dispatcher events:

```svelte
<TextInput
  id="email"
  onValueChange={(value) => email = value}
  onSubmit={(value) => handleSubmit(value)}
  onCancel={() => resetForm()}
  onFocus={handleFocus}
  onBlur={handleBlur}
/>

<Select
  id="role"
  options={roleOptions}
  onValueChange={(value) => role = value}
/>

<Checkbox
  id="agree"
  onCheckedChange={(checked) => agreed = checked}
/>

<Dialog
  open={showDialog}
  onOpenChange={(nextOpen) => (showDialog = nextOpen)}
  onRequestClose={() => (showDialog = false)}
/>

<Button onClick={handleClick} />
```

**Naming conventions:**
- `onValueChange` — value-bearing controls (TextInput, Select, RadioGroup)
- `onCheckedChange` — boolean toggles (Checkbox, Switch)
- `onPressedChange` — toggle buttons (Button with pressed prop)
- `onOpenChange` — modern callback form for overlays and disclosures
- `onRequestClose` — modal dismiss requests
- `onSubmit` — TextInput on Enter
- `onCancel` — TextInput on Escape
- `onFocus`, `onBlur`, `onKeyDown` — standard DOM event passthrough callbacks

### Composition patterns

Components use Svelte 5 children and named snippets for flexible composition:

```svelte
<!-- Button: leading/trailing snippets for icons or custom content -->
<Button variant="secondary">
  {#snippet leading()}
    <Icon icon={download} />
  {/snippet}
  Download Report
  {#snippet trailing()}
    <Pill tone="success" size="xs">New</Pill>
  {/snippet}
</Button>

<!-- Field: use control(...) only when the child needs field-owned accessibility bindings -->
<Field id="email" label="Email" validationState="invalid" error="Required">
  {#snippet control({ describedBy, validationState })}
    <TextInput
      id="email"
      {describedBy}
      {validationState}
    />
  {/snippet}
</Field>

<!-- Dialog: children content plus an actions snippet -->
<Dialog title="Confirm" open={show} onRequestClose={() => (show = false)}>
  <p>Are you sure?</p>
  {#snippet actions()}
    <Button variant="ghost" onClick={() => (show = false)}>Cancel</Button>
    <Button variant="primary" tone="danger" onClick={handleDelete}>Delete</Button>
  {/snippet}
</Dialog>
```

---

## Icons

Poodle uses a layered icon system with three consumption patterns.

### Pattern 1: Generated application set

Keep the application names in a JSON array and generate a static module:

```json
["heart", "search", "settings", "trash-2"]
```

```sh
bun x poodle-icons --names icons.json --out src/lib/icons.generated.ts
```

```svelte
<script>
  import { Icon } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<Icon icon={icons.search} size="lg" />
<Icon icon={icons.heart} size="sm" />
<Icon icon={icons.settings} size="xl" ariaLabel="Settings" />
```

The generated module contains only those `IconNodes` arrays. Commit it, or run
the generator before the application build.

### Pattern 2: String names from Poodle's default Lucide set

Poodle ships a scoped cross-runtime Lucide set for icons its own components and
previews can emit. Its 85 canonical names and 15 compatibility aliases require
no application wiring:

```svelte
<Icon icon="chevron-down" sizeRole="chrome" />
<Icon icon="check" />
<Icon icon="x" />
```

This is an implementation default, not an application catalogue. Application
code should import or provide every icon it owns.

### Pattern 3: Application set via IconProvider

Assemble one set for application-owned string names and provide it near the app
root:

```svelte
<script>
  import { Icon, IconProvider } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<IconProvider {icons}>
  <Icon icon="rocket" />
  <Icon icon="flame" />
  <Icon icon="shield-check" />
</IconProvider>
```

`IconProvider` accepts any `Record<string, IconNodes>`; it can use another icon
library or custom data. String lookups check the provider first, then Poodle's
default Lucide set. Missing names log once and render a visible error glyph.

Do not import `icon-nodes.json` into application source and pick keys at
runtime. That retains the full Lucide catalogue in the production bundle.

### Using icons in components

Components that accept icons use the `IconProp` type (`IconNodes | string`):

```svelte
<script>
  import { Button, IconButton } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<Button variant="primary" leadingIcon={icons.save}>Save</Button>
<Button variant="secondary" leadingIcon={icons.plus}>Add Item</Button>
<IconButton icon={icons["trash-2"]} ariaLabel="Delete" tone="danger" variant="ghost" />

<!-- Poodle's default Lucide names work without a provider -->
<IconButton icon="search" ariaLabel="Search" variant="secondary" />
```

### Icon sizing

Icons support five explicit sizes via the `size` prop, and semantic sizing via
`sizeRole`:

| Size | Dimension |
|------|-----------|
| `xs` | 0.625rem (10px) |
| `sm` | 0.75rem (12px) |
| `md` | 1rem (16px) — default |
| `lg` | 1.25rem (20px) |
| `xl` | 1.5rem (24px) |

Icons inherit `currentColor` from their parent, so they automatically match text color.

---

## Forms

### Field + control pattern

The `Field` component handles labels, descriptions, hints, validation messages, and accessibility bindings. Wrap any form control in a `Field`:

```svelte
<script>
  import { Field, TextInput, Select, Checkbox } from "@inflatable-cookie/poodle-svelte";

  let name = "";
  let role = "";
  let agreed = false;
</script>

<Field id="name" label="Full Name" required>
  <TextInput
    id="name"
    value={name}
    onValueChange={(value) => name = value}
    placeholder="Enter your name"
  />
</Field>

<Field
  id="role"
  label="Role"
  description="Select the user's primary role"
  validationState={role ? "valid" : "invalid"}
  error={role ? null : "Role is required"}
>
  <Select
    id="role"
    options={[
      { value: "admin", label: "Administrator" },
      { value: "editor", label: "Editor" },
      { value: "viewer", label: "Viewer" },
    ]}
    value={role}
    onValueChange={(value) => role = value}
  />
</Field>
```

The `Field` component:
- Renders the `<label>` associated with the control via `for={id}`
- Shows required indicator (`*`) when `required` is true
- Optional label is opt-in via `optionalLabel`
- Shows `description` or `hint` in an info popover next to the label
- Shows error or pending messages based on `validationState`
- Provides `describedBy` to advanced child controls via the `control(...)` snippet for ARIA binding
- Supports grid layout via `span` and `gridArea` props

### Hints vs descriptions

Use `description` for the primary info-popover copy. Use `hint` only as a legacy alias when migrating older call sites:

```svelte
<!-- Primary info-popover copy -->
<Field id="pw" label="Password" description="Must be at least 8 characters." required>
  <TextInput id="pw" type="password" />
</Field>

<!-- Legacy alias -->
<Field id="slug" label="URL Slug" hint="Lowercase letters, numbers, and hyphens only.">
  <TextInput id="slug" />
</Field>

<!-- Both together -->
<Field id="key" label="API Key" description="Your personal key." hint="Rotate periodically for security." required>
  <TextInput id="key" />
</Field>
```

### Validation states

```svelte
<Field id="email" label="Email" validationState="invalid" error="Invalid email format">
  <TextInput id="email" validationState="invalid" />
</Field>

<Field id="slug" label="Slug" validationState="pending" pendingMessage="Checking availability...">
  <TextInput id="slug" validationState="pending" />
</Field>

<Field id="username" label="Username" validationState="valid">
  <TextInput id="username" validationState="valid" />
</Field>
```

`ValidationState` values: `"none"` | `"invalid"` | `"valid"` | `"pending"`

For validator-driven checks, use
[Async Validation Recipes](./005-async-validation-recipes.md).

### FormLayout (composite)

For multi-field forms, use `FormLayout` from composites:

```svelte
<script>
  import { FormLayout } from "@inflatable-cookie/poodle-svelte";
  import { Field, TextInput, Select, Button } from "@inflatable-cookie/poodle-svelte";
</script>

<FormLayout columns={2}>
  <Field id="first" label="First Name" required>
    <TextInput id="first" />
  </Field>
  <Field id="last" label="Last Name" required>
    <TextInput id="last" />
  </Field>
  <Field id="email" label="Email" span="full">
    <TextInput id="email" type="email" />
  </Field>

  {#snippet actions()}
    <Button variant="ghost">Cancel</Button>
    <Button variant="primary">Save</Button>
  {/snippet}
</FormLayout>
```

`FormLayout` provides responsive grid layout (6-col desktop → 2-col tablet → 1-col mobile) and renders form-level error/success messages via `error` and `success` props.

Use `FormLayout` as the default field layout surface both at the top level of a
form and inside `FieldSet` when a semantic group needs internal field layout.
Reach for raw `Grid` only when the layout is no longer a normal form-field
arrangement. See
[Form Layout And Field Recipes](./001-form-layout-and-field-recipes.md) for the
recommended composition rule.

### FieldSet (semantic grouping)

Use `FieldSet` to group related fields with a semantic `<fieldset>` and `<legend>`. Screen readers announce the legend as the group name:

```svelte
<script>
  import { FieldSet, Field, TextInput, Select } from "@inflatable-cookie/poodle-svelte";
</script>

<FieldSet legend="Contact Information">
  <Field id="name" label="Full Name" required>
    <TextInput id="name" />
  </Field>
  <Field id="email" label="Email" required>
    <TextInput id="email" type="email" />
  </Field>
</FieldSet>

<FieldSet legend="Address" columns={2}>
  <Field id="street" label="Street" span="full">
    <TextInput id="street" />
  </Field>
  <Field id="city" label="City">
    <TextInput id="city" />
  </Field>
  <Field id="state" label="State">
    <Select id="state" options={stateOptions} />
  </Field>
</FieldSet>
```

Props: `legend` (group label), `columns` (grid columns, default 1), `gap` (`SpaceScale`, default "md"), `span` (column span in parent grid). The legend is styled as an uppercase eyebrow. Child `Field` components can use `span="full"` to span all columns.

When a `FieldSet` needs multiple arranged fields, place a `FormLayout` inside
it rather than defaulting to raw `Grid`. See
[Form Layout And Field Recipes](./001-form-layout-and-field-recipes.md).

---

## Layout Components

### Stack

Flex container with direction and gap control:

```svelte
<script>
  import { Stack, Button } from "@inflatable-cookie/poodle-svelte";
</script>

<Stack direction="column" gap="md">
  <Button>First</Button>
  <Button>Second</Button>
  <Button>Third</Button>
</Stack>

<Stack direction="row" gap="sm" align="center">
  <Icon icon={info} />
  <span>Aligned content</span>
</Stack>
```

### Grid

CSS Grid layout container:

```svelte
<script>
  import { Grid, Surface } from "@inflatable-cookie/poodle-svelte";
</script>

<Grid columns={3} gap="md">
  <Surface tone="panel">Cell 1</Surface>
  <Surface tone="panel">Cell 2</Surface>
  <Surface tone="panel">Cell 3</Surface>
</Grid>
```

### Surface

Themed container with elevation levels:

```svelte
<Surface tone="canvas">Page background</Surface>
<Surface tone="panel" border="subtle">Sidebar panel</Surface>
<Surface tone="elevated" border="default">Card or floating element</Surface>
```

### Box

Raw layout primitive with inline style control for margins, padding, and sizing.

### Spacer

Flex-aware spacer element that pushes siblings apart.

---

## Overlays

### Dialog

```svelte
<script>
  import { Dialog, Button } from "@inflatable-cookie/poodle-svelte";
  let open = false;
</script>

<Button onClick={() => (open = true)}>Open Dialog</Button>

<Dialog title="Confirm Action" {open} onRequestClose={() => (open = false)}>
  <p>This action cannot be undone. Are you sure?</p>
  {#snippet actions()}
    <Button variant="ghost" onClick={() => (open = false)}>Cancel</Button>
    <Button variant="primary" tone="danger" onClick={handleConfirm}>Delete</Button>
  {/snippet}
</Dialog>
```

### Drawer

Slide-out panel from a screen edge:

```svelte
<Drawer
  title="Settings"
  edge="right"
  open={showDrawer}
  onOpenChange={(nextOpen) => (showDrawer = nextOpen)}
>
  <!-- drawer content -->
</Drawer>
```

`edge`: `"left"` | `"right"` | `"top"` | `"bottom"`

### Popover

Positioned floating content anchored to a trigger:

```svelte
<script lang="ts">
  import { Popover, Button, type PopoverTriggerState } from "@inflatable-cookie/poodle-svelte";
</script>

<Popover placement="bottom-start" triggerIsInteractive>
  {#snippet trigger(state: PopoverTriggerState)}
    <Button
      ariaExpanded={state.expanded}
      controls={state.controls}
      disabled={state.disabled}
    >
      Options
    </Button>
  {/snippet}
  <div>Popover content here</div>
</Popover>
```

A trigger that is itself interactive (like `Button`) must use
`triggerIsInteractive` and apply the `PopoverTriggerState` payload
(`expanded`, `controls`, `disabled`) to the real control. Plain,
non-interactive trigger content can use the default zero-argument trigger
snippet without `triggerIsInteractive`.

`placement`: `"top"` | `"top-start"` | `"top-end"` | `"bottom"` | `"bottom-start"` | `"bottom-end"` | `"left"` | `"right"` | etc.

### Tooltip

```svelte
<Tooltip content="Save your changes">
  <Button variant="primary">Save</Button>
</Tooltip>
```

---

## Data Display

### Table

```svelte
<script lang="ts">
  import { Table } from "@inflatable-cookie/poodle-svelte";
  import type { TableColumn, TableRow } from "@inflatable-cookie/poodle-svelte";

  const columns: TableColumn[] = [
    { id: "name", label: "Name", isRowHeader: true },
    { id: "role", label: "Role" },
    { id: "status", label: "Status", align: "end" },
  ];

  const rows: TableRow[] = [
    { id: "1", cells: { name: "Alice", role: "Admin", status: "Active" } },
    { id: "2", cells: { name: "Bob", role: "Editor", status: "Inactive" } },
  ];
</script>

<Table {columns} {rows} />
```

### DataTable (composite)

Full-featured data table with sorting, column visibility, bulk actions, and export:

```svelte
<script lang="ts">
  import { DataTable } from "@inflatable-cookie/poodle-svelte";
  import type { TableColumn, TableRow } from "@inflatable-cookie/poodle-svelte";
</script>

<DataTable
  {columns}
  {rows}
  selectable
  sortable
  onSortChange={handleSort}
  onToggleAll={handleSelection}
/>
```

### Tabs

```svelte
<script lang="ts">
  import { Tabs } from "@inflatable-cookie/poodle-svelte";
  import type { TabItem } from "@inflatable-cookie/poodle-svelte";

  const tabs: TabItem[] = [
    { value: "general", label: "General" },
    { value: "security", label: "Security" },
    { value: "billing", label: "Billing", icon: "star" },
  ];

  let activeTab = "general";
</script>

<Tabs
  items={tabs}
  value={activeTab}
  variant="card"
  onValueChange={(value) => activeTab = value}
/>
```

Tab variants: `"card"` | `"pill"` | `"block"`

---

## Navigation

### Breadcrumbs

```svelte
<script lang="ts">
  import { Breadcrumbs } from "@inflatable-cookie/poodle-svelte";
  import type { BreadcrumbItem } from "@inflatable-cookie/poodle-svelte";

  const items: BreadcrumbItem[] = [
    { value: "home", label: "Home", href: "/" },
    { value: "users", label: "Users", href: "/users" },
    { value: "alice", label: "Alice Johnson", current: true },
  ];
</script>

<Breadcrumbs {items} />
```

### Pagination

```svelte
<script>
  import { Pagination } from "@inflatable-cookie/poodle-svelte";
  let page = $state(1);
</script>

<Pagination
  totalPages={20}
  currentPage={page}
  onPageChange={(nextPage) => page = nextPage}
/>
```

### Menu

```svelte
<script lang="ts">
  import { Menu, IconButton } from "@inflatable-cookie/poodle-svelte";
  import type { MenuItem, MenuTriggerState } from "@inflatable-cookie/poodle-svelte";

  const items: MenuItem[] = [
    { value: "edit", label: "Edit", shortcutLabel: "⌘E" },
    { value: "duplicate", label: "Duplicate" },
    { value: "sep", label: "", kind: "separator" },
    { value: "delete", label: "Delete", kind: "action" },
  ];
</script>

<Menu {items} onAction={handleAction} triggerIsInteractive>
  {#snippet trigger(state: MenuTriggerState)}
    <IconButton
      icon="ellipsis"
      ariaLabel="Actions"
      variant="ghost"
      expanded={state.expanded}
      hasPopup={state.hasPopup}
    />
  {/snippet}
</Menu>
```

A trigger that is itself a control must use `triggerIsInteractive` and apply the
`MenuTriggerState` payload to that control. Plain, non-interactive content can
use the default zero-argument trigger snippet.

Focus returns to the trigger when the menu closes, unless `onAction`,
`onOpenChange` or the user has moved it elsewhere.

---

## Feedback Components

### Callout

```svelte
<script>
  import { Callout } from "@inflatable-cookie/poodle-svelte";
</script>

<Callout tone="info">This is an informational message.</Callout>
<Callout tone="warning">Check your settings before continuing.</Callout>
<Callout tone="danger" dismissible>Something went wrong.</Callout>
<Callout tone="success">Changes saved successfully.</Callout>
```

### StatusIndicator

```svelte
<StatusIndicator status="success" label="Online" />
<StatusIndicator status="danger" label="Offline" />
<StatusIndicator status="pending" label="Syncing" />
```

### Progress

```svelte
<Progress value={65} max={100} />
```

### ToastStack (composite)

```svelte
<script lang="ts">
  import { ToastStack } from "@inflatable-cookie/poodle-svelte";
  import type { ToastItem } from "@inflatable-cookie/poodle-svelte";

  let toasts: ToastItem[] = $state([]);

  function addToast() {
    toasts = [...toasts, {
      id: crypto.randomUUID(),
      title: "Saved",
      message: "Your changes have been saved.",
      tone: "success",
    }];
  }
</script>

<ToastStack items={toasts} onDismiss={(id) => toasts = toasts.filter((toast) => toast.id !== id)} />
```

---

## Selection Controls

### Checkbox

```svelte
<Checkbox
  id="terms"
  label="I agree to the terms"
  checked={agreed}
  onCheckedChange={(checked) => (agreed = checked)}
/>
```

### Switch

```svelte
<Switch
  id="notifications"
  label="Enable notifications"
  checked={enabled}
  onCheckedChange={(checked) => (enabled = checked)}
/>
```

### RadioGroup

```svelte
<RadioGroup
  name="plan"
  ariaLabel="Plan"
  options={[
    { value: "free", label: "Free" },
    { value: "pro", label: "Pro" },
    { value: "enterprise", label: "Enterprise", disabled: true },
  ]}
  value={plan}
  onValueChange={(value) => plan = value}
/>
```

### SegmentedControl

```svelte
<SegmentedControl
  ariaLabel="View"
  options={[
    { value: "grid", label: "Grid" },
    { value: "list", label: "List" },
  ]}
  value={view}
  onValueChange={(value) => view = value}
/>
```

### Select

```svelte
<Select
  id="country"
  options={[
    { value: "us", label: "United States" },
    { value: "uk", label: "United Kingdom" },
    { value: "ca", label: "Canada" },
  ]}
  value={country}
  placeholder="Select a country"
  onValueChange={(value) => country = value}
/>
```

Grouped options:

```svelte
<Select
  id="tz"
  options={[
    {
      label: "Americas",
      options: [
        { value: "est", label: "Eastern" },
        { value: "pst", label: "Pacific" },
      ],
    },
    {
      label: "Europe",
      options: [
        { value: "gmt", label: "GMT" },
        { value: "cet", label: "CET" },
      ],
    },
  ]}
/>
```

---

## Composite Patterns

### PageHeader + DetailShell

```svelte
<script>
  import { PageHeader, DetailShell, DetailSection, DetailItem } from "@inflatable-cookie/poodle-svelte";
  import { Breadcrumbs } from "@inflatable-cookie/poodle-svelte";
</script>

<PageHeader title="User Details">
  {#snippet breadcrumbs()}
    <Breadcrumbs items={breadcrumbItems} />
  {/snippet}
</PageHeader>

<DetailShell>
  <DetailSection title="Personal Information">
    <DetailItem label="Name">{user.name}</DetailItem>
    <DetailItem label="Email">{user.email}</DetailItem>
    <DetailItem label="Role">{user.role}</DetailItem>
  </DetailSection>
</DetailShell>
```

### EmptyState

```svelte
<EmptyState
  variant="firstRun"
  size="compact"
  title="No projects yet"
  message="Create your first project to get started."
>
  {#snippet actions()}
    <Button variant="primary">Create Project</Button>
  {/snippet}
</EmptyState>
```

### CommandPalette

```svelte
<script lang="ts">
  import { CommandPalette } from "@inflatable-cookie/poodle-svelte";
  import type { CommandActionItem } from "@inflatable-cookie/poodle-svelte";

  let open = false;
  const actions: CommandActionItem[] = [
    { id: "new", title: "New Document", shortcut: "⌘N", group: "File" },
    { id: "open", title: "Open...", shortcut: "⌘O", group: "File" },
    { id: "settings", title: "Settings", shortcut: "⌘,", group: "App" },
  ];
</script>

<CommandPalette
  {open}
  items={actions}
  onCommandSelect={handleAction}
  onOpenChange={(nextOpen) => (open = nextOpen)}
/>
```

---

## TypeScript Types

### Importing types

```typescript
// Primitive types
import type {
  ButtonVariant,
  ButtonTone,
  ControlSize,
  ValidationState,
  IconProp,
  SelectOption,
  TabItem,
  MenuItem,
  RadioGroupOption,
  DateRangeValue,
  DateTimeValue,
  OverlayPlacement,
} from "@inflatable-cookie/poodle-svelte";

// Composite types
import type {
  TableColumn,
  TableRow,
  ToastItem,
  CommandActionItem,
  WorkspaceLayoutSnapshot,
  DockEdge,
  PanelTabItem,
} from "@inflatable-cookie/poodle-svelte";

// Icon types
import type { IconNodes, IconNodeElement, IconSet } from "@inflatable-cookie/poodle-svelte";
```

### Key type definitions

```typescript
type ControlSize = "xs" | "sm" | "md" | "lg" | "xl";
type ControlDensity = "compact" | "default" | "comfortable";
type SemanticControlSizeRole = "chrome" | "control" | "prominent";
type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonTone = "default" | "danger" | "success" | "warning";
type ValidationState = "none" | "invalid" | "valid" | "pending";
type StatusTone = "neutral" | "info" | "success" | "warning" | "danger" | "pending";
type IconProp = IconNodes | string;      // direct data or string name
type IconNodes = IconNodeElement[];       // [tag, attrs][]
type IconNodeElement = [string, Record<string, string>];

interface SelectOption {
  value: string;
  label: string;
  isDisabled?: boolean;
  group?: string;
}

interface TabItem {
  value: string;
  label: string;
  icon?: IconProp;
  isDisabled?: boolean;
  isClosable?: boolean;
}

interface MenuItem {
  value: string;
  label: string;
  isDisabled?: boolean;
  isChecked?: boolean;
  shortcutLabel?: string;
  kind?: "action" | "checkbox" | "radio" | "separator";
}
```

---

## Common Recipes

### Themed page layout

```svelte
<script>
  import { Surface, Stack } from "@inflatable-cookie/poodle-svelte";
</script>

<div data-theme="eclipse" data-density="compact">
  <Surface tone="canvas" style="min-height: 100vh; padding: var(--poodle-space-panel-y) var(--poodle-space-panel-x)">
    <Stack gap="lg">
      <!-- page content -->
    </Stack>
  </Surface>
</div>
```

### Form with validation

```svelte
<script>
  import { Field, TextInput, Select, Button, Stack } from "@inflatable-cookie/poodle-svelte";
  import { FormLayout } from "@inflatable-cookie/poodle-svelte";

  let name = $state("");
  let email = $state("");
  let submitted = $state(false);

  let nameError = $derived(submitted && !name ? "Name is required" : null);
  let emailError = $derived(submitted && !email ? "Email is required" : null);
</script>

<FormLayout columns={1}>
  <Field
    id="name"
    label="Name"
    required
    validationState={nameError ? "invalid" : "none"}
    error={nameError}
  >
    <TextInput
      id="name"
      value={name}
      validationState={nameError ? "invalid" : "none"}
      onValueChange={(value) => name = value}
    />
  </Field>

  <Field
    id="email"
    label="Email"
    required
    validationState={emailError ? "invalid" : "none"}
    error={emailError}
  >
    <TextInput
      id="email"
      type="email"
      value={email}
      validationState={emailError ? "invalid" : "none"}
      onValueChange={(value) => email = value}
    />
  </Field>

  {#snippet actions()}
    <Button variant="primary" onClick={() => { submitted = true; }}>Submit</Button>
  {/snippet}
</FormLayout>
```

### Icon button toolbar

```svelte
<script>
  import { Toolbar, IconButton, Separator } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<Toolbar>
  <IconButton icon={icons.bold} ariaLabel="Bold" />
  <IconButton icon={icons.italic} ariaLabel="Italic" />
  <IconButton icon={icons.underline} ariaLabel="Underline" />
  <Separator orientation="vertical" />
  <IconButton icon={icons.link} ariaLabel="Insert Link" />
  <IconButton icon={icons.image} ariaLabel="Insert Image" />
</Toolbar>
```

### Confirmation dialog

```svelte
<script>
  import { AlertDialog, Button } from "@inflatable-cookie/poodle-svelte";
  let showConfirm = false;
</script>

<Button tone="danger" onClick={() => { showConfirm = true; }}>Delete Account</Button>

<AlertDialog
  open={showConfirm}
  tone="danger"
  title="Delete Account"
  description="This will permanently delete your account and all associated data. This action cannot be undone."
  confirmLabel="Delete"
  cancelLabel="Cancel"
  onConfirm={handleDelete}
  onCancel={() => showConfirm = false}
/>
```

---

## Component Reference

Use the [Svelte package reference](../../packages/svelte/components/README.md)
for the current public export surface. Use the
[component contracts](../contracts/components/README.md) for detailed props,
states, behavior, accessibility, and token requirements. The preview app gives
you interactive specimens for the same surface.

---

## Running the Preview App

The interactive component preview lives at `packages/svelte/preview`:

```bash
bun install
effigy tokens:build
effigy docs:dev
```

Use the repo-root `bun install` as the normal workspace hydration step. Do not
treat package-local installs under `packages/svelte/*` as part of the default
consumer contract unless a package explicitly says otherwise.

Open `http://localhost:4173`. The preview app shows every component specimen with theme/density/size controls.

---

## Contracts

Every component has a contract document in `docs/contracts/components/<component>.md` that defines:

- **Anatomy** — which DOM parts exist and their nesting
- **Props** — every prop, its type, and default value
- **Token targets** — which semantic token controls each visual property
- **States** — hover, active, focus, disabled, loading behavior
- **Accessibility** — ARIA attributes, roles, keyboard behavior
- **Sizing** — exact dimensions from tokens

When implementing new components or extending existing ones, always read the contract first. The Svelte implementation is the reference implementation — if the contract is ambiguous, the Svelte code is authoritative.
