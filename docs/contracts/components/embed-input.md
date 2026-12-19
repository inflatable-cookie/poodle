# EmbedInput

Status: detailed contract

## 1. Purpose

- Component name: `EmbedInput`
- Layer: `composites`
- Summary: a text area input that accepts URLs or embed codes, automatically
  detects the embed provider (YouTube, Vimeo, generic URL, iframe), and
  surfaces the parsed result with a status indicator showing provider name
  and success/error feedback
- In scope: URL and embed code input via TextInput (rows=3), debounced parsing,
  provider detection (YouTube, Vimeo, generic URL, iframe embed code),
  provider restriction, error and success status display, parsed result
  output via callbacks and host-owned state
- Out of scope: file upload, custom provider plugins

## 2. Anatomy

```text
[Root .poodle-embed-input]  <div>
  ├── [TextInput]  TextInput primitive (rows=3)
  └── [Status .poodle-embed-input__status]  <div>
        ├── [Error .poodle-embed-input__error]  <span> (when error)
        └── [Success]  (when parsed)
              ├── [ProviderPill]  Pill (tone="success", sizeRole="chrome")
              └── [SuccessText .poodle-embed-input__success]  <span>
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Root | yes | flex column container | gap |
| TextInput | yes | TextInput primitive for URL/embed code input | delegates to TextInput contract |
| Status | yes | flex row showing parse result or error | min-height, font-size, gap |
| Error | conditional | error message text (when `error` is set) | text-danger color |
| ProviderPill | conditional | Pill showing detected provider name (when `parsed` is set) | delegates to Pill contract (tone="success", sizeRole="chrome") |
| SuccessText | conditional | "Embed detected" confirmation text (when `parsed` is set) | text-success color |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `id` | `string` | `"embed-input"` | no | id attribute for the TextInput |
| `value` | `string` | `""` | no | current input text; when supplied, the host owns updates through `onValueChange` |
| `parsed` | `ParsedEmbed \| null` | `null` | no | parsed embed result from the current input |
| `placeholder` | `string` | `"Paste a URL or embed code..."` | no | placeholder text for the TextInput |
| `parseDebounce` | `number` | `300` | no | debounce delay in milliseconds before parsing |
| `providers` | `string[]` | `[]` | no | allowed provider names; empty array means all providers allowed |
| `disabled` | `boolean` | `false` | no | disables the TextInput input |
| `size` | `ControlSize \| null` | `null` | no | explicit control size override forwarded to the TextInput; when null, resolves from inherited presentation |
| `sizeRole` | `SemanticControlSizeRole` | `"control"` | no | semantic size role forwarded to the TextInput |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override forwarded to the TextInput |
| `error` | `string \| null` | `null` | no | external error message |
| `onParse` | `((parsed: ParsedEmbed \| null, error: string \| null) => void) \| null` | `null` | no | called after debounced parsing completes |
| `onValueChange` | `((value: string) => void) \| null` | `null` | no | called immediately when the input value changes |
| `resolveParseState` | `((value: string, providers: string[]) => EmbedParseState) \| undefined` | `undefined` | no | optional custom parse resolver; defaults to the built-in `resolveEmbedParseState` helper |

### Exported Helper Surface

Poodle also exports generic embed helpers from the same composite package:

- `parseEmbed(input, options)`
- `detectParsedEmbed(input)`
- `resolveEmbedParseState(input, providers)`
- `renderEmbed(parsed)`
- `lookupMeta(parsed)`
- `getThumbnailUrl(parsed, quality?)`
- `getProviderAccent(provider)`

### Types

```ts
type ParsedEmbed = {
  provider: string;      // "youtube" | "vimeo" | "audioboom" | "generic"
  id: string;            // provider-specific ID or URL
  originalUrl?: string;  // validated http: or https: URL if applicable
  originalEmbed?: string; // raw pasted iframe input; untrusted and must not be rendered without sanitising
  width?: number;        // extracted width (if present in embed code)
  height?: number;       // extracted height (if present in embed code)
  embedType?: "video" | "audio" | "generic"; // media kind of the detected embed
};

type EmbedParseState = {
  parsed: ParsedEmbed | null;
  error: string | null;
};
```

### Supported Detection Rules

Both runtimes resolve `parsed` using the same host-matched URL and iframe rules.

Iframe markup is detected first. Attributes are read by whole attribute name
(case-insensitive, first duplicate wins, quoted and unquoted values supported).
Only `http:` and `https:` sources (including protocol-relative `//...` sources,
normalised to `https:`) become `originalUrl`; any other scheme (such as
`javascript:` or `data:`) is a parse failure. Ambiguous markup — including
`srcdoc`, extra markup outside a single `<iframe>`, or malformed tag syntax —
is treated as `generic` and never matched as a known provider.

Providers are matched on the parsed URL host (exact host or listed subdomain)
and path or query parameters, never by substring:

| Input Pattern | Allowed Hosts | Result |
|---------------|---------------|--------|
| `youtu.be/{id}` | `youtu.be`, `www.youtu.be` | `provider="youtube"`, `id={id}`, `originalUrl` |
| `/watch?v={id}` (`v` in any query position) | `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com` | `provider="youtube"`, `id={id}`, `originalUrl` |
| `/embed/{id}` | `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtube-nocookie.com`, `www.youtube-nocookie.com` | `provider="youtube"`, `id={id}`, `originalUrl` |
| `/{digits}`, `/{digits}/{hash}`, or `/video/{digits}` | `vimeo.com`, `www.vimeo.com`, `m.vimeo.com`, `player.vimeo.com` | `provider="vimeo"`, `id={digits}`, `originalUrl`, `embedType="video"` |
| `/posts/{digits}` (with optional `-slug` or `/embed/...`) | `audioboom.com`, `www.audioboom.com`, `embeds.audioboom.com` | `provider="audioboom"`, `id={digits}`, `originalUrl`, `embedType="audio"` |
| valid `http://` or `https://` URL (no whitespace) | any other host | `provider="generic"`, `id=url`, `originalUrl=url`, `embedType="generic"` |
| `<iframe ...>` embed code | parsed `src` (if present) must be `http:` or `https:` | resolves known provider when unambiguous; otherwise `provider="generic"`, `id=src or raw input`, `embedType="generic"`. `originalEmbed` preserves the raw input; `width`/`height` parsed when numeric |
| empty or whitespace only | — | `parsed=null` (success, no error) |
| non-`http:`/`https:` scheme or non-matching text | — | `parsed=null`, `error="Could not parse embed source"` |

URLs without a scheme (such as `youtu.be/{id}` or `vimeo.com/{digits}`) are
normalised to `https://` when they match a known provider.

Native iframe dimensions use the leading integer in the unsigned 32-bit
range. A negative or out-of-range dimension is omitted.

Provider restriction runs after detection. If `providers` is non-empty and the
detected provider is not listed, `parsed` resolves to `null` and `error`
becomes `Provider "{provider}" is not allowed`. When the resolver disallows
generic embeds, the error is `Generic embeds are not allowed`.

### Rendering And Security Rules

- `originalEmbed` holds the raw pasted input and is **untrusted**; consumers
  must not render it directly without sanitising.
- For known providers (`youtube`, `vimeo`, `audioboom`), `renderEmbed` always
  builds its own `<iframe>` from `provider` and `id` (carrying over parsed
  positive integer `width` and `height` when present) and never returns
  `originalEmbed`.
- When building a known-provider iframe URL, `renderEmbed` preserves only
  validated provider playback parameters read from `originalUrl` after
  re-matching `originalUrl`'s host to `provider`: YouTube `start` or `t`
  (emitted as `?start={seconds}`), and Vimeo `h` hash and `#t=` start time
  (emitted as `?h={hash}#t={time}`). Invalid values and all other parameters
  are dropped.
- For `generic` embeds, `renderEmbed` keeps returning `originalEmbed` when
  present for consumers that allow `generic`. That markup is **untrusted** and
  the consumer must sanitise it before rendering.

### Slots

None.

### Controlled And Uncontrolled

- `value` is host-owned when supplied; update it through `onValueChange`
- `parsed` and `error` are outputs surfaced through `onParse`

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| empty | value is empty or whitespace | status area is empty (no error or success shown) |
| parsing | value changed, debounce timer running | no dedicated loading surface; parsing remains silent until a result is available |
| success | valid embed detected | Pill showing provider name + "Embed detected" text |
| error | provider not allowed or external error set | red error message text in status area |
| disabled | `disabled=true` | TextInput is disabled; parsing still operates on current value |

### Component States

- `parseTimer` (internal): setTimeout handle for debounced parsing
- `parsed`: result of last successful parse
- `error`: current error message

### Behavior Machine

Behavior classification: adapter-owned interaction (long-tail sweep)

Debounced parse of pasted embeds; parse stays adapter-side (async). No machine required beyond debounce.

## 5. Callbacks

| Callback | When It Runs | Payload | Notes |
|----------|--------------|---------|-------|
| `onParse` | after debounced parsing completes | `ParsedEmbed \| null`, `string \| null` | runs on every parse attempt, including failures |
| `onValueChange` | input value changes | `string` | runs immediately on every input change (before debounce) |

## 6. Accessibility

### Semantics

- TextInput: delegates to TextInput primitive accessibility
- Status messages: visible text only (no `aria-live` region); error is
  visually distinguished by color
- ProviderPill: decorative indicator; delegates to Pill contract

### Keyboard

| Key | Behavior |
|-----|----------|
| `Tab` | focuses the TextInput (standard form navigation) |
| (typing) | triggers debounced parsing after `parseDebounce` ms |

### Focus And Announcement

- Focus is managed by the TextInput primitive
- No custom focus management in this composite

## 7. Layout

### Sizing

- Root: flex column, gap `0.25rem` (4px)
- Status: flex row, gap `0.375rem` (6px), min-height `1.25rem` (20px),
  font-size `0.75rem` (12px)
- TextInput: 3 rows

### Composition

- Composes: `TextInput` and `Pill` from `@inflatable-cookie/poodle-svelte`
- Parent expectations: form fields (often wrapped in Field), embed editing UIs
- Child expectations: none (self-contained inputs)
- Resizing rules: fills parent width; TextInput height determined by rows prop

## 8. Token Usage — Exact Values

### Root `.poodle-embed-input`

| Property | Value |
|----------|-------|
| display | `flex` |
| flex-direction | `column` |
| gap | `0.25rem` |

### Status `.poodle-embed-input__status`

| Property | Value |
|----------|-------|
| display | `flex` |
| align-items | `center` |
| gap | `0.375rem` |
| min-height | `1.25rem` |
| font-size | `0.75rem` |

### Error `.poodle-embed-input__error`

| Property | Value |
|----------|-------|
| color | `var(--poodle-color-status-danger)` |

### SuccessText `.poodle-embed-input__success`

| Property | Value |
|----------|-------|
| color | `var(--poodle-color-status-success)` |

### Composed Primitives

| Part | Delegates To |
|------|-------------|
| TextInput | TextInput contract (foundation), `rows=3` |
| ProviderPill | Pill contract (foundation), `tone="success"`, `sizeRole="chrome"` |

### Light Theme Overrides

None.

## 9. Svelte Notes

- Uses callback props for parse and value-change notifications
- Composes `TextInput` and `Pill` from `@inflatable-cookie/poodle-svelte`
- Debounce uses `setTimeout`/`clearTimeout` with configurable delay
- Parsing is routed through the exported `resolveEmbedParseState` helper in
  `embed-input.ts` rather than being inline; the helper calls
  `detectParsedEmbed` for pattern matching, then applies provider restriction
- callers can override parsing with `resolveParseState` when they need a richer
  provider/parser contract while keeping the same Poodle UI shell
- TextInput receives the `id` prop directly, plus `size`/`sizeRole`/`density` forwarded from the composite
- TextInput `onValueChange` callback drives input handling directly with the
  next string value
- Pill uses `sizeRole="chrome"` (not `size="xs"`)
- Scoped CSS classes use the `.poodle-embed-input*` prefix

## 10. GPUI Notes

- Expected crate/module surface: `poodle_gpui::composites::embed_input`
- TextInput and Pill are composed from GPUI primitives
- GPUI consumes the same public `parsed` / `error` contract as Svelte
- The Rust composites contract should expose a parser helper for deriving
  `parsed` and provider-restriction `error` from `value` and `providers`
  without re-implementing the detection rules
- Native `ParsedEmbed` does not carry `embedType`; native consumers read the
  media kind from `provider`

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] all props have the same meaning and defaults
- [ ] event names and payloads match
- [ ] ParsedEmbed type is identical
- [ ] provider detection produces same results for same inputs
- [ ] provider restriction logic matches

### Tier 2: Visual Parity

- [ ] status area layout matches (gap, min-height, font-size)
- [ ] error and success colors match
- [ ] Pill appearance matches (tone="success", sizeRole="chrome")

### Tier 3: Implementation Freedom

- [ ] debounce mechanism may differ
- [ ] rendering internals stay internal

## 12. Specimen Definitions

### URL Or Embed Code Input

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| URL or embed code input | default props, `value`, `onValueChange`, `onParse`, `placeholder="Paste a YouTube URL, Vimeo link, or embed code..."` | TextInput with placeholder; status area shows parse result when URL is entered |

### With Field Wrapper

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| With Field wrapper | wrapped in `Field label="Video embed"`, `placeholder="https://youtube.com/watch?v=..."` | labeled field containing the embed input |

### Restricted Providers

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Restricted providers | `providers={["youtube", "vimeo"]}`, `placeholder="Only YouTube and Vimeo allowed..."` | input that shows error for non-YouTube/Vimeo URLs |

### Detection Matrix

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Detection matrix | helper-driven examples covering YouTube short link, Vimeo link, iframe embed, and restricted generic URL | specimen shows the resolved `parsed` payload or provider restriction error for each canonical supported pattern |
