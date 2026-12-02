import { fileURLToPath } from "node:url";

/**
 * Fail when the native presentation cascade (architecture 010, g15.043)
 * drifts back to pre-cascade shapes.
 *
 * Three standing rules:
 *
 * A. Component specs preserve omission. No semantic `ControlSize` /
 *    `ControlDensity` component input may be reintroduced as a concrete
 *    field. `UiPresentationProviderSpec` is exempt: a provider's own two
 *    values are always concrete. Component-specific size domains
 *    (`AvatarSize`, `IconSize`, `SpinnerSize`, numeric sizes) use other
 *    types and are invisible to this check by construction.
 *
 * B. Public renderers take the context. No function in `poodle-render` may
 *    accept a bare `&dyn ThemeProvider`; token resolution reaches internal
 *    helpers through `ctx.theme()`. `context.rs` is exempt: it owns the one
 *    borrowed theme.
 *
 * C. The GPUI preview never reintroduces a passthrough or manual-equivalent
 *    UiPresentationProvider: no preview-local provider facade, and the
 *    specimen must route scoped content through
 *    `poodle_render::ui_presentation_provider` without copying the
 *    provider's own scope variables into child specs (an explicit literal
 *    reset like `.with_size(ControlSize::Md)` remains legal — that is the
 *    explicit-reset case, not a manual copy).
 *
 * D. Every public component renderer receives the context. A `pub fn` taking
 *    a component spec (`&…Spec`) and returning `Node` must accept
 *    `&RenderContext`, even when its output is not currently
 *    presentation-dependent. Spec-free geometry helpers (e.g.
 *    `floating_overlay`) carry no component inputs and are out of scope by
 *    construction.
 */

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const SPEC_DIR = "packages/contracts/components/src";
const RENDER_DIR = "packages/render/src";
const PROVIDER_SPEC = "ui_presentation_provider.rs";
const CONTEXT_MODULE = "context.rs";
const PREVIEW_PROVIDERS = "packages/gpui/preview/src/providers.rs";
const PREVIEW_SPECIMEN = "packages/gpui/preview/src/specimens/ui_presentation_provider.rs";

// A. Concrete semantic presentation field on a component spec.
const CONCRETE_FIELD = /^\s*pub (size|density): (crate::types::)?Control(Size|Density),/;

// B. Bare theme parameter (or any bare trait-object mention) in a renderer.
const BARE_THEME = /&dyn (poodle_adapter::)?ThemeProvider/;

// C2. Manual-equivalent copy: the provider's scope variables handed straight
// into a child spec builder. Configuring the provider's OWN spec from an axis
// variable (UiPresentationProviderSpec::new().with_density(density)) is
// legitimate — that is how a scope is declared, not a copy into a child.
const MANUAL_COPY = /\.with_(size|density)\((size|density)\)/;

// D. A spec-driven public renderer signature that returns Node but never
// mentions RenderContext. The signature block runs from `pub fn` to the
// opening brace; ctx always precedes any handler/closure parameter types, so
// truncation inside a closure type cannot hide a missing context.
const PUB_FN_SIGNATURE = /pub fn \w+[^{]*\{/gs;

export function scanPresentation(sources: Record<string, string>) {
  const failures: Array<string> = [];
  let checked = 0;

  function scan(dir: string, exemptFile: string, pattern: RegExp, label: string): void {
    for (const [full, source] of Object.entries(sources)) {
      if (
        !full.startsWith(`${dir}/`) ||
        !full.endsWith(".rs") ||
        full.split("/").pop() === exemptFile
      ) {
        continue;
      }
      checked += 1;
      for (const [index, line] of source.split("\n").entries()) {
        if (pattern.test(line)) {
          failures.push(`${label}: ${full}:${index + 1}: ${line.trim()}`);
        }
      }
    }
  }
  scan(SPEC_DIR, PROVIDER_SPEC, CONCRETE_FIELD, "concrete semantic presentation field");
  scan(RENDER_DIR, CONTEXT_MODULE, BARE_THEME, "renderer bypasses RenderContext");

  // D. Every spec-driven public renderer takes RenderContext.
  {
    for (const [full, source] of Object.entries(sources)) {
      if (!full.startsWith(`${RENDER_DIR}/`) || !full.endsWith(".rs")) {
        continue;
      }
      checked += 1;
      for (const match of source.matchAll(PUB_FN_SIGNATURE)) {
        const signature = match[0];
        if (
          /&\w*Spec\b/.test(signature) &&
          /->\s*[^{]*Node/.test(signature) &&
          !signature.includes("RenderContext")
        ) {
          const line = source.slice(0, match.index).split("\n").length;
          failures.push(
            `context-free component renderer: ${full}:${line}: ${signature.split("\n")[0]}…`,
          );
        }
      }
    }
  }

  // C1. No preview-local UiPresentationProvider facade. Doc comments (`//!`,
  // `///`) may mention the provider by name; code may not.
  {
    checked += 1;
    const lines = (sources[PREVIEW_PROVIDERS] ?? "").split("\n");
    for (const [index, line] of lines.entries()) {
      if (/UiPresentationProvider/.test(line) && !/^\s*\/\//.test(line)) {
        failures.push(`preview provider facade: ${PREVIEW_PROVIDERS}:${index + 1}: ${line.trim()}`);
      }
    }
  }

  // C2. The specimen demonstrates the real cascade.
  {
    checked += 1;
    const source = sources[PREVIEW_SPECIMEN] ?? "";
    const lines = source.split("\n");
    for (const [index, line] of lines.entries()) {
      if (MANUAL_COPY.test(line)) {
        // A variable flowed into a UiPresentationProviderSpec construction is
        // scope declaration, not a manual copy into a child spec.
        const window = lines.slice(Math.max(0, index - 3), index + 1).join("\n");
        if (window.includes("UiPresentationProviderSpec")) {
          continue;
        }
        failures.push(
          `manual-equivalent provider copy: ${PREVIEW_SPECIMEN}:${index + 1}: ${line.trim()}`,
        );
      }
    }
    if (!source.includes("ui_presentation_provider(")) {
      failures.push(
        `preview provider specimen no longer routes through ui_presentation_provider: ${PREVIEW_SPECIMEN}`,
      );
    }
  }

  return { failures, checked };
}

async function main(): Promise<void> {
  const sources: Record<string, string> = {};
  for (const dir of [SPEC_DIR, RENDER_DIR]) {
    for await (const path of new Bun.Glob("**/*.rs").scan({
      cwd: `${ROOT}/${dir}`,
      onlyFiles: true,
    })) {
      sources[`${dir}/${path}`] = await Bun.file(`${ROOT}/${dir}/${path}`).text();
    }
  }
  for (const path of [PREVIEW_PROVIDERS, PREVIEW_SPECIMEN]) {
    sources[path] = await Bun.file(`${ROOT}/${path}`).text();
  }
  const { failures, checked } = scanPresentation(sources);
  if (failures.length > 0) {
    console.error(
      `presentation cascade drift: ${failures.length} violation(s):\n${failures
        .map((failure) => `  ${failure}`)
        .join("\n")}`,
    );
    process.exit(1);
  }

  console.log(`presentation cascade drift: checked ${checked} files, 0 violations`);
}

if (import.meta.main) {
  await main();
}
