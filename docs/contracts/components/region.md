# Region

Status: active

- Component name: `Region`
- Layer: `foundation`

## 1. Purpose

Region is a presentational placeholder block that designates an area where
content could exist but currently does not. It is useful in documentation,
wireframes, layout specimens, and empty shell states where structure matters
more than the final payload.

## 2. Anatomy

```text
region (root)
└── label (text)
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| `root` | yes | Dashed placeholder container | border, radius, padding |
| `label` | yes | Centered placeholder copy | label color, groupLabel typography |

## 3. Composition

Region does not accept child content. It renders only the optional `label`
inside the placeholder block.

## 4. Props And Inputs

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `label` | `string` | `""` | no | Placeholder copy shown in the centre of the region |
| `color` | `string \| null` | `null` | no | Optional custom border and label color via `--region-color` |
| `minHeight` | `string` | `"4rem"` | no | Minimum height for the placeholder region |

### Behavior Machine

Behavior classification: styled-only (no machine)

Rendering and composition only, or interaction fully delegated to composed
Poodle primitives / native elements; no component-owned behavioral state
beyond plain props. Classified in the long-tail sweep.

## 5. States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| default | no custom color | Dashed border and muted text use Poodle semantic tokens |
| custom-color | `color` set | Border and label both adopt the supplied custom color |

## 6. Accessibility

### Semantics

- Role: `presentation`
- Required attributes: none
- Optional attributes: none
- Labeling rules: the visible label is for sighted layout review only

### Keyboard

Region is non-interactive and should not be keyboard-focusable.

### Focus And Announcement

- focus entry: not applicable
- focus exit: not applicable
- live-region or announcement behavior: none
- GPUI-native accessibility mapping notes: preserve decorative-only behavior in
  native renderers

## 7. Token Usage

| Part | Token | Purpose |
|------|-------|---------|
| `root` | `--poodle-color-border-default` | Default dashed outline color |
| `root` | `--poodle-radius-surface` | Shared surface rounding |
| `root` | `--poodle-space-inline-md` | Interior spacing |
| `label` | `--poodle-style-typography-groupLabel-color` | Secondary placeholder label color (overridden by `--region-color` when set) |
| `label` | `--poodle-typography-label-family` | Label family |
| `label` | `--poodle-style-typography-groupLabel-size` | Label size (`groupLabel` role: 0.8125rem, weight 600, line-height 1.125rem, letter-spacing 0em, text-transform none) |
